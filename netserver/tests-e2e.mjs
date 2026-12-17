// E2E-тест ws-сервера: два клиента, матчмейкинг, welcome, снапшоты, инпуты.
// Запуск: cd netserver && npm install && node server.mjs & node tests-e2e.mjs
import WebSocket from 'ws';

const PORT = process.env.PORT || 8080;

function client(name) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
  const rec = { ws, name, welcomes: 0, queued: 0, snaps: 0, first: null };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'queued') rec.queued++;
    else if (m.t === 'welcome') { rec.welcomes++; rec.welcome = m; }
    else if (m.t === 'snapshot') {
      rec.snaps++;
      if (!rec.first) rec.first = m;
      if (rec.snaps >= 120 && rec.snaps % 30 === 0) {
        const actions = { left: false, right: false, up: false, down: false,
          light: rec.name === 'ALICE', heavy: false, special: false };
        if (rec.name === 'BOB') { actions.left = true; actions.right = true; }
        ws.send(JSON.stringify({ t: 'input', actions }));
      }
    }
  });
  return new Promise((resolve, reject) => {
    ws.on('open', () => { ws.send(JSON.stringify({ t: 'hello', name })); resolve(rec); });
    ws.on('error', reject);
  });
}

const a = await client('ALICE');
const b = await client('BOB');

const t0 = Date.now();
while (Date.now() - t0 < 12000) {
  if (a.snaps > 300 && b.snaps > 300) break;
  await new Promise((r) => setTimeout(r, 200));
}

const ok =
  a.welcomes === 1 && b.welcomes === 1 &&
  a.welcome.you === 0 && b.welcome.you === 1 &&
  a.welcome.peerName === 'BOB' && b.welcome.peerName === 'ALICE' &&
  a.snaps > 200 && b.snaps > 200 &&
  a.first.phase === 'intro' &&
  Number.isFinite(a.first.fighters[0].x);

console.log(`ALICE: welcomes=${a.welcomes} peer=${a.welcome?.peerName} snaps=${a.snaps} phase0=${a.first?.phase}`);
console.log(`BOB:   welcomes=${b.welcomes} peer=${b.welcome?.peerName} snaps=${b.snaps}`);
console.log(ok ? 'E2E OK' : 'E2E FAIL');
a.ws.close(); b.ws.close();
setTimeout(() => process.exit(ok ? 0 : 1), 500);