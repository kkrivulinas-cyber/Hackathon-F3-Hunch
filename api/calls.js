// GET  /api/calls?club=CODE   -> every call in the club (members only)
// POST /api/calls {club, call} -> add a call. For LIVE calls the server sets the entry price and time
//                                 from real market data, and refuses them while the market is closed.
import { body, db, needUser, okCode, okTicker, send, wrap, HttpError } from './_lib.js';
import { marketOf, marketStatus, exchangeDate, frame, REASONS, SOURCES } from '../game.js';
import { intraday } from './stock.js';

const num = (x, a, b) => Math.max(a, Math.min(b, +x || 0));

export async function liveEntry(t, fk, now = Date.now()) {
  const mk = marketOf(t), st = marketStatus(mk, now), f = frame(fk);
  if (!st.open) throw new HttpError(409, 'Market closed');
  if (f.min && st.closeTs - now < f.min * 60e3) throw new HttpError(409, `Less than ${f.min} minutes before the close. Pick a day call or come back tomorrow.`);
  const intra = await intraday(t, 0);
  const i = intra.ts.length - 1;
  if (i < 0 || now / 1000 - intra.ts[i] > 25 * 60) throw new HttpError(409, 'No live price right now. Try another stock.');
  return { entryTs: intra.ts[i], entryPrice: intra.close[i], entryDate: exchangeDate(mk, now) };
}

export default async function handler(req, res) {
  await wrap(res, async () => {
    const me = needUser(req);
    const club = String((req.method === 'POST' ? body(req).club : req.query.club) || '').toUpperCase();
    if (!okCode(club) || !(await db(['SISMEMBER', `cm:${club}`, me]))) throw new HttpError(403, 'You are not in this club.');
    if (req.method !== 'POST') return send(res, 200, { calls: (await db(['LRANGE', `calls:${club}`, 0, -1])).map(s => JSON.parse(s)) });
    const c = body(req).call || {}, t = String(c.t || '').toUpperCase();
    if (!okTicker(t)) throw new HttpError(400, 'Bad ticker.');
    const call = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: me, t, mode: c.mode === 'live' ? 'live' : 'history',
      fk: frame(c.fk).k, dir: c.dir === 'down' ? 'down' : 'up', conf: num(c.conf, 50, 100), appUp: num(c.appUp, 0, 1),
      stake: [50, 100, 250].includes(+c.stake) ? +c.stake : 100, reason: REASONS[c.reason] ? c.reason : 'gut', source: SOURCES[c.source] ? c.source : 'research', at: new Date().toISOString()
    };
    if (call.mode === 'live') Object.assign(call, await liveEntry(t, call.fk));
    else Object.assign(call, { entryPrice: num(c.entryPrice, 0, 1e7), exitPrice: num(c.exitPrice, 0, 1e7), entryAt: String(c.entryAt || '').slice(0, 20), exitAt: String(c.exitAt || '').slice(0, 20) });
    await db(['RPUSH', `calls:${club}`, JSON.stringify(call)]); await db(['LTRIM', `calls:${club}`, -3000, -1]);
    send(res, 200, { call });
  });
}
