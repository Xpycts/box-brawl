// Точка сборки игры: сцена, бойцы, матч-флоу (интро → бой → конец раунда
// → конец матча), хитстоп, ввод, бот, HUD, сеть (заготовка).
import { World } from './scene/world.js';
import { buildFighter, PALETTES } from './scene/model.js';
import { Animator } from './scene/anim.js';
import { Fighter } from './combat/fighter.js';
import { MOVES } from './combat/moves.js';
import { InputManager, NULL_INPUT } from './core/input.js';
import { FixedLoop } from './core/loop.js';
import { BotBrain } from './ai/bot.js';
import { HUD } from './ui/hud.js';
import { createTransport } from './net/transport.js';
import { SyncSession } from './net/sync.js';
import { ACTIONS } from './core/input.js';
import { MAX_HP, ROUND_TIME, START_X, BODY_SEP, KO_TICKS, SPECIAL_COST, ARENA_HALF } from './core/config.js';

// ---------- инфrastructure ----------
const world = new World(document.getElementById('app'));
const input = new InputManager();
const hud = new HUD();

// Сеть: ?server=wss://... — явный адрес; ?net — тот же хост, путь /ws.
// Без параметров — офлайн-режим (бот/человек).
const params = new URLSearchParams(location.search);
const serverUrl = params.get('server') ||
  (params.has('net') ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws` : null);
const net = Boolean(serverUrl);
const transport = createTransport({ serverUrl });
const sync = new SyncSession(transport, net ? 'guest' : 'offline');
transport.connect().catch(() => { if (net) console.warn('network transport not connected'); });

if (net) {
  setInterval(() => sync.sendPing(), 2000);
  setInterval(() => { if (sync.pingMs != null) hud.setPing(Math.round(sync.pingMs)); }, 1000);
  const nl = document.getElementById('netlink');
  if (nl) {
    nl.textContent = 'Обычный режим';
    nl.href = '/';
    nl.title = 'Выйти из сетевого режима — играть против бота';
  }
}

// ---------- бойцы ----------
function makeFighter(name, paletteKey, x, facing, inputSource) {
  const visual = buildFighter(paletteKey);
  world.scene.add(visual.root);
  const f = new Fighter({ name, paletteKey, x, facing, input: inputSource });
  f.visual = visual;
  f.animator = new Animator(visual);
  return f;
}

let p2IsBot = !net;
const bot = new BotBrain('medium');
const p1 = makeFighter('AZUR', 'p1', -START_X, 1, input.player(0));
const p2 = makeFighter(net ? 'RUBY' : 'RUBY', 'p2', START_X, -1, net ? NULL_INPUT : bot.source);
p1.opponent = p2;
p2.opponent = p1;

hud.setNames('AZUR', net ? 'RUBY · …' : 'RUBY · BOT');
hud.setTimer(ROUND_TIME);

// ---------- сетевые колбэки ----------
if (net) {
  sync.onWelcome = (msg) => {
    hud.setNames('AZUR', String(msg.peerName || 'RUBY').toUpperCase());
    hud.announce('СОПЕРНИК НАЙДЕН: ' + String(msg.peerName || '?').toUpperCase(), 1200);
  };
  sync.onQueued = (msg) => {
    hud.announce('ПОИСК СОПЕРНИКА… (в очереди: ' + msg.count + ')', 0);
  };
  sync.onOpponentLeft = () => {
    hud.announce('СОПЕРНИК ОТКЛЮЧИЛСЯ', 2000);
  };
  sync.onEvents = (events) => {
    for (const ev of events) {
      if (ev.kind === 'announce') {
        hud.announce(ev.text, ev.text.includes('WINS') ? 0 : 1200);
      } else if (ev.kind === 'hit') {
        match.hitstop = Math.max(match.hitstop, 3);
        world.shake(0.5);
        const def = ev.by === 0 ? p2 : p1;
        const color = PALETTES[ev.by === 0 ? 'p1' : 'p2'].accent;
        world.spark(def.x - def.facing * 0.3, def.y + 1.25, color, (ev.damage || 5) >= 12 ? 10 : 6);
      } else if (ev.kind === 'block') {
        match.hitstop = Math.max(match.hitstop, 2);
        const def = ev.by === 0 ? p2 : p1;
        world.spark(def.x - def.facing * 0.3, def.y + 1.2, 0xffffff, 4);
      } else if (ev.kind === 'ko') {
        hud.announce('K.O.!', 2000);
        world.shake(1.5);
        match.hitstop = Math.max(match.hitstop, 10);
      }
    }
  };
  sync.hello('Игрок');
}

// В сетевом режиме состояния бойцов приходят с сервера (интерполяция).
function applyRemoteState(st) {
  const fs = [p1, p2];
  for (let i = 0; i < 2; i++) {
    const s = st.fighters[i], f = fs[i];
    if (!s) continue;
    f.x = s.x; f.y = s.y; f.vx = s.vx; f.vy = s.vy;
    f.hp = s.hp; f.meter = s.meter;
    f.state = s.state; f.stateT = s.stateT;
    f.move = s.move; f.moveT = s.moveT;
    f.moveData = s.move ? MOVES[s.move] : null; // для поз атак у удалённого бойца
    f.facing = s.facing; f.comboHits = s.comboHits;
  }
  hud.setTimer(st.timeLeft);
  hud.setRounds(st.rounds);
}

// ---------- состояние матча ----------
const match = {
  phase: 'intro',        // intro | fight | roundend | matchend
  phaseT: 0,
  round: 1,
  timeLeft: ROUND_TIME,
  timeAcc: 0,
  hitstop: 0,
  saidRound: false,
  saidFight: false,
};

// ---------- события боя ----------
function onHit(att, def, m) {
  match.hitstop = Math.max(match.hitstop, Math.round(2 + m.damage / 6));
  world.shake(Math.min(1.2, m.kb * 0.12));
  const color = PALETTES[att.paletteKey].accent;
  world.spark(def.x - def.facing * 0.3, def.y + 1.25, color, m.damage >= 12 ? 10 : 6);
  hud.combo(def.comboHits);
}

function onBlock(att, def, m) {
  match.hitstop = Math.max(match.hitstop, 2);
  world.shake(0.25);
  world.spark(def.x - def.facing * 0.3, def.y + 1.2, 0xffffff, 4);
}

function onKO(loser, winner) {
  hud.announce('K.O.!', 2000);
  world.shake(1.5);
  match.hitstop = Math.max(match.hitstop, 10);
}

p1.onHit = onHit; p2.onHit = onHit;
p1.onBlock = onBlock; p2.onBlock = onBlock;
p1.onKO = onKO; p2.onKO = onKO;

// ---------- логика матча ----------
// Сетевой режим: сервер авторитетен — шлём свой инпут, рендерим снапшоты.
function netUpdate(dt, tick) {
  if (match.hitstop > 0) match.hitstop--; // freeze-кадры только для локальной анимации

  const inp = input.player(0);
  const actions = {};
  for (const a of ACTIONS) actions[a] = inp.isDown(a);
  sync.sendInput(actions);
  input.endTick();

  const st = sync.renderState();
  if (!st) return;
  applyRemoteState(st);
}

function resetRound() {
  p1.resetRound(-START_X, 1);
  p2.resetRound(START_X, -1);
  match.timeLeft = ROUND_TIME;
  match.timeAcc = 0;
  match.hitstop = 0;
  match.saidRound = false;
  match.saidFight = false;
  hud.setTimer(ROUND_TIME);
}

function restartMatch() {
  p1.roundsWon = 0;
  p2.roundsWon = 0;
  p1.meter = 0;
  p2.meter = 0;
  match.round = 1;
  resetRound();
  match.phase = 'intro';
  match.phaseT = 0;
  hud.setRounds([0, 0]);
}

function endRound(winnerIdx) { // -1 — ничья
  match.phase = 'roundend';
  match.phaseT = 0;
  // Замораживаем управление на время конца раунда
  p1.input = NULL_INPUT;
  p2.input = NULL_INPUT;
  if (winnerIdx >= 0) {
    const w = winnerIdx === 0 ? p1 : p2;
    w.roundsWon++;
    hud.setRounds([p1.roundsWon, p2.roundsWon]);
  }
}

function updateMatch(dt, tick) {
  if (net) { netUpdate(dt, tick); return; }

  match.phaseT += dt;

  switch (match.phase) {
    case 'intro': {
      if (!match.saidRound) {
        match.saidRound = true;
        hud.announce('ROUND ' + match.round, 1200);
      }
      if (match.phaseT > 1.1 && !match.saidFight) {
        match.saidFight = true;
        hud.announce('FIGHT!', 700);
      }
      if (match.phaseT > 1.7) {
        match.phase = 'fight';
        match.phaseT = 0;
        // Возвращаем управление игрокам
        p1.input = input.player(0);
        p2.input = p2IsBot ? bot.source : input.player(1);
      }
      break;
    }
    case 'fight': {
      if (match.hitstop > 0) { match.hitstop--; break; } // freeze-кадры для "мяса"

      // таймер раунда
      match.timeAcc += dt;
      if (match.timeAcc >= 1) {
        match.timeAcc -= 1;
        match.timeLeft--;
        hud.setTimer(match.timeLeft);
        if (match.timeLeft <= 0) {
          hud.announce('TIME!', 1500);
          endRound(p1.hp === p2.hp ? -1 : (p1.hp > p2.hp ? 0 : 1));
          break;
        }
      }

      // бот думает
      if (p2IsBot) bot.update(p2, p1, tick);

      p1.update(tick, dt);
      p2.update(tick, dt);
      input.endTick();

      // расталкивание бойцов (pushbox)
      const dx = p2.x - p1.x;
      if (Math.abs(dx) < BODY_SEP && p1.state !== 'ko' && p2.state !== 'ko') {
        const push = (BODY_SEP - Math.abs(dx)) / 2;
        const s = dx >= 0 ? 1 : -1;
        const clampX = (v) => Math.max(-ARENA_HALF, Math.min(ARENA_HALF, v));
        p1.x = clampX(p1.x - push * s);
        p2.x = clampX(p2.x + push * s);
      }

      // конец раунда по нокауту
      if (p1.state === 'ko' && p1.stateT >= KO_TICKS) { endRound(1); }
      else if (p2.state === 'ko' && p2.stateT >= KO_TICKS) { endRound(0); }
      break;
    }
    case 'roundend': {
      // бойцы "докатываются" с замороженным вводом
      p1.update(tick, dt);
      p2.update(tick, dt);
      input.endTick();
      if (match.phaseT > 2.4) {
        if (p1.roundsWon >= 2 || p2.roundsWon >= 2) {
          match.phase = 'matchend';
          match.phaseT = 0;
          const winner = p1.roundsWon >= 2 ? p1 : p2;
          hud.announce(winner.name + ' WINS THE MATCH', 0);
          hud.setNames('AZUR' + (p1.roundsWon >= 2 ? '' : ' ✖'), 'RUBY' + (p2.roundsWon >= 2 ? '' : ' ✖') + (p2IsBot ? ' · BOT' : ''));
        } else {
          match.round++;
          resetRound();
          match.phase = 'intro';
          match.phaseT = 0;
        }
      }
      break;
    }
    case 'matchend':
      break; // ждём R
  }
}

// ---------- главный цикл ----------
const loop = new FixedLoop({
  hz: 60,
  update(dt, tick) {
    updateMatch(dt, tick);

    // Аниматоры (кроме хитстопа — freeze-кадры для сочности)
    if (match.hitstop <= 0) {
      p1.animator.update(p1, dt);
      p2.animator.update(p2, dt);
    }

    // HUD
    hud.setHealth(0, (p1.hp / MAX_HP) * 100);
    hud.setHealth(1, (p2.hp / MAX_HP) * 100);
    hud.setMeter(0, (p1.meter / 100) * 100, p1.meter >= SPECIAL_COST);
    hud.setMeter(1, (p2.meter / 100) * 100, p2.meter >= SPECIAL_COST);
    hud.update(dt, [p1.hp, p2.hp]);

    world.update(dt, p1, p2);
  },
  render() { world.render(); },
});

// ---------- глобальные клавиши ----------
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (net && e.code === 'KeyR') {
    sync.sendRematch();
    hud.announce('ЗАПРОС РЕВАНША (оба игроков)', 900);
    return;
  }
  if (e.code === 'KeyM') {
    if (net) return; // в сети P2 — всегда человек
    p2IsBot = !p2IsBot;
    p2.input = p2IsBot ? bot.source : input.player(1);
    hud.setNames('AZUR', 'RUBY' + (p2IsBot ? ' · BOT' : ''));
    hud.announce('P2: ' + (p2IsBot ? 'БОТ' : 'ЧЕЛОВЕК'), 900);
  } else if (e.code === 'KeyR') {
    restartMatch();
    hud.announce('НОВЫЙ МАТЧ', 900);
  } else if (e.code === 'KeyH') {
    hud.toggleHelp();
  }
});

// Для отладки в консоли браузера
window.GAME = { world, input, p1, p2, bot, match, loop, sync, net };

loop.start();
