// Боец: физика + конечный автомат состояний.
// Состояния: idle, walk, air, dash, attack, block, blockstun, hitstun, ko.
// Ввод читается только через интерфейс { isDown(action), wasPressed(action) },
// поэтому человек, бот и сетевой игрок взаимозаменяемы.
import {
  ARENA_HALF, MAX_HP, MAX_METER, WALK_SPEED, BACK_WALK_MULT,
  GRAVITY, JUMP_VY, AIR_ACCEL, AIR_MAX,
  DASH_SPEED, DASH_TICKS, DASH_CANCEL_TICKS, DOUBLE_TAP_TICKS,
  HURT_H,
} from '../core/config.js';
import { MOVES } from './moves.js';
import { moveHitbox, fighterHurtbox, aabbOverlap } from './hitbox.js';

const GROUNDED_STATES = new Set(['idle', 'walk', 'block']);

export class Fighter {
  constructor({ name, paletteKey, x, facing, input }) {
    this.name = name;
    this.paletteKey = paletteKey;
    this.input = input;
    this.opponent = null;

    // Колбэки событий (вешает main): для хитстопа, тряски, искр, HUD
    this.onHit = null;         // (attacker, defender, move) — попадание
    this.onBlock = null;       // (attacker, defender, move) — приём заблокирован
    this.onKO = null;          // (loser, winner)

    this.meter = 0;
    this.roundsWon = 0;
    this.resetRound(x, facing);
  }

  resetRound(x, facing) {
    this.x = x; this.y = 0;
    this.vx = 0; this.vy = 0;
    this.facing = facing;
    this.hp = MAX_HP;
    this.state = 'idle';
    this.stateT = 0;
    this.stunT = 0;
    this.move = null; this.moveData = null; this.moveT = 0;
    this.hitConfirmed = false; this.blockConfirmed = false;
    this.comboHits = 0;
    this.flashT = 0;
    this.walkDir = 0;
    this.dashDir = 0;
    this.lastTapL = -999; this.lastTapR = -999;
  }

  get grounded() { return this.y <= 0.001; }
  get actionable() { return GROUNDED_STATES.has(this.state); }

  // ================= главный тик =================
  update(tick, dt) {
    this.stateT++;
    if (this.flashT > 0) this.flashT--;

    // Разворот к противнику — только из "свободных" состояний на земле
    if (this.grounded && GROUNDED_STATES.has(this.state) && this.opponent) {
      this.facing = this.opponent.x >= this.x ? 1 : -1;
    }

    switch (this.state) {
      case 'idle': case 'walk': this.groundActions(tick, dt); break;
      case 'air': this.airActions(dt); break;
      case 'dash': this.dashActions(tick); break;
      case 'attack': this.attackActions(dt); break;
      case 'block': this.blockActions(); break;
      case 'blockstun': case 'hitstun': this.stunActions(); break;
      case 'ko': break; // живёт только на физике
    }

    this.integrate(dt);
    this.x = Math.max(-ARENA_HALF, Math.min(ARENA_HALF, this.x));
  }

  // ================= свободные состояния на земле =================
  groundActions(tick, dt) {
    const inp = this.input;
    const L = inp.isDown('left'), R = inp.isDown('right');
    const dir = (R ? 1 : 0) - (L ? 1 : 0);

    // Дэш: дабл-тап в одну сторону
    if (inp.wasPressed('left') || inp.wasPressed('right')) {
      const act = inp.wasPressed('left') ? 'left' : 'right';
      const d = act === 'left' ? -1 : 1;
      const last = act === 'left' ? this.lastTapL : this.lastTapR;
      if (tick - last <= DOUBLE_TAP_TICKS) { this.startDash(d); return; }
      if (act === 'left') this.lastTapL = tick; else this.lastTapR = tick;
    }

    if (inp.wasPressed('up')) {           // прыжок
      this.state = 'air'; this.stateT = 0;
      this.vy = JUMP_VY;
      this.vx = dir * WALK_SPEED * 0.95;
      return;
    }
    if (inp.isDown('down') && this.grounded) { // блок
      this.state = 'block'; this.stateT = 0; this.vx = 0;
      return;
    }
    if (inp.wasPressed('light'))  { this.startMove('light');  return; }
    if (inp.wasPressed('heavy'))  { this.startMove('heavy');  return; }
    if (inp.wasPressed('special')){ this.startMove('special'); return; }

    if (dir !== 0) {
      this.state = 'walk';
      this.walkDir = dir;
      const forward = dir === this.facing;
      this.vx = dir * WALK_SPEED * (forward ? 1 : BACK_WALK_MULT);
    } else {
      this.state = 'idle';
      this.vx *= Math.exp(-14 * dt);
      if (Math.abs(this.vx) < 0.05) this.vx = 0;
    }
  }

