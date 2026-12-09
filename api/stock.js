// GET /api/stock?t=TICKER          -> daily prices (6 months) + intraday 1-minute prices (last 5 days) + SEC filings (US) + Reddit (US)
// Works for US tickers (AAPL) and Xetra/Frankfurt tickers (SAP.DE, RHM.DE). Data: Yahoo Finance, SEC EDGAR, ApeWisdom. No API key needed.
import { getJSON, okTicker, send } from './_lib.js';
import { marketOf } from '../game.js';

const Y = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const pad = c => String(c).padStart(10, '0');

export async function daily(t) {
  const r = (await getJSON(`${Y}${encodeURIComponent(t)}?range=6mo&interval=1d`, { ttl: 300 })).chart?.result?.[0];
  if (!r?.timestamp) throw new Error('no daily prices');
  const q = r.indicators.quote[0], out = { dates: [], close: [], volume: [] }, tz = r.meta.exchangeTimezoneName || 'UTC';
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  r.timestamp.forEach((ts, i) => { if (q.close[i] == null) return; out.dates.push(fmt.format(new Date(ts * 1000))); out.close.push(+q.close[i].toFixed(4)); out.volume.push(q.volume[i] || 0); });
  return { ...out, meta: { name: r.meta.longName || r.meta.shortName, currency: r.meta.currency, exchange: r.meta.fullExchangeName || r.meta.exchangeName, price: r.meta.regularMarketPrice } };
}
export async function intraday(t, ttl = 30) {
  const r = (await getJSON(`${Y}${encodeURIComponent(t)}?range=5d&interval=1m`, { ttl })).chart?.result?.[0];
  if (!r?.timestamp) throw new Error('no intraday prices');
  const q = r.indicators.quote[0], out = { ts: [], close: [] };
  r.timestamp.forEach((ts, i) => { if (q.close[i] == null) return; out.ts.push(ts); out.close.push(+q.close[i].toFixed(4)); });
  return out;
}
async function sec(t) {
  const map = await getJSON('https://www.sec.gov/files/company_tickers.json', { ttl: 86400 });
  const hit = Object.values(map).find(x => x.ticker === t); if (!hit) return [];
  const r = (await getJSON(`https://data.sec.gov/submissions/CIK${pad(hit.cik_str)}.json`, { ttl: 1800 })).filings.recent, f = [];
  for (let i = 0; i < Math.min(r.form.length, 80); i++) f.push({ form: r.form[i], date: r.filingDate[i], url: `https://www.sec.gov/Archives/edgar/data/${hit.cik_str}/${r.accessionNumber[i].replace(/-/g, '')}/${r.primaryDocument?.[i] || ''}` });
  return f;
}
async function reddit(t) {
  for (let p = 1; p <= 4; p++) {
    const j = await getJSON(`https://apewisdom.io/api/v1.0/filter/all-stocks/page/${p}`, { ttl: 900 });
    const h = j.results.find(x => x.ticker === t); if (h) return { rank: +h.rank, mentions: +h.mentions, prev: +h.mentions_24h_ago || 0 };
    if (p >= j.pages) break;
  }
  return null;
}

// Finnhub (free API key in FINNHUB_KEY): company profile + last 7 days of company news. US stocks on the free plan.
async function finnhub(t) {
  const k = process.env.FINNHUB_KEY; if (!k) return null;
  const d = x => x.toISOString().slice(0, 10), to = new Date(), from = new Date(Date.now() - 7 * 864e5);
  const [p, n] = await Promise.all([
    getJSON(`https://finnhub.io/api/v1/stock/profile2?symbol=${encodeURIComponent(t)}&token=${k}`, { ttl: 86400 }).catch(() => ({})),
    getJSON(`https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(t)}&from=${d(from)}&to=${d(to)}&token=${k}`, { ttl: 900 }).catch(() => [])
  ]);
  return { industry: p.finnhubIndustry || null, marketCap: p.marketCapitalization ? p.marketCapitalization * 1e6 : null,
    news: (Array.isArray(n) ? n : []).slice(0, 5).map(x => ({ headline: x.headline, source: x.source, url: x.url, datetime: x.datetime })) };
}

export default async function handler(req, res) {
  const t = String(req.query.t || '').toUpperCase().trim();
  if (!okTicker(t)) return send(res, 400, { error: 'Use a ticker like AAPL or SAP.DE.' });
  const us = marketOf(t) === 'US';
  const [d, i, s, a, f] = await Promise.allSettled([daily(t), intraday(t), us ? sec(t) : Promise.resolve([]), us ? reddit(t) : Promise.resolve(null), us ? finnhub(t) : Promise.resolve(null)]);
  if (d.status === 'rejected') return send(res, 404, { error: `No price data for ${t}.` });
  const D = d.value;
  send(res, 200, { t, market: us ? 'US' : 'DE', name: D.meta.name || t, exchange: D.meta.exchange, currency: D.meta.currency,
    daily: { dates: D.dates, close: D.close, volume: D.volume }, intra: i.status === 'fulfilled' ? i.value : null,
    filings: s.status === 'fulfilled' ? s.value : [], reddit: a.status === 'fulfilled' ? a.value : null,
    news: f.status === 'fulfilled' && f.value ? f.value.news : [], profile: f.status === 'fulfilled' && f.value ? { industry: f.value.industry, marketCap: f.value.marketCap } : null, asOf: new Date().toISOString() }, 30);
}
