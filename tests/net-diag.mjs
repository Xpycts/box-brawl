// Диагностика сетевого боя: два реальных ws-клиента + настоящая клиентская
// логика SyncSession. Гоняет ~8 секунд реального времени на 60fps и проверяет:
//  - facing: бойцы всегда смотрят друг на друга (в свободных состояниях);
//  - непрерывность позиций между кадрами рендера (нет рывков/статика);
//  - интервалы прихода снапшотов.
// Запуск: node tests/net-diag.mjs  (нетсервер на :8080 должен быть запущен)
// Переменные окружения:
//   PORT        — порт локального нетсервера (по умолчанию 8080)
//   WS_URL      — полный URL сервера, например wss://fight.kogtev.com/ws (продакшн)
//   WS_FORCE_IP — IP для принудительного DNS-резолва хоста из WS_URL (когда
//                  системный DNS отдаёт fake-ip или недоступен)
import WebSocket from 'ws';
import dns from 'node:dns';
import { SyncSession } from '../js/net/sync.js';
import { ACTIONS } from '../js/core/input.js';

const PORT = process.env.PORT || 8080;
const WS_URL = process.env.WS_URL || `ws://127.0.0.1:${PORT}`;

const forceIp = process.env.WS_FORCE_IP;
if (forceIp) {
  try {
    const host = new URL(WS_URL).hostname;
    const origLookup = dns.lookup;
    dns.lookup = (hostname, options, callback) => {
      if (typeof options === 'function') { callback = options; options = {}; }
      if (hostname === host) {
        if (options && options.all) callback(null, [{ address: forceIp, family: 4 }]);
        else callback(null, forceIp, 4);
      } else origLookup(hostname, options, callback);
    };
  } catch { /* невалидный WS_URL — используем как есть */ }
}
const FPS = 60;
const SECONDS = 8;

function makeClient(name) {
  const ws = new WebSocket(WS_URL);
  const snapTimes = [];
  const transport = {
    onmessage: null, onclose: null, connected: false,
    connect() {
      return new Promise((res, rej) => {
        ws.on('open', () => { transport.connected = true; ws.send(JSON.stringify({ t: 'hello', name })); res(); });
        ws.on('error', rej);
      });
    },
    send: (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); },
    close: () => ws.close(),
  };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'snapshot') snapTimes.push(performance.now());
    if (transport.onmessage) transport.onmessage(m);
  });
  const sync = new SyncSession(transport, 'guest');
  return { name, ws, sync, transport, snapTimes };
}

const A = makeClient('ALICE');
const B = makeClient('BOB');
await Promise.all([A.sync.connect(), B.sync.connect()]);
await new Promise((r) => setTimeout(r, 600)); // матчмейкинг + hello

// Сценарий: 0-2с расходятся (facing-проверки), 2-4с сходятся и бьют,
// 4-6с расходятся, 6-8с сходятся и бьют.
function scriptedActions(t) {
  const sec = t % 8;
  const away = { a: { left: true }, b: { right: true } };
  const toward = { a: { right: true }, b: { left: true } };
  const punch = (t * 1000) % 600 < 80;
  if (sec < 2) return { ...away, a: { ...away.a, light: false }, b: { ...away.b } };
  if (sec < 4) return { a: { ...toward.a, light: punch }, b: { ...toward.b, light: punch } };
  if (sec < 6) return { ...away };
  return { a: { ...toward.a, heavy: punch }, b: { ...toward.b, heavy: punch } };
}

// Ожидаемый facing: idx0 смотрит на idx1.
let facingBad = 0, facingChecks = 0;
const jumpsA = [], jumpsB = [];
let prev = { a: null, b: null };
let worstJump = 0;
let staticFrames = 0, totalFrames = 0;
const stateHist = {};
const dxByState = {}; // state -> [dx samples] for idx0

const t0 = performance.now();
const frameMs = 1000 / FPS;
let frame = 0;

