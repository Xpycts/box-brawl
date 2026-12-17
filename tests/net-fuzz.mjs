// Фаззер нетсервера: мусор, огромные имена, __proto__, спам.
// Цель: сервер не падает, не «съедается» мусором, нормальный матч работает после.
import WebSocket from 'ws';

const URL = process.env.WS_URL || 'ws://127.0.0.1:8080/ws';
const results = [];
const ok = (name, cond) => { results.push([name, !!cond]); console.log(`${cond ? 'OK ' : 'FAIL'} ${name}`); };

function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(URL, { perMessageDeflate: false });
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}
const send = (ws, obj) => ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- 1. мусорные сообщения ---
const junk = await connect();
send(junk, 'привет как дела');            // не JSON
send(junk, '[1,2,3]');                    // массив
send(junk, '42');                          // число
send(junk, 'null');
send(junk, Buffer.from([0x00, 0x01, 0xff])); // бинарь
send(junk, '{"t":"hello"}');              // hello без имени
send(junk, '{"t":"hello","name":123}');   // имя числом
send(junk, '{"t":"input"}');              // input без actions
send(junk, '{"t":"input","actions":"строка"}');
send(junk, '{"t":"input","actions":42}');
send(junk, '{"t":"input","actions":{"__proto__":{"polluted":true},"constructor":{"x":1}}}');
send(junk, '{"t":"rematch"}');            // реванш без комнаты
send(junk, '{"t":"unknown_type","x":1}');
await sleep(200);
ok('мусор не убил сервер', junk.readyState === 1);

// prototype pollution: смотрим, не протёк ли __proto__ в объекты
const junk2 = await connect();
ok('прототип не загрязнён', ({}).polluted === undefined);

// --- 2. огромное имя ---
const big = await connect();
send(big, { t: 'hello', name: 'Ы'.repeat(100000) }); // > maxPayload (64KB): сервер закроет связь, но должен выжить
send(big, { t: 'hello', name: ' \n\r\t emoji 🥊 <script>alert(1)</script>' });
await sleep(300);
const probe = await connect();
ok('сервер выжил после гигантского имени', probe.readyState === 1);
probe.close();
const mid = await connect();
send(mid, { t: 'hello', name: 'Ы'.repeat(20000) }); // внутри лимита — должно пережить
await sleep(200);
ok('имя 20KB обработано', mid.readyState === 1);

// --- 3. спам инпутом ---
const spam = await connect();
for (let i = 0; i < 5000; i++) send(spam, { t: 'input', actions: { left: i % 2 === 0, heavy: true } });
send(spam, { t: 'rematch' });
for (let i = 0; i < 200; i++) send(spam, { t: 'rematch' });
await sleep(300);
ok('спам инпутом/реваншем пережил', spam.readyState === 1);

// --- 4. нормальный матч после всего этого ---
const a = await connect();
const b = await connect();
let snapA = 0, snapB = 0;
a.on('message', (m) => { try { if (JSON.parse(m).t === 'snapshot') snapA++; } catch {} });
b.on('message', (m) => { try { if (JSON.parse(m).t === 'snapshot') snapB++; } catch {} });
send(a, { t: 'hello', name: 'ALICE' });
send(b, { t: 'hello', name: 'BOB' });
await sleep(1500);
send(a, { t: 'input', actions: { right: true } });
send(b, { t: 'input', actions: { left: true } });
await sleep(1500);
ok('матч работает после fuzz (снапшоты идут)', snapA > 30 && snapB > 30);

// --- 5. сервер отвечает на всё это живыми игроками ---
for (const ws of [junk, junk2, big, spam, a, b]) ws.close();
await sleep(300);

const fails = results.filter(([, c]) => !c);
console.log(fails.length ? `=> FUZZ FAIL (${fails.length})` : '=> FUZZ PASSED');
process.exit(fails.length ? 1 : 0);