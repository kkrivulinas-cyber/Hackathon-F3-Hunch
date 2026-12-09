// Seed + settlement tests with mocked Upstash and Yahoo.
import assert from 'node:assert/strict';
process.env.UPSTASH_REDIS_REST_URL = 'https://r'; process.env.UPSTASH_REDIS_REST_TOKEN = 't'; process.env.AUTH_SECRET = 's';
const kv = {}, sets = {}, lists = {};
const now = Math.floor(Date.now() / 1000), ts = Array.from({ length: 1500 }, (_, i) => now - (1500 - i) * 60);
const days = Array.from({ length: 120 }, (_, i) => now - (120 - i) * 86400);
const Y = (t, c) => ({ chart: { result: [{ meta: { exchangeTimezoneName: 'UTC', longName: 'X' }, timestamp: t, indicators: { quote: [{ close: c, volume: c.map(() => 1000) }] } }] } });
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('yahoo')) return { ok: true, json: async () => u.includes('1m') ? Y(ts, ts.map((_, i) => 100 + Math.sin(i / 7))) : Y(days, days.map((_, i) => 50 + i * 0.1)) };
  const [cmd, k, a, b] = JSON.parse(o.body); let result = null;
  if (cmd === 'SET') { if (b === 'NX' && k in kv) result = null; else { kv[k] = a; result = 'OK'; } }
  if (cmd === 'GET') result = kv[k] ?? null;
  if (cmd === 'SADD') { (sets[k] ??= new Set()).add(a); result = 1; }
  if (cmd === 'SMEMBERS') result = [...(sets[k] || [])];
  if (cmd === 'SISMEMBER') result = sets[k]?.has(a) ? 1 : 0;
  if (cmd === 'RPUSH') { (lists[k] ??= []).push(a); result = 1; }
  if (cmd === 'LRANGE') result = lists[k] || [];
  if (cmd === 'LSET') { lists[k][a] = b; result = 'OK'; }
  return { ok: true, json: async () => ({ result }) };
};
const res = () => ({ code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, send(x) { this.body = JSON.parse(x); } });
const { default: seed } = await import('../api/seed.js');
let r = res(); await seed({ query: {} }, r);
assert.equal(r.code, 200, JSON.stringify(r.body)); assert.ok(r.body.calls >= 30, 'seeded calls: ' + r.body.calls);
r = res(); await seed({ query: {} }, r); assert.match(r.body.note, /already/);
const calls = lists['calls:HUNCH7'].map(JSON.parse);
assert.ok(calls.every(c => c.exitPrice > 0 && c.entryPrice > 0)); assert.deepEqual([...sets['cm:HUNCH7']].sort(), ['ana_demo', 'demo', 'lecturer', 'lina_demo', 'tomas_demo']);
const { resolve, stats } = await import('../game.js');
const st = stats(calls.map(c => ({ ...c, res: resolve(c) })));
assert.equal(st.liveRows.length, 5); assert.ok(st.histRows.length >= 3);
// demo login works
const { default: auth } = await import('../api/auth.js');
r = res(); await auth({ method: 'POST', body: { action: 'login', username: 'demo', password: 'eigirdas' } }, r); assert.equal(r.code, 200);
// settlement stores exits of open live calls
const { settle } = await import('../api/calls.js');
lists['calls:ABCDEF'] = [JSON.stringify({ mode: 'live', t: 'SAP.DE', fk: '5m', dir: 'up', conf: 70, appUp: 0.5, stake: 100, entryTs: ts[100], entryPrice: 100 }), JSON.stringify({ mode: 'live', t: 'SAP.DE', fk: '15m', entryTs: ts.at(-2), entryPrice: 100 })];
const out = await settle('ABCDEF');
assert.ok(out[0].exitPrice > 0 && JSON.parse(lists['calls:ABCDEF'][0]).exitPrice > 0, 'settled call stored'); assert.equal(out[1].exitPrice, undefined, 'too recent stays open');
console.log('Seed tests passed');