await new Promise((resolve) => {
  const timer = setInterval(() => {
    const t = (performance.now() - t0) / 1000;
    frame++;
    const sc = scriptedActions(t);
    A.sync.sendInput(sc.a);
    B.sync.sendInput(sc.b);

    for (const [key, cli] of [['a', A], ['b', B]]) {
      const st = cli.sync.renderState();
      if (!st) continue;
      totalFrames++;
      const f0 = st.fighters[0], f1 = st.fighters[1];
      stateHist[f0.state] = (stateHist[f0.state] || 0) + 1;
      // dx idx0 по состоянию
      const p0 = prev[key];
      if (p0) {
        const dx = f0.x - p0.x0;
        (dxByState[f0.state] ||= []).push(dx);
      }
      // facing-консистентность (только когда оба в свободных земных состояниях)
      const free = (f) => ['idle', 'walk', 'block'].includes(f.state);
      if (free(f0) && free(f1) && Math.abs(f1.x - f0.x) > 0.9) {
        facingChecks++;
        const want0 = f1.x >= f0.x ? 1 : -1;
        const want1 = f0.x >= f1.x ? 1 : -1;
        if (f0.facing !== want0 || f1.facing !== want1) facingBad++;
      }
      // непрерывность позиций локального игрока (idx0 = client A perspective?
      // оба клиента видят одну сцену; меряем оба индекса)
      const cur = { x0: f0.x, x1: f1.x, y0: f0.y, y1: f1.y };
      const p = prev[key];
      if (p) {
        for (const k of ['x0', 'x1', 'y0', 'y1']) {
          const d = Math.abs(cur[k] - p[k]);
          if (d > worstJump) worstJump = d;
          if (key === 'a') jumpsA.push(d); else jumpsB.push(d);
        }
        // статика: все позиции не меняются при движении
        if (Math.abs(cur.x0 - p.x0) < 1e-6 && Math.abs(cur.x1 - p.x1) < 1e-6 &&
            Math.abs(cur.y0 - p.y0) < 1e-6 && Math.abs(cur.y1 - p.y1) < 1e-6) {
          const moving = sc.a.right || sc.a.left || sc.b.right || sc.b.left;
          if (moving) staticFrames++;
        }
      }
      prev[key] = cur;
    }

    if (frame >= SECONDS * FPS) { clearInterval(timer); resolve(); }
  }, frameMs);
});

// Интервалы снапшотов
const reportSnaps = (cli, label) => {
  const ts = cli.snapTimes;
  if (ts.length < 3) { console.log(`${label}: мало снапшотов (${ts.length})`); return; }
  const gaps = [];
  for (let i = 1; i < ts.length; i++) gaps.push([ts[i] - ts[i - 1], ts[i - 1], i]);
  gaps.sort((x, y) => y[0] - x[0]);
  const all = gaps.map((g) => g[0]).sort((x, y) => x - y);
  const p95 = all[Math.floor(all.length * 0.95)];
  console.log(`${label}: снапшотов=${ts.length} p95=${p95.toFixed(1)}ms | топ-3 разрыва: ${gaps.slice(0, 3).map((g) => `${g[0].toFixed(0)}ms@${((g[1] - (cli.snapTimes[0])) / 1000).toFixed(1)}s`).join(', ')}`);
};

console.log('=== ДИАГНОСТИКА СЕТЕВОГО БОЯ ===');
console.log(`кадров: ${totalFrames} | facing-проверок: ${facingChecks} | broken facing: ${facingBad}`);
console.log('states:', JSON.stringify(stateHist));
for (const s of Object.keys(dxByState)) {
  const arr = dxByState[s];
  const mx = Math.max(...arr.map(Math.abs));
  console.log(`dx[${s}]: n=${arr.length} max|dx|=${mx.toFixed(3)} (ожидаемо ~0.09 для walk)`);
}
console.log(`worst position jump: ${worstJump.toFixed(3)} ед/кадр`);
console.log(`static frames при движении: ${staticFrames}`);
reportSnaps(A, 'ALICE');
reportSnaps(B, 'BOB');

const worst = Math.max(...jumpsA.slice(-120), ...jumpsB.slice(-120));
console.log(`последние 2 сек worst jump: ${worst.toFixed(3)}`);
if (facingBad > 0) console.log('=> есть ошибки facing');
else console.log('=> facing консистентен');
if (worst > 0.45) console.log('=> есть рывки позиций (>0.45 ед/кадр при скорости <=13 ед/с = 0.22 ед/кадр)');
A.ws.close(); B.ws.close();
setTimeout(() => process.exit(0), 300);