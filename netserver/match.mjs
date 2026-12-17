// BOX BRAWL — авторитетная логика матча (headless).
// Та же боевая логика, что в браузере: js/combat/fighter.js на 60 Гц.
import { Fighter } from '../js/combat/fighter.js';
import { ROUND_TIME, KO_TICKS, BODY_SEP, ARENA_HALF, START_X } from '../js/core/config.js';

// ---------- ввод сетевого игрока ----------
// Клиент шлёт удерживаемые действия. Сервер на каждом тике фиксирует
// "было" и "стало" — wasPressed = нажато в этом тике (edge-детект).
class NetInput {
  constructor() {
    this.down = {};
    this.prev = {};
    this.pending = null;
  }
  receive(actions) { this.pending = actions; }
  beginTick() {
    this.prev = this.down;
    if (this.pending) { this.down = this.pending; this.pending = null; }
  }
  isDown(a) { return !!this.down[a]; }
  wasPressed(a) { return !!this.down[a] && !this.prev[a]; }
}

// ---------- матч (headless, та же логика что в main.js) ----------
export class Match {
  constructor(names = ['P1', 'P2']) {
    this.inputs = [new NetInput(), new NetInput()];
    this.f = [
      new Fighter({ name: names[0], paletteKey: 'p1', x: -START_X, facing: 1, input: this.inputs[0] }),
      new Fighter({ name: names[1], paletteKey: 'p2', x: START_X, facing: -1, input: this.inputs[1] }),
    ];
    this.f[0].opponent = this.f[1];
    this.f[1].opponent = this.f[0];

    this.events = [];
    this.f[0].onHit = (att, def, m) => this.events.push({ kind: 'hit', by: 0, move: att.move, damage: m.damage });
    this.f[1].onHit = (att, def, m) => this.events.push({ kind: 'hit', by: 1, move: att.move, damage: m.damage });
    this.f[0].onBlock = (att, def, m) => this.events.push({ kind: 'block', by: 0, move: att.move });
    this.f[1].onBlock = (att, def, m) => this.events.push({ kind: 'block', by: 1, move: att.move });
    this.f[0].onKO = (loser) => this.events.push({ kind: 'ko', loser: loser === this.f[0] ? 0 : 1 });
    this.f[1].onKO = (loser) => this.events.push({ kind: 'ko', loser: loser === this.f[0] ? 0 : 1 });

    this.tick = 0;
    this.phase = 'intro';
    this.phaseT = 0;
    this.round = 1;
    this.timeLeft = ROUND_TIME;
    this.timeAcc = 0;
    this.saidRound = false;
    this.saidFight = false;
    this.winner = null;
  }

  setInput(idx, actions) { this.inputs[idx].receive(actions); }

  resetRound() {
    this.f[0].resetRound(-START_X, 1);
    this.f[1].resetRound(START_X, -1);
    this.timeLeft = ROUND_TIME;
    this.timeAcc = 0;
    this.saidRound = false;
    this.saidFight = false;
  }

  restart() {
    this.f[0].roundsWon = 0;
    this.f[1].roundsWon = 0;
    this.f[0].meter = 0;
    this.f[1].meter = 0;
    this.round = 1;
    this.winner = null;
    this.resetRound();
    this.phase = 'intro';
    this.phaseT = 0;
    this.events.push({ kind: 'rematch' });
  }

  endRound(winnerIdx) { // -1 — ничья
    this.phase = 'roundend';
    this.phaseT = 0;
    if (winnerIdx >= 0) this.f[winnerIdx].roundsWon++;
  }

  // Один тик симуляции. Возвращает снапшот.
  step() {
    this.events = [];
    this.tick++;
    this.phaseT += 1 / 60;
    for (const inp of this.inputs) inp.beginTick();

    switch (this.phase) {
      case 'intro':
        if (!this.saidRound) { this.saidRound = true; this.events.push({ kind: 'announce', text: 'ROUND ' + this.round }); }
        if (this.phaseT > 1.1 && !this.saidFight) { this.saidFight = true; this.events.push({ kind: 'announce', text: 'FIGHT!' }); }
        if (this.phaseT > 1.7) {
          this.phase = 'fight';
          this.phaseT = 0;
          for (const f of this.f) { /* управление включено инпутами автоматически */ }
        }
        break;
      case 'fight': {
        const dt = 1 / 60;
        this.timeAcc += dt;
        if (this.timeAcc >= 1) {
          this.timeAcc -= 1;
          this.timeLeft--;
          if (this.timeLeft <= 0) {
            this.events.push({ kind: 'announce', text: 'TIME!' });
            this.endRound(this.f[0].hp === this.f[1].hp ? -1 : (this.f[0].hp > this.f[1].hp ? 0 : 1));
            break;
          }
        }
        this.f[0].update(this.tick, dt);
        this.f[1].update(this.tick, dt);

        // расталкивание (pushbox), как в main.js
        const dx = this.f[1].x - this.f[0].x;
        if (Math.abs(dx) < BODY_SEP && this.f[0].state !== 'ko' && this.f[1].state !== 'ko') {
          const push = (BODY_SEP - Math.abs(dx)) / 2;
          const s = dx >= 0 ? 1 : -1;
          const clampX = (v) => Math.max(-ARENA_HALF, Math.min(ARENA_HALF, v));
          this.f[0].x = clampX(this.f[0].x - push * s);
          this.f[1].x = clampX(this.f[1].x + push * s);
        }

        if (this.f[0].state === 'ko' && this.f[0].stateT >= KO_TICKS) this.endRound(1);
        else if (this.f[1].state === 'ko' && this.f[1].stateT >= KO_TICKS) this.endRound(0);
        break;
      }
      case 'roundend':
        // управление заморожено (аналог NULL_INPUT в main.js)
        for (const inp of this.inputs) { inp.down = {}; inp.prev = {}; }
        this.f[0].update(this.tick, 1 / 60);
        this.f[1].update(this.tick, 1 / 60);
        if (this.phaseT > 2.4) {
          if (this.f[0].roundsWon >= 2 || this.f[1].roundsWon >= 2) {
            this.phase = 'matchend';
            this.phaseT = 0;
            this.winner = this.f[0].roundsWon >= 2 ? 0 : 1;
            this.events.push({ kind: 'announce', text: this.f[this.winner].name + ' WINS THE MATCH' });
          } else {
            this.round++;
            this.resetRound();
            this.phase = 'intro';
            this.phaseT = 0;
          }
        }
        break;
      case 'matchend':
        break;
    }

    return this.snapshot();
  }

  snapshot() {
    return {
      t: 'snapshot',
      tick: this.tick,
      phase: this.phase,
      round: this.round,
      timeLeft: this.timeLeft,
      rounds: [this.f[0].roundsWon, this.f[1].roundsWon],
      winner: this.winner,
      fighters: this.f.map((f) => ({
        x: f.x, y: f.y, vx: f.vx, vy: f.vy,
        hp: f.hp, meter: f.meter,
        state: f.state, stateT: f.stateT,
        move: f.move, moveT: f.moveT,
        facing: f.facing, comboHits: f.comboHits,
      })),
      events: this.events,
    };
  }
}

