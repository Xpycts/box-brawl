// Сетевая синхронизация — рабочая реализация (v0.2).
//
// Модель: сервер авторитетен (netserver/server.mjs гоняет ту же боевую
// логику на 60 Гц). Клиент шлет свои удерживаемые действия каждый тик
// ({ t:'input', actions }), сервер ретранслирует снапшоты состояний обоим.
//
// Рендер с задержкой: буфер снапшотов, отрисовка состояния на
// (now - INTERP_DELAY_MS), интерполяция между двумя снапшотами, которые
// его окружают. Дискретные поля (state, move, facing, hp, meter) берутся
// из более свежего снапшота пары. При пустом буфере — null (клиент рисует
// то, что есть).
//
// Предсказание своего движения (локальная симуляция + коррекция) — следующий
// шаг роадмапа; здесь честная задержка ~INTERP_DELAY_MS.

export const INTERP_DELAY_MS = 100;
const BUFFER_MAX = 90;

const LERP_FIELDS = ['x', 'y', 'vx', 'vy'];

export class SyncSession {
  constructor(transport, role = 'offline') {
    this.transport = transport;
    this.role = role;
    this.active = role !== 'offline';
    this.peerName = null;

    this.buffer = [];          // [{ at, snap }]
    this.lastSnap = null;
    this.pingMs = null;

    this.onWelcome = null;     // ({ you, peerName })
    this.onEvents = null;      // (events[]) — hit/block/ko/announce
    this.onOpponentLeft = null;
    this.onQueued = null;      // ({ count })

    transport.onmessage = (msg) => this._onMessage(msg);
  }

  async connect() { await this.transport.connect(); }

  // Имя отправляется отдельным сообщением после connect (сервер его ждёт).
  hello(name) {
    if (this.active) this.transport.send({ t: 'hello', name });
  }

  // Вызывается каждый тик с удерживаемыми действиями локального игрока.
  sendInput(actions) {
    if (!this.active) return;
    this.transport.send({ t: 'input', actions });
  }

  sendRematch() {
    if (this.active) this.transport.send({ t: 'rematch' });
  }

  sendPing() {
    if (this.active) this.transport.send({ t: 'ping', ts: performance.now() });
  }

  _onMessage(msg) {
    if (!msg) return;
    if (msg.t === 'welcome') {
      this.role = msg.you === 0 ? 'host' : 'guest';
      this.peerName = msg.peerName;
      if (this.onWelcome) this.onWelcome(msg);
    } else if (msg.t === 'snapshot') {
      this._applySnapshot(msg);
    } else if (msg.t === 'opponentLeft') {
      this.buffer.length = 0;
      this.lastSnap = null;
      if (this.onOpponentLeft) this.onOpponentLeft();
    } else if (msg.t === 'queued') {
      if (this.onQueued) this.onQueued(msg);
    } else if (msg.t === 'pong') {
      this.pingMs = performance.now() - msg.ts;
    }
  }

  _applySnapshot(snap) {
    this.buffer.push({ at: performance.now(), snap });
    if (this.buffer.length > BUFFER_MAX) this.buffer.shift();
    this.lastSnap = snap;
    if (this.onEvents && snap.events && snap.events.length) this.onEvents(snap.events);
  }

  // Состояние для рендера: интерполяция между снапшотами вокруг
  // (now - INTERP_DELAY_MS). Если цель рендера уперлась в последний снапшот
  // (сеть задержала) — короткая экстраполяция по vx/vy, чтобы движение не
  // застывало. Возвращает null, если буфер пуст.
  renderState() {
    if (!this.buffer.length) return null;
    const target = performance.now() - INTERP_DELAY_MS;

    let a = null, b = null;
    if (target <= this.buffer[0].at) {
      a = b = this.buffer[0];
    } else if (target >= this.buffer[this.buffer.length - 1].at) {
      a = b = this.buffer[this.buffer.length - 1];
    } else {
      for (let i = 0; i < this.buffer.length - 1; i++) {
        if (this.buffer[i].at <= target && this.buffer[i + 1].at >= target) {
          a = this.buffer[i]; b = this.buffer[i + 1];
          break;
        }
      }
      if (!a) a = b = this.buffer[this.buffer.length - 1];
    }

    const span = b.at - a.at;
    const alpha = span > 0 ? Math.max(0, Math.min(1, (target - a.at) / span)) : 0;
    const newer = alpha > 0.5 ? b.snap : a.snap;
    // Экстраполяция: если рендер-цель новее последнего снапшота — добиваем
    // линейно по скоростям (окно <= 120 мс), чтобы не было статика/рывков.
    const over = target > b.at ? Math.min((target - b.at) / 1000, 0.12) : 0;

    const fighters = b.snap.fighters.map((fb, i) => {
      const fa = a.snap.fighters[i] || fb;
      const nf = (newer.fighters && newer.fighters[i]) || fb; // дискретика — из бойца, не из снапшота
      const out = { state: nf.state, stateT: nf.stateT, move: nf.move,
                    moveT: nf.moveT, facing: nf.facing, comboHits: nf.comboHits };
      for (const k of LERP_FIELDS) {
        const va = fa[k], vb = fb[k];
        out[k] = Number.isFinite(va) && Number.isFinite(vb) ? va + (vb - va) * alpha : (vb ?? va ?? 0);
      }
      if (over > 0) {
        out.x += (Number.isFinite(fb.vx) ? fb.vx : 0) * over;
        out.y = Math.max(0, out.y + (Number.isFinite(fb.vy) ? fb.vy : 0) * over);
      }
      out.hp = nf.hp;
      out.meter = nf.meter;
      return out;
    });

    return {
      tick: newer.tick,
      phase: newer.phase,
      round: newer.round,
      timeLeft: newer.timeLeft,
      rounds: newer.rounds,
      winner: newer.winner,
      fighters,
      // события приходят отдельным колбэком (onEvents), здесь не дублируем
    };
  }
}