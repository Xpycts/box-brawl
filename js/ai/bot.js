// Бот: реактивный конечный автомат. Не эмулирует клавиши — формирует те же
// действия, что и человек (isDown/wasPressed), поэтому fight-логика не знает,
// кто напротив.
import { ACTIONS } from '../core/input.js';
import { MOVES } from '../combat/moves.js';

const DIFFS = {
  easy:   { think: 22, blockChance: 0.18, aggression: 0.40, specialChance: 0.08, jumpChance: 0.05, retreatChance: 0.25 },
  medium: { think: 13, blockChance: 0.50, aggression: 0.65, specialChance: 0.18, jumpChance: 0.08, retreatChance: 0.35 },
  hard:   { think: 6,  blockChance: 0.80, aggression: 0.85, specialChance: 0.30, jumpChance: 0.12, retreatChance: 0.50 },
};

export class BotBrain {
  constructor(level = 'medium') {
    this.level = level;
    this.d = DIFFS[level] || DIFFS.medium;
    this._down = {}; this._prev = {}; this._pressed = {};
    for (const a of ACTIONS) { this._down[a] = false; this._prev[a] = false; this._pressed[a] = false; }
    this.plan = 'neutral';
    this.planT = 0;
    this.blockT = 0;
    this.source = {
      isDown: (a) => this._down[a] === true,
      wasPressed: (a) => this._pressed[a] === true,
      endTick: () => {},
    };
  }

  pickPlan(dist, foe) {
    const r = Math.random();
    const d = this.d;
    if (dist > 3.2) return r < 0.8 ? 'approach' : 'space';
    if (dist > 1.9) return r < 0.55 ? 'approach' : (r < 0.8 ? 'space' : 'strike');
    return r < 0.75 ? 'strike' : 'space';
  }

  // Вызывается раз в тик до обновления бойцов.
  update(self, foe, tick) {
    const d = this.d;
    const want = { left: false, right: false, up: false, down: false, light: false, heavy: false, special: false };

    const dx = foe.x - self.x;
    const dist = Math.abs(dx);
    const toward = dx >= 0 ? 1 : -1;
    const towardAction = toward > 0 ? 'right' : 'left';
    const awayAction = toward > 0 ? 'left' : 'right';

    // Реактивный блок: противник атакует вблизи
    if (foe.state === 'attack' && dist < 2.6 && this.blockT <= 0 && Math.random() < d.blockChance * 0.25) {
      this.blockT = 8 + ((Math.random() * 10) | 0);
    }

    if (this.blockT > 0) {
      this.blockT--;
      want.down = true;
    } else {
      this.planT--;
      // После получения урона иногда отходит
      if (self.state === 'hitstun' && Math.random() < 0.08) {
        this.plan = 'retreat'; this.planT = d.think;
      }
      if (this.planT <= 0) {
        this.plan = this.pickPlan(dist, foe);
        this.planT = d.think + ((Math.random() * d.think * 0.6) | 0);
      }

      switch (this.plan) {
        case 'approach':
          if (dist > 1.5) want[towardAction] = true;
          if (Math.random() < d.jumpChance * 0.15) want.up = true;
          break;
        case 'retreat':
          if (dist < 4) want[awayAction] = true;
          break;
        case 'space': {
          // Колыхание: чередование приближения и отхода
          const ph = Math.sin(tick * 0.045);
          if (ph > 0.2) want[towardAction] = true;
          else if (ph < -0.2) want[awayAction] = true;
          if (Math.random() < d.jumpChance * 0.1) want.up = true;
          break;
        }
        case 'strike': {
          if (dist < 2.0) {
            // Моментальный "нажатие" атаки — ровно на один тик
            const r = Math.random();
            if (foe.state === 'hitstun' || r < d.aggression) {
              if (self.meter >= MOVES.special.meterCost && Math.random() < d.specialChance) want.special = true;
              else if (Math.random() < 0.4) want.heavy = true;
              else want.light = true;
            }
            if (Math.random() < 0.3) { this.plan = 'retreat'; this.planT = 6 + ((Math.random() * 6) | 0); }
          } else {
            this.plan = 'approach'; this.planT = d.think;
          }
          break;
        }
        default: // neutral
          if (dist > 1.8) want[towardAction] = true;
          break;
      }
    }

    // Формирование фронтов нажатий (edge) сравнением с прошлым тиком
    for (const a of ACTIONS) {
      this._pressed[a] = want[a] && !this._prev[a];
      this._down[a] = want[a];
      this._prev[a] = want[a];
    }
  }
}
