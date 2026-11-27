// Oda sunucusu testi (worker/index.js).
// Önce:  npm run build && npx wrangler dev --port 8787     Sonra:  node tests/room.node.mjs
// İstersen başka sunucu: node tests/room.node.mjs wss://nidu.nilduru.com.tr
const BASE = (process.argv[2] || 'ws://127.0.0.1:8787') + '/api/room/';
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = () => Array.from({ length: 5 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (url) => new Promise((res, rej) => {
  const ws = new WebSocket(url);
  ws.msgs = [];
  ws.onmessage = (e) => ws.msgs.push(JSON.parse(e.data));
  ws.onopen = () => res(ws);
  ws.onerror = () => rej(new Error('bağlanamadı: ' + url));
  ws.onclose = (e) => { ws.closedWith = e.code; };
});
const has = (ws, pred) => ws.msgs.some(pred);

let fail = 0, pass = 0;
function check(ok, text) { if (ok) { pass++; console.log('✓', text); } else { fail++; console.log('✗', text); } }

const C = code();
const noroom = await open(BASE + code() + '/ws?role=guest'); await wait(400);
check(has(noroom, (m) => m.t === 'error' && m.code === 'noroom'), 'ev sahibi olmayan odaya katılma reddedildi (noroom)');

const host = await open(`${BASE}${C}/ws?role=host&max=2`); await wait(300);
check(has(host, (m) => m.t === 'welcome' && m.slot === 0), 'ev sahibi slot 0 aldı');
const host2 = await open(`${BASE}${C}/ws?role=host&max=2`); await wait(300);
check(has(host2, (m) => m.t === 'error' && m.code === 'taken'), 'aynı koda ikinci ev sahibi reddedildi (taken)');

const g1 = await open(`${BASE}${C}/ws?role=guest`); await wait(300);
check(has(g1, (m) => m.t === 'welcome' && m.slot === 1), 'misafir slot 1 aldı');
check(has(host, (m) => m.t === 'join' && m.slot === 1), 'ev sahibine katılma bildirildi');

g1.send(JSON.stringify({ t: 'hello', char: 3 })); await wait(300);
check(has(host, (m) => m.f === 1 && m.m?.t === 'hello' && m.m.char === 3), 'misafir mesajı ev sahibine {f,m} olarak gitti');
host.send(JSON.stringify({ t: 's', st: 'play' })); await wait(300);
check(has(g1, (m) => m.t === 's' && m.st === 'play'), 'ev sahibi durumu misafire gitti');

const g2 = await open(`${BASE}${C}/ws?role=guest`); await wait(300);
check(has(g2, (m) => m.t === 'error' && m.code === 'full'), '2 kişilik odaya üçüncü kişi reddedildi (full)');

g1.close(); await wait(400);
check(has(host, (m) => m.t === 'leave' && m.slot === 1), 'misafir çıkınca ev sahibine bildirildi');
const g1b = await open(`${BASE}${C}/ws?role=guest`); await wait(300);
check(has(g1b, (m) => m.t === 'welcome' && m.slot === 1), 'çıkan misafir aynı odaya yeniden girebildi (slot 1)');

host.close(); await wait(500);
check(has(g1b, (m) => m.t === 'hostLeft'), 'ev sahibi çıkınca misafire bildirildi (hostLeft)');

for (const ws of [noroom, host2, g2, g1b]) try { ws.close(); } catch { /* */ }
console.log(`\n${pass} geçti, ${fail} başarısız`);
process.exit(fail ? 1 : 0);
