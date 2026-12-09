// Offline tests: `npm test`. Data sources and the database are mocked in their documented shapes.
import assert from 'node:assert/strict';
import { livePoints, historyPoints, previewPts, suggest, flags, resolve, stats, marketStatus, marketOf } from '../game.js';

/* scoring: two systems */
assert.equal(livePoints({ right: true, conf: 100, fk: '5m' }).total, 100);
assert.equal(livePoints({ right: true, conf: 100, fk: '1d' }).total, 200, 'day calls count double');
assert.equal(livePoints({ right: false, conf: 100, fk: '5m' }).total, -300);
assert.equal(livePoints({ right: true, conf: 80, reason: 'news', source: 'research', appP: 0.55, fk: '10m' }).total, 84 + 20 + 15 + 5);
assert.equal(historyPoints({ right: true, conf: 80, reason: 'news', appP: 0.55 }).total, 84 + 10 + 10);
assert.equal(historyPoints({ right: true, conf: 50 }).total, 0);
assert.deepEqual(previewPts('live', 90, 'gut', '5m'), { ifRight: 96, ifWrong: -224 });
const ev = c => 0.6 * livePoints({ right: true, conf: c, fk: '5m' }).accuracy + 0.4 * livePoints({ right: false, conf: c, fk: '5m' }).accuracy;
assert.ok(ev(60) > ev(100) && ev(60) > ev(80), 'honest confidence scores best on average');

/* markets: hours, weekends, holidays */
const at = s => Date.parse(s);
assert.equal(marketStatus('DE', at('2026-12-09T10:00:00Z')).open, true, 'Xetra open Wed 11:00 Berlin');
assert.equal(marketStatus('US', at('2026-12-09T10:00:00Z')).open, false, 'NYSE closed at 05:00 New York');
assert.equal(new Date(marketStatus('US', at('2026-12-09T10:00:00Z')).nextOpen).toISOString(), '2026-12-09T14:30:00.000Z');
assert.equal(new Date(marketStatus('DE', at('2026-12-12T12:00:00Z')).nextOpen).toISOString(), '2026-12-14T08:00:00.000Z', 'weekend -> Monday 09:00 Berlin');
assert.equal(new Date(marketStatus('DE', at('2026-12-23T17:00:00Z')).nextOpen).toISOString(), '2026-12-28T08:00:00.000Z', 'skips Xetra Christmas holidays');
assert.equal(marketStatus('US', at('2026-07-08T19:59:00Z')).open, true, 'summer time: 15:59 New York');
assert.equal(marketStatus('US', at('2026-07-08T20:00:00Z')).open, false);
assert.equal(marketOf('SAP.DE'), 'DE'); assert.equal(marketOf('AAPL'), 'US');

/* estimate + flags */
const daily = { dates: [], close: [], volume: [] };
for (let i = 0; i < 90; i++) { daily.dates.push(new Date(Date.UTC(2026, 5, 1) + i * 864e5).toISOString().slice(0, 10)); daily.close.push(i < 84 ? 2 + Math.sin(i) * 0.05 : 2 * (1 + (i - 83) * 0.12)); daily.volume.push(i < 84 ? 1e5 : 1e6); }
const fl = flags(daily, [{ form: '424B5', date: daily.dates[85], url: 'u' }], 89);
assert.deepEqual(fl.map(x => x.k).sort(), ['offering', 'runup', 'unexplained', 'volume']);
const s = suggest(daily.close, 1, 89, fl), s0 = suggest(daily.close, 1, 60);
assert.ok(s.pUp < s0.pUp && s.pUp >= 0.3);

