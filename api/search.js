// GET /api/search?q=rheinmetall&market=DE -> matching stocks on that market (Yahoo Finance search, no key)
import { getJSON, send } from './_lib.js';

const EX = { US: ['NMS', 'NYQ', 'NGM', 'NCM', 'ASE', 'PCX', 'BTS'], DE: ['GER', 'FRA'] };

export default async function handler(req, res) {
  const q = String(req.query.q || '').trim().slice(0, 40), mk = req.query.market === 'DE' ? 'DE' : 'US';
  if (q.length < 1) return send(res, 200, { results: [] });
  try {
    const j = await getJSON(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=20&newsCount=0`, { ttl: 3600 });
    let r = (j.quotes || []).filter(x => x.quoteType === 'EQUITY' && EX[mk].includes(x.exchange));
    if (mk === 'DE') { const xetra = r.filter(x => x.symbol.endsWith('.DE')); r = xetra.length ? xetra : r; } // prefer Xetra listing
    send(res, 200, { results: r.slice(0, 8).map(x => ({ t: x.symbol, name: x.shortname || x.longname || x.symbol, ex: x.exchDisp || x.exchange })) }, 3600);
  } catch (e) { send(res, 502, { error: String(e.message || e), results: [] }); }
}
