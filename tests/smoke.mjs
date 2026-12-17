// Headless smoke-тест боевой логики: два бота дерутся 90 секунд игрового
// времени. Проверяет физику, хитбоксы, блоки, комбо, метры, нокауты — без браузера.
// Запуск: node tests/smoke.mjs
import { BotBrain } from '../js/ai/bot.js';
import { Fighter } from '../js/combat/fighter.js';
import { MOVES } from '../js/combat/moves.js';

const dt = 1 / 60;
const b1 = new BotBrain('easy');
const b2 = new BotBrain('hard');
const f1 = new Fighter({ name: 'A', paletteKey: 'p1', x: -3.2, facing: 1, input: b1.source });
const f2 = new Fighter({ name: 'B', paletteKey: 'p2', x: 3.2, facing: -1, input: b2.source });
f1.opponent = f2;
f2.opponent = f1;

const stats = { hits: 0, blocks: 0, kos: 0, specials: 0, jumps: 0, attackStarts: 0 };
const countHit = (a, d, m) => { stats.hits++; if (a.move === 'special') stats.specials++; };
f1.onHit = countHit; f2.onHit = countHit;
f1.onBlock = () => stats.blocks++; f2.onBlock = () => stats.blocks++;
f1.onKO = () => stats.kos++; f2.onKO = () => stats.kos++;

let tick = 0;
const origStartMove = Fighter.prototype.startMove;
Fighter.prototype.startMove = function (name) {
  stats.attackStarts++;
  return origStartMove.call(this, name);
};

try {
  for (let i = 0; i < 5400; i++) {
    tick++;
    b1.update(f1, f2, tick);
    b2.update(f2, f1, tick);
    f1.update(tick, dt);
    f2.update(tick, dt);

    // расталкивание (как в main.js)
    const dx = f2.x - f1.x;
    if (Math.abs(dx) < 0.8 && f1.state !== 'ko' && f2.state !== 'ko') {
      const p = (0.8 - Math.abs(dx)) / 2;
      const s = dx >= 0 ? 1 : -1;
      const clampX = (v) => Math.max(-9, Math.min(9, v));
      f1.x = clampX(f1.x - p * s);
      f2.x = clampX(f2.x + p * s);
    }

    // «раунды»: после нокаута восстанавливаем — тестируем долго
    if (f1.state === 'ko' && f1.stateT > 60) f1.resetRound(-3.2, 1);
    if (f2.state === 'ko' && f2.stateT > 60) f2.resetRound(3.2, -1);

    // инварианты
    if (!Number.isFinite(f1.x) || !Number.isFinite(f1.hp) || !Number.isFinite(f2.y)) {
      throw new Error('NaN/inf в состоянии на тике ' + tick);
    }
    if (f1.x < -9.001 || f1.x > 9.001 || f2.x < -9.001 || f2.x > 9.001) {
      throw new Error('вылезли за арену на тике ' + tick);
    }
    if (f1.hp < 0 || f2.hp < 0 || f1.meter < 0 || f1.meter > 100) {
      throw new Error('некорректные hp/meter на тике ' + tick);
    }

    if (tick % 600 === 0) {
      console.log(`tick ${tick}: dist=${Math.abs(f2.x - f1.x).toFixed(2)} | A[${f1.state}] plan=${b1.plan} down=${JSON.stringify(b1._down)} | B[${f2.state}] plan=${b2.plan} down=${JSON.stringify(b2._down)} | атак: ${stats.attackStarts}`);
    }
  }
} catch (e) {
  console.error('CRASH at tick', tick, e);
  process.exit(1);
}

console.log('тиков просимулировано:', tick, '(90 сек при 60 Гц)');
console.log('попаданий:', stats.hits, '| блоков:', stats.blocks, '| нокаутов:', stats.kos, '|(super-попыток+попаданий):', stats.specials);
console.log('A: hp', f1.hp, 'meter', f1.meter.toFixed(0), 'state', f1.state, 'x', f1.x.toFixed(2));
console.log('B: hp', f2.hp, 'meter', f2.meter.toFixed(0), 'state', f2.state, 'x', f2.x.toFixed(2));

if (stats.hits === 0) { console.error(' FAIL: ни одного попадания — бой не происходит'); process.exit(1); }
if (stats.kos === 0) { console.warn(' WARN: ни одного нокаута за 90 сек — боты пассивны?'); }
console.log('SMOKE TEST PASSED');
