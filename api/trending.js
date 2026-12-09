// GET /api/trending -> tickers whose Reddit mentions jumped most in 24h (ApeWisdom, no key)
import { getJSON, send } from './_lib.js';

export default async function handler(req, res) {
  try {
    const j = await getJSON('https://apewisdom.io/api/v1.0/filter/all-stocks/page/1', { ttl: 900 });
    const list = j.results
      .map(x => ({ t: x.ticker, name: String(x.name).replace(/&amp;/g, '&'), mentions: +x.mentions, prev: +x.mentions_24h_ago || 0, rank: +x.rank }))
      .filter(x => x.mentions >= 10 && !/^(SPY|QQQ|IWM|VOO|DIA)$/.test(x.t))
      .map(x => ({ ...x, jump: (x.mentions + 1) / (x.prev + 1) }))
      .sort((a, b) => b.jump - a.jump).slice(0, 8);
    send(res, 200, { asOf: new Date().toISOString(), list }, 900);
  } catch (e) { send(res, 502, { error: String(e.message || e), list: [] }); }
}