/* resolution: minutes, days, history */
const intra = { ts: [], close: [] }; for (let i = 0; i < 60; i++) { intra.ts.push(1_800_000_000 + i * 60); intra.close.push(10 + i * 0.01); }
const m = resolve({ mode: 'live', fk: '10m', dir: 'up', conf: 70, appUp: 0.5, stake: 100, reason: 'chart', source: 'x', entryTs: intra.ts[5], entryPrice: intra.close[5] }, { intra });
assert.equal(m.exitAt, intra.ts[15]); assert.ok(m.right); assert.equal(m.pts.total, (64 + 10 + 15) * 1);
assert.equal(resolve({ mode: 'live', fk: '15m', dir: 'up', conf: 70, appUp: 0.5, stake: 100, entryTs: intra.ts[50], entryPrice: 10 }, { intra }), null, 'still open');
const d = resolve({ mode: 'live', fk: '3d', dir: 'down', conf: 60, appUp: 0.5, stake: 100, reason: 'gut', source: 'x', entryDate: daily.dates[80], entryPrice: daily.close[80] }, { daily });
assert.equal(d.exitAt, daily.dates[83]); assert.equal(d.pts.mult, 2);
const h = resolve({ mode: 'history', fk: '5m', dir: 'up', conf: 90, appUp: 0.5, stake: 100, reason: 'hype', entryPrice: 10, exitPrice: 9 });
assert.equal(h.right, false); assert.equal(h.pts.total, -224 - 5);

/* stats: separate leagues */
const C = (name, mode, right, conf, reason = 'gut', source = 'research') => ({ name, mode, conf, reason, source, res: { right, pnl: right ? 5 : -5, pts: { total: right ? 50 : -50, accuracy: right ? 50 : -50 } } });
const st = stats([C('ana', 'live', true, 80), C('tom', 'live', false, 90, 'hype', 'tiktok'), ...Array.from({ length: 6 }, () => C('lin', 'history', true, 70, 'news')), C('ana', 'history', true, 60)]);
assert.equal(st.liveRows[0].name, 'ana'); assert.equal(st.histRows[0].name, 'lin', 'needs 5 rounds to rank'); assert.equal(st.histRows[0].rating, 50);
assert.equal(st.league.hype.n, 2 + 1); assert.equal(st.league.social.n, 1);

/* API: auth, clubs, calls with a mocked Upstash */
process.env.UPSTASH_REDIS_REST_URL = 'https://r'; process.env.UPSTASH_REDIS_REST_TOKEN = 't'; process.env.AUTH_SECRET = 'test-secret';
const kv = {}, sets = {}, lists = {};
const redisMock = async (u, o) => {
  const [cmd, k, a, b] = JSON.parse(o.body); let result = null;
  if (cmd === 'SET') { if (b === 'NX' && k in kv) result = null; else { kv[k] = a; result = 'OK'; } }
  if (cmd === 'GET') result = kv[k] ?? null;
  if (cmd === 'SADD') { (sets[k] ??= new Set()).add(a); result = 1; }
  if (cmd === 'SMEMBERS') result = [...(sets[k] || [])];
  if (cmd === 'SISMEMBER') result = sets[k]?.has(a) ? 1 : 0;
  if (cmd === 'RPUSH') { (lists[k] ??= []).push(a); result = lists[k].length; }
  if (cmd === 'LTRIM') result = 'OK';
  if (cmd === 'LRANGE') result = lists[k] || [];
  return { ok: true, json: async () => ({ result }) };
};
globalThis.fetch = redisMock;
const res = () => ({ code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, send(x) { this.body = JSON.parse(x); } });
const { default: authApi } = await import('../api/auth.js'), { default: clubsApi } = await import('../api/clubs.js'), { default: callsApi } = await import('../api/calls.js');
let r = res(); await authApi({ method: 'POST', body: { action: 'register', username: 'Kostas', password: 'secret1' } }, r);
assert.equal(r.code, 200); assert.equal(r.body.username, 'kostas'); const tok = r.body.token;
assert.ok(!kv['u:kostas'].includes('secret1'), 'password is hashed');
r = res(); await authApi({ method: 'POST', body: { action: 'register', username: 'kostas', password: 'other12' } }, r); assert.equal(r.code, 409);
r = res(); await authApi({ method: 'POST', body: { action: 'login', username: 'kostas', password: 'wrong12' } }, r); assert.equal(r.code, 401);
r = res(); await authApi({ method: 'POST', body: { action: 'login', username: 'kostas', password: 'secret1' } }, r); assert.equal(r.code, 200);
r = res(); await authApi({ method: 'POST', body: { action: 'register', username: 'ana', password: 'anapass' } }, r); const tokAna = r.body.token;
const H = t => ({ authorization: 'Bearer ' + t });
r = res(); await clubsApi({ method: 'GET', headers: {} }, r); assert.equal(r.code, 401);
r = res(); await clubsApi({ method: 'POST', headers: H(tok), body: { action: 'create', name: 'ISM F3' } }, r);
assert.equal(r.code, 200); const code = r.body.code; assert.match(code, /^[A-Z2-9]{6}$/);
r = res(); await clubsApi({ method: 'POST', headers: H(tokAna), body: { action: 'join', code } }, r); assert.deepEqual(r.body.members, ['ana', 'kostas']);
r = res(); await clubsApi({ method: 'POST', headers: H(tokAna), body: { action: 'join', code: 'ZZZZZZ' } }, r); assert.equal(r.code, 404);
r = res(); await callsApi({ method: 'POST', headers: H(tokAna), body: { club: code, call: { t: 'SAP.DE', mode: 'history', fk: '5m', dir: 'up', conf: 150, stake: 9, reason: 'x', source: 'tiktok', entryPrice: 10, exitPrice: 11, name: 'kostas' } } }, r);
assert.equal(r.code, 200); assert.equal(r.body.call.name, 'ana', 'name comes from the login, not the request'); assert.equal(r.body.call.conf, 100); assert.equal(r.body.call.reason, 'gut');
r = res(); await callsApi({ method: 'GET', headers: H(tok), query: { club: code } }, r); assert.equal(r.body.calls.length, 1);
r = res(); await callsApi({ method: 'GET', headers: H(tok), query: { club: 'ABCDEF' } }, r); assert.equal(r.code, 403);
r = res(); await callsApi({ method: 'GET', headers: { authorization: 'Bearer ' + tok.slice(0, -2) + 'xx' }, query: { club: code } }, r); assert.equal(r.code, 401, 'tampered token rejected');