  airActions(dt) {
    const inp = this.input;
    const dir = (inp.isDown('right') ? 1 : 0) - (inp.isDown('left') ? 1 : 0);
    if (dir !== 0) {
      this.vx += dir * AIR_ACCEL * dt;
      this.vx = Math.max(-AIR_MAX, Math.min(AIR_MAX, this.vx));
    }
    // Приземление обрабатывает integrate(): state -> idle
  }

  dashActions(tick) {
    const f = 1 - 0.55 * (this.stateT / DASH_TICKS);
    this.vx = this.dashDir * DASH_SPEED * Math.max(0.25, f);
    const inp = this.input;
    if (this.stateT >= DASH_CANCEL_TICKS) {
      if (inp.wasPressed('light'))   { this.startMove('light');  return; }
      if (inp.wasPressed('heavy'))   { this.startMove('heavy');  return; }
      if (inp.wasPressed('special')) { this.startMove('special'); return; }
    }
    if (this.stateT >= DASH_TICKS) {
      this.state = 'idle'; this.stateT = 0;
      this.vx *= 0.4;
    }
  }

  blockActions() {
    this.vx *= Math.exp(-16 * (1 / 60));
    if (!this.input.isDown('down') || !this.grounded) {
      this.state = 'idle'; this.stateT = 0;
    }
  }

  stunActions() {
    this.stunT--;
    if (this.stunT <= 0) {
      this.state = 'idle'; this.stateT = 0;
      this.comboHits = 0;
    }
  }

  startDash(dir) {
    if (this.state === 'ko' || this.state === 'hitstun' ||
        this.state === 'blockstun' || this.state === 'attack') return;
    this.state = 'dash'; this.stateT = 0;
    this.dashDir = dir;
    this.vx = dir * DASH_SPEED;
  }

  // ================= атаки =================
  startMove(name) {
    if (this.state === 'ko' || this.state === 'hitstun' || this.state === 'blockstun') return false;
    if (!this.grounded) return false; // в воздухе атаки заблокированы (осознанно, v0.1)

    if (this.state === 'attack') {
      // Отмена только по подтверждённому попаданию/блоку и по правилам таблицы приёмов
      if (!this.hitConfirmed) return false;
      if (!MOVES[this.move].cancelInto.includes(name)) return false;
      return this.startMoveRaw(name);
    }
    if (this.state === 'dash' && this.stateT < DASH_CANCEL_TICKS) return false;
    return this.startMoveRaw(name);
  }

  startMoveRaw(name) {
    const m = MOVES[name];
    if (m.meterCost) {
      if (this.meter < m.meterCost) return false;
      this.meter -= m.meterCost;
    }
    this.state = 'attack'; this.stateT = 0;
    this.move = name; this.moveData = m; this.moveT = 0;
    this.hitConfirmed = false; this.blockConfirmed = false;
    return true;
  }

