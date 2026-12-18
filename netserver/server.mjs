// BOX BRAWL — авторитетный WebSocket-сервер боя (ws).
// Матч-логика — в match.mjs (headless, переиспользуется тестами).
import { WebSocketServer } from 'ws';
import { Match } from './match.mjs';

const PORT = Number(process.env.PORT || 8080);
const TICK_MS = 1000 / 60;

// ---------- сервер ----------
const wss = new WebSocketServer({ port: PORT, maxPayload: 64 * 1024 });
const queue = [];   // игроки в ожидании
const rooms = [];   // активные матчи
let nextId = 1;

function broadcast(room, obj) {
  const data = JSON.stringify(obj);
  for (const p of room.players) if (p.ws.readyState === 1) p.ws.send(data);
}

function tryMatchmake() {
  while (queue.length >= 2) {
    const a = queue.shift();
    const b = queue.shift();
    const room = { players: [a, b], match: new Match([a.name, b.name]) };
    a.room = room; a.idx = 0;
    b.room = room; b.idx = 1;
    rooms.push(room);
    a.ws.send(JSON.stringify({ t: 'welcome', you: 0, peerName: b.name }));
    b.ws.send(JSON.stringify({ t: 'welcome', you: 1, peerName: a.name }));
    console.log(`room: ${a.name} vs ${b.name}`);
  }
}

const MAX_PLAYERS = 64;      // жёсткий потолок подключений (защита от флуда)
const MAX_NAME = 24;
const ACTION_KEYS = ['left', 'right', 'up', 'down', 'light', 'heavy', 'special'];

function sanitizeName(raw) {
  const s = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '') // управляющие символы
    .trim()
    .slice(0, MAX_NAME);
  return s || 'Игрок';
}

// Actions клиента → чистый объект из булевых действий (никаких прототипов/мусора).
function sanitizeActions(raw) {
  const out = {};
  if (raw && typeof raw === 'object') {
    for (const k of ACTION_KEYS) out[k] = raw[k] === true;
  }
  return out;
}

wss.on('connection', (ws) => {
  if (queue.length + rooms.reduce((n, r) => n + r.players.length, 0) >= MAX_PLAYERS) {
    ws.send(JSON.stringify({ t: 'full' }));
    ws.close();
    return;
  }
  const player = { ws, id: nextId++, name: 'Игрок', room: null, idx: 0, rematchVotes: 0, lastRematch: 0 };
  queue.push(player);
  ws.send(JSON.stringify({ t: 'queued', count: queue.length }));
  // Небольшая задержка, чтобы клиент успел прислать hello с именем.
  setTimeout(tryMatchmake, 300);

  ws.on('error', () => ws.terminate()); // oversized payload и сетевые сбои не роняют сервер

  ws.on('message', (raw) => {
    try {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (!msg || typeof msg !== 'object') return; // null/числа/строки — молча пропускаем

      if (msg.t === 'hello') {
        player.name = sanitizeName(msg.name);
        return;
      }
      if (msg.t === 'ping') { // пинг работает и в очереди, и в бою
        ws.send(JSON.stringify({ t: 'pong', ts: msg.ts }));
        return;
      }
      if (!player.room) return;
      if (msg.t === 'input') {
        player.room.match.setInput(player.idx, sanitizeActions(msg.actions));
      } else if (msg.t === 'rematch') {
        const now = Date.now();
        if (now - player.lastRematch < 1000) return; // троттлинг: не накручиваем голос
        player.lastRematch = now;
        player.rematchVotes++;
        if (player.rematchVotes >= player.room.players.length) {
          for (const p of player.room.players) { p.rematchVotes = 0; p.lastRematch = 0; }
          player.room.match.restart();
        }
      }
    } catch (err) {
      console.error('message error:', err);
    }
  });

  ws.on('close', () => {
    // из очереди
    const qi = queue.indexOf(player);
    if (qi >= 0) queue.splice(qi, 1);
    // из комнаты
    const room = player.room;
    if (room) {
      const ri = rooms.indexOf(room);
      if (ri >= 0) rooms.splice(ri, 1);
      const left = room.players.filter((p) => p !== player);
      for (const p of left) {
        p.room = null; p.idx = 0; p.rematchVotes = 0;
        p.ws.send(JSON.stringify({ t: 'opponentLeft' }));
        queue.push(p);
      }
      console.log(`room disbanded: ${player.name} left`);
    }
    tryMatchmake();
  });
});

// Главный цикл: каждый комнатный матч шагает на 60 Гц по ровному расписанию
// (self-rescheduling setTimeout, без квантования interval-опросом).
let nextStep = Date.now();
function stepLoop() {
  const now = Date.now();
  if (now >= nextStep) {
    let steps = 0;
    while (nextStep <= now && steps < 4) {
      nextStep += TICK_MS;
      steps++;
      for (const room of rooms) {
        broadcast(room, room.match.step());
      }
    }
    if (now - nextStep > 100) nextStep = now; // сильно отстали — не догоняем
  }
  setTimeout(stepLoop, Math.max(1, nextStep - Date.now()));
}
stepLoop();

console.log(`BOX BRAWL netserver listening on :${PORT}`);