/* live entry: server sets price from intraday data; refused when closed */
const { liveEntry } = await import('../api/calls.js');
const now = Date.parse('2026-12-09T10:00:00Z'), ts = Array.from({ length: 30 }, (_, i) => now / 1000 - (29 - i) * 60);
globalThis.fetch = async u => ({ ok: true, json: async () => ({ chart: { result: [{ meta: {}, timestamp: ts, indicators: { quote: [{ close: ts.map((_, i) => 100 + i) }] } }] } }) });
const e1 = await liveEntry('SAP.DE', '5m', now); assert.equal(e1.entryPrice, 129); assert.equal(e1.entryDate, '2026-12-09');
await assert.rejects(liveEntry('AAPL', '5m', now), /Market closed/);
await assert.rejects(liveEntry('SAP.DE', '15m', Date.parse('2026-12-09T16:20:00Z')), /Less than 15 minutes/);

/* stock + search routes */
(await import('../api/_lib.js')).clearCache();
const Y = { chart: { result: [{ meta: { currency: 'EUR', exchangeTimezoneName: 'Europe/Berlin', longName: 'SAP SE', fullExchangeName: 'XETRA' }, timestamp: daily.dates.map(x => Date.parse(x) / 1000 + 50000), indicators: { quote: [{ close: daily.close, volume: daily.volume }] } }] } };
globalThis.fetch = async u => String(u).includes('/v1/finance/search') ? { ok: true, json: async () => ({ quotes: [{ symbol: 'RHM.F', quoteType: 'EQUITY', exchange: 'FRA', shortname: 'Rheinmetall' }, { symbol: 'RHM.DE', quoteType: 'EQUITY', exchange: 'GER', shortname: 'Rheinmetall AG', exchDisp: 'XETRA' }, { symbol: 'RNMBY', quoteType: 'EQUITY', exchange: 'PNK' }] }) } : { ok: true, json: async () => Y };
const { default: stockApi } = await import('../api/stock.js'), { default: searchApi } = await import('../api/search.js');
r = res(); await stockApi({ query: { t: 'sap.de' } }, r); assert.equal(r.code, 200); assert.equal(r.body.market, 'DE'); assert.equal(r.body.daily.close.length, 90); assert.equal(r.body.name, 'SAP SE'); assert.deepEqual(r.body.filings, []);
r = res(); await searchApi({ query: { q: 'rheinmetall', market: 'DE' } }, r); assert.deepEqual(r.body.results.map(x => x.t), ['RHM.DE']);
r = res(); await searchApi({ query: { q: 'rheinmetall', market: 'US' } }, r); assert.equal(r.body.results.length, 0);

console.log('All tests passed');
