// GET /api/seed -> creates the lecturer demo once: demo accounts and a demo club whose calls are built from REAL past prices.
// Safe to call again: it does nothing if the demo club already exists. Demo logins are listed in the README.
import { db, hashPassword, send, wrap } from './_lib.js';
import { daily, intraday } from './stock.js';
import { frame, suggest } from '../game.js';

const CODE = 'HUNCH7', CLUB = 'Demo club (MNG304 F3)';
const USERS = { demo: 'eigirdas', lecturer: 'hunch-demo', ana_demo: 'hunch-demo', tomas_demo: 'hunch-demo', lina_demo: 'hunch-demo' };
// player styles: hype chaser, careful researcher, chart reader, lecturer
const STYLE = {
  ana_demo: { reason: ['hype', 'hype', 'gut'], source: ['tiktok', 'tiktok', 'instagram'], conf: [90, 100, 100] },
  tomas_demo: { reason: ['news', 'fundamentals'], source: ['research', 'news'], conf: [60, 65, 70] },
  lina_demo: { reason: ['chart', 'chart', 'news'], source: ['reddit', 'research'], conf: [70, 75, 80] },
  lecturer: { reason: ['fundamentals', 'gut'], source: ['news', 'research'], conf: [60, 70] },
  demo: { reason: ['fundamentals', 'news', 'chart'], source: ['news', 'research'], conf: [60, 70, 80] }
};
const TICK = ['AAPL', 'NVDA', 'TSLA', 'GME', 'SAP.DE', 'RHM.DE', 'BMW.DE', 'SIE.DE'];

export default async function handler(req, res) {
  await wrap(res, async () => {
    if (await db(['GET', `club:${CODE}`])) return send(res, 200, { ok: true, note: 'Demo already exists.', club: CODE, logins: Object.keys(USERS) });
    let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280), pickOf = a => a[Math.floor(rnd() * a.length)];
    const D = {}, I = {};
    await Promise.all(TICK.map(async t => { try { D[t] = await daily(t); } catch {} try { I[t] = await intraday(t, 0); } catch {} }));
    for (const [u, pw] of Object.entries(USERS)) await db(['SET', `u:${u}`, JSON.stringify({ ...hashPassword(pw), at: new Date().toISOString(), demo: true }), 'NX']);
    await db(['SET', `club:${CODE}`, JSON.stringify({ name: CLUB, owner: 'lecturer', at: new Date().toISOString() })]);
    for (const u of Object.keys(USERS)) { await db(['SADD', `cm:${CODE}`, u]); await db(['SADD', `uc:${u}`, CODE]); }
    const calls = [];
    for (const name of Object.keys(USERS)) {
      const st = STYLE[name], plan = name === 'lecturer' || name === 'demo' ? [['live', '1d'], ['history', '5d'], ['history', '15m']]
        : [['live', '1d'], ['live', '3d'], ['live', '5m'], ['live', '15m'], ['live', '1d'], ...Array.from({ length: 6 }, (_, k) => ['history', ['1d', '3d', '5m', '10m', '15m', '5d'][k]])];
      for (const [mode, fk] of plan) {
        const f = frame(fk), t = pickOf(TICK.filter(x => (f.min ? I[x]?.ts.length > 200 : D[x]?.close.length > 60)));
        if (!t) continue;
        const S = f.min ? { x: I[t].ts, close: I[t].close } : { x: D[t].dates, close: D[t].close }, steps = f.min || f.days, n = S.close.length;
        let i = f.min ? 60 + Math.floor(rnd() * (n - steps - 80)) : n - 1 - steps - 2 - Math.floor(rnd() * 40);
        if (f.min) while (i > 60 && S.x[i + steps] - S.x[i] > (steps + 3) * 60) i--;
        const est = suggest(S.close, steps, i);
        const c = { id: `demo-${name}-${calls.length}`, name, t, mode, fk, dir: rnd() < 0.55 ? 'up' : 'down', conf: pickOf(st.conf), appUp: est.pUp, stake: pickOf([50, 100, 250]),
          reason: pickOf(st.reason), source: pickOf(st.source), at: new Date().toISOString(), demo: true,
          entryPrice: S.close[i], exitPrice: S.close[i + steps], exitAt: String(S.x[i + steps]) };
        if (mode === 'live') { if (f.min) c.entryTs = S.x[i]; else c.entryDate = S.x[i]; } else c.entryAt = String(S.x[i]);
        calls.push(c);
      }
    }
    for (const c of calls) await db(['RPUSH', `calls:${CODE}`, JSON.stringify(c)]);
    send(res, 200, { ok: true, club: CODE, calls: calls.length, logins: Object.keys(USERS) });
  });
}