  attackActions(dt) {
    const m = this.moveData;
    this.moveT++;

    // Движение приёма (рывок special в активных кадрах)
    const inActive = this.moveT > m.startup && this.moveT <= m.startup + m.active;
    if (m.moveSpeed && inActive && this.grounded) {
      this.vx = this.facing * m.moveSpeed;
    } else if (this.grounded) {
      this.vx *= Math.exp(-12 * dt);
    }

    // Проверка попадания — один раз за активную фазу
    if (!this.hitConfirmed && inActive && this.opponent.state !== 'ko') {
      const box = moveHitbox(this, m);
      const hurt = fighterHurtbox(this.opponent);
      if (aabbOverlap(box, hurt)) {
        this.hitConfirmed = true;
        this.opponent.takeHit(m, this);
        if (this.onHit) this.onHit(this, this.opponent, m);
      }
    }

    // Комбо-отмена по нажатию следующей ступени
    if (this.hitConfirmed) {
      const inp = this.input;
      for (const nxt of m.cancelInto) {
        if (inp.wasPressed(nxt)) { this.startMoveRaw(nxt); return; }
      }
    }

    if (this.moveT >= m.startup + m.active + m.recovery) {
      this.state = 'idle'; this.stateT = 0;
      this.move = null; this.moveData = null;
    }
  }

  // ================= получение урона =================
  takeHit(m, attacker) {
    if (this.state === 'ko') return;
    const dir = Math.sign(this.x - attacker.x) || -attacker.facing;
    const wasStunned = this.state === 'hitstun';

    if (this.state === 'block' && this.grounded) {
      // Заблокирован
      attacker.blockConfirmed = true;
      this.state = 'blockstun'; this.stateT = 0; this.stunT = m.blockstun;
      this.vx = dir * m.kb * 0.5;
      this.meter = Math.min(MAX_METER, this.meter + (m.meterBlock || 0));
      attacker.meter = Math.min(MAX_METER, attacker.meter + Math.ceil((m.meterHit || 0) / 2));
      this.hp = Math.max(0, this.hp - (m.chip || 0));
      this.flashT = 3;
      if (this.onBlock) this.onBlock(attacker, this, m);
      if (this.hp <= 0) this.startKO(dir);
      return;
    }

    // Попадание
    this.hp = Math.max(0, this.hp - m.damage);
    this.meter = Math.min(MAX_METER, this.meter + (m.meterGuard || 0));
    attacker.meter = Math.min(MAX_METER, attacker.meter + (m.meterHit || 0));
    this.state = 'hitstun'; this.stateT = 0; this.stunT = m.hitstun;
    this.vx = dir * m.kb;
    if (m.launch) { this.vy = m.launch; this.y = Math.max(this.y, 0.01); }
    this.flashT = 8;
    this.comboHits = wasStunned ? this.comboHits + 1 : 1;
    if (this.hp <= 0) this.startKO(dir);
  }

  startKO(dir) {
    if (this.state === 'ko') return;
    this.state = 'ko'; this.stateT = 0;
    this.vy = 7; this.vx = dir * 5;
    this.y = Math.max(this.y, 0.01);
    this.flashT = 10;
    if (this.onKO) this.onKO(this, this.opponent);
  }

  // ================= физика =================
  integrate(dt) {
    this.x += this.vx * dt;

    const airborne = this.state === 'ko' || !this.grounded || this.vy > 0;
    if (airborne) {
      this.vy += GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0;
        if (this.state === 'ko') {
          // Отскок при падении
          if (Math.abs(this.vy) > 1.5) { this.vy = -this.vy * 0.35; }
          else { this.vy = 0; this.vx *= 0.5; }
          this.vx *= 0.6;
        } else {
          this.vy = 0;
          if (this.state === 'air') { this.state = 'idle'; this.stateT = 0; }
        }
      }
    }

    // Трение для состояний, где скорость не задаётся каждый тик
    if (this.state === 'idle' || this.state === 'block' ||
        this.state === 'hitstun' || this.state === 'blockstun' || this.state === 'ko') {
      this.vx *= Math.exp(-6 * dt);
      if (Math.abs(this.vx) < 0.03) this.vx = 0;
    }
  }
}
