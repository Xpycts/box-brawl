// Headless-тест авторитетной логики матча: два scripted-игрока дерутся,
// проверяем снапшоты, фазы, попадания, нокаут и конец матча. Без браузера и
// без ws-сервера: только Match из netserver/match.mjs.
// Запуск: node tests/net-smoke.mjs
import { Match } from '../netserver/match.mjs';
import { ACTIONS } from '../js/core/input.js';

const EMPTY = Object.fromEntries(ACTIONS.map((a) => [a, false]));

function press(actions, names) {
  const out = { ...EMPTY, ...actions };
  for (const n of names) out[n] = true;
  return out;
}

const names = ['HOST', 'GUEST'];
const m = new Match(names);

let ticks = 0;
let sawFight = false;
let sawRoundEnd = false;
let sawMatchEnd = false;
let hits = 0;
let kos = 0;
let snapsOk = 0;

try {
  // Периодически оба жмут "вперёд + лёгкий", чтобы гарантированно были удары.
  for (let i = 0; i < 60 * 60 * 3; i++) { // 3 минуты игрового времени
    ticks++;
    const phase = m.phase;
    // инпуты: в fight — атакуем periodically; иначе пусто
    if (phase === 'fight') {
      sawFight = true;
      const p0 = i % 30 < 3 ? press({}, ['light']) : press({ right: true }, []);
      const p1 = i % 30 < 3 ? press({}, ['light']) : press({ left: true }, []);
      m.setInput(0, p0);
      m.setInput(1, p1);
    } else {
      m.setInput(0, EMPTY);
      m.setInput(1, EMPTY);
    }

    const snap = m.step();

    // инварианты снапшота
    if (snap.t !== 'snapshot') throw new Error('нет t:snapshot на тике ' + ticks);
    for (const f of snap.fighters) {
      for (const k of ['x', 'y', 'vx', 'vy', 'hp', 'meter', 'stateT', 'moveT', 'facing', 'comboHits']) {
        if (!Number.isFinite(f[k])) throw new Error(`не-число ${k}=${f[k]} на тике ${ticks}`);
      }
      if (f.hp < 0 || f.hp > 100 || f.meter < 0 || f.meter > 100) {
        throw new Error(`hp/meter вне диапазона на тике ${ticks}`);
      }
    }
    snapsOk++;

    for (const ev of snap.events) {
      if (ev.kind === 'hit') hits++;
      if (ev.kind === 'ko') kos++;
    }

    if (snap.phase === 'roundend') sawRoundEnd = true;
    if (snap.phase === 'matchend') { sawMatchEnd = true; break; }
  }

  if (!sawFight) throw new Error('фаза fight не наступила');
  if (hits === 0) throw new Error('ни одного попадания за 3 минуты — бой не происходит');
  if (!sawRoundEnd) throw new Error('конец раунда не наступил');
  if (!sawMatchEnd) throw new Error('матч не закончился за 3 минуты');
  if (m.winner !== 0 && m.winner !== 1) throw new Error('у матча нет победителя');
} catch (e) {
  console.error('CRASH at tick', ticks, e);
  process.exit(1);
}

console.log(`тиков: ${ticks} | снапшотов проверено: ${snapsOk}`);
console.log(`фазы: fight=${sawFight} roundend=${sawRoundEnd} matchend=${sawMatchEnd}`);
console.log(`попаданий: ${hits} | нокаутов: ${kos} | победитель: ${names[m.winner]} (${m.f[m.winner].roundsWon} раундов)`);
console.log('NET SMOKE TEST PASSED');