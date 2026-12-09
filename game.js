// Hunch game logic. Pure functions shared by the browser, the API and the tests.

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- markets ---------- */
export const MARKETS = {
  US: { label: 'US · NYSE / Nasdaq', short: 'US', tz: 'America/New_York', open: [9, 30], close: [16, 0], cur: '$', suffix: '',
    holidays: ['2026-11-26', '2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31'] },
  DE: { label: 'Germany · Xetra / Frankfurt', short: 'Frankfurt', tz: 'Europe/Berlin', open: [9, 0], close: [17, 30], cur: '€', suffix: '.DE',
    holidays: ['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01', '2027-03-26', '2027-03-29', '2027-05-01'] }
};
export const marketOf = t => (/\.(DE|F)$/.test(t) ? 'DE' : 'US');

const FMT = {};
function parts(ts, tz) {
  const f = FMT[tz] ??= new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' });
  const o = Object.fromEntries(f.formatToParts(new Date(ts)).map(p => [p.type, p.value]));
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second, wd: o.weekday, date: `${o.year}-${o.month}-${o.day}` };
}
function zoned(y, m, d, h, mi, tz) { // wall-clock time in tz -> UTC ms
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const p = parts(guess, tz), off = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - guess;
  return guess - off;
}
const tradingDay = (p, M) => !['Sat', 'Sun'].includes(p.wd) && !M.holidays.includes(p.date);

export function marketStatus(mk, now = Date.now()) {
  const M = MARKETS[mk], p = parts(now, M.tz);
  const openTs = zoned(p.y, p.m, p.d, ...M.open, M.tz), closeTs = zoned(p.y, p.m, p.d, ...M.close, M.tz);
  if (tradingDay(p, M) && now >= openTs && now < closeTs) return { open: true, closeTs, today: p.date };
  for (let k = 0; k < 10; k++) {
    const day = parts(now + k * 864e5, M.tz), o = zoned(day.y, day.m, day.d, ...M.open, M.tz);
    if (tradingDay(day, M) && o > now) return { open: false, nextOpen: o, today: p.date };
  }
  return { open: false, nextOpen: null, today: p.date };
}
export const exchangeDate = (mk, ts = Date.now()) => parts(ts, MARKETS[mk].tz).date;

/* ---------- call options ---------- */
export const FRAMES = [
  { k: '5m', label: '5 min', min: 5 }, { k: '10m', label: '10 min', min: 10 }, { k: '15m', label: '15 min', min: 15 },
  { k: '1d', label: '1 day', days: 1 }, { k: '3d', label: '3 days', days: 3 }, { k: '5d', label: '5 days', days: 5 }
];
export const frame = k => FRAMES.find(f => f.k === k) || FRAMES[3];
export const REASONS = {
  news: { label: 'News or earnings', ev: 'strong', right: 20, wrong: 10 },
  fundamentals: { label: 'Company numbers', ev: 'strong', right: 20, wrong: 10 },
  chart: { label: 'Chart trend', ev: 'medium', right: 10, wrong: 5 },
  gut: { label: 'Gut feeling', ev: 'none', right: 0, wrong: 0 },
  hype: { label: 'Everyone is talking about it', ev: 'hype', right: -10, wrong: -10 }
};
export const SOURCES = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', reddit: 'Reddit', x: 'X', chat: 'Group chat', news: 'News', research: 'Own research' };
export const SOCIAL = ['tiktok', 'instagram', 'youtube', 'reddit', 'x', 'chat'];

/* ---------- estimate ---------- */
const OFFERING = /^(S-1|S-3|F-1|F-3|424B[1-5]|S-1\/A|F-1\/A|S-3\/A)$/;
const CATALYST = /^(8-K|6-K|10-Q|10-K|20-F)$/;
export function flags(daily, filings = [], i = daily.close.length - 1) {
  const c = daily.close, v = daily.volume, out = [];
  if (!c || i < 21) return out;
  const avg = v.slice(i - 20, i).reduce((a, b) => a + b, 0) / 20, ret5 = c[i] / c[i - 5] - 1, rvol = avg ? Math.max(...v.slice(i - 4, i + 1)) / avg : 0;
  const date = new Date(daily.dates[i] + 'T00:00:00Z'), ago = d => (date - new Date(d + 'T00:00:00Z')) / 864e5;
  const offer = filings.find(f => OFFERING.test(f.form) && ago(f.date) >= 0 && ago(f.date) <= 180);
  const cat = filings.find(f => CATALYST.test(f.form) && ago(f.date) >= 0 && ago(f.date) <= 5);
  if (ret5 > 0.2) out.push({ k: 'runup', tilt: -0.05, text: `Up ${Math.round(ret5 * 100)}% in 5 days: big run-ups often fade` });
  if (ret5 < -0.2) out.push({ k: 'drop', tilt: 0.03, text: `Down ${Math.round(-ret5 * 100)}% in 5 days: sharp drops sometimes bounce` });
  if (rvol > 3) out.push({ k: 'volume', tilt: -0.03, text: `Volume ${rvol.toFixed(1)}× normal: the crowd just arrived` });
  if (offer) out.push({ k: 'offering', tilt: -0.04, text: `Filed to sell new shares (${offer.form}, ${offer.date})`, url: offer.url });
  if ((ret5 > 0.2 || rvol > 3) && !cat && filings.length) out.push({ k: 'unexplained', tilt: -0.03, text: 'Big move with no company filing behind it' });
  return out;
}
// Probability of UP after `steps` bars, from the stock's own history before index i, shrunk to 50%.
export function suggest(close, steps, i = close.length - 1, fl = []) {
  let ups = 0, n = 0;
  for (let j = Math.max(0, i - 240); j + steps <= i; j++) { n++; if (close[j + steps] > close[j]) ups++; }
  const base = (ups + 5) / (n + 10);
  return { pUp: Math.round(clamp(base + fl.reduce((a, f) => a + f.tilt, 0), 0.3, 0.7) * 100) / 100, n, ups };
}

/* ---------- scoring: two systems ---------- */
const brier = (right, conf) => Math.round(100 - 400 * ((right ? 1 : 0) - conf / 100) ** 2);
const beats = (right, conf, appP) => appP != null && ((right ? 1 : 0) - conf / 100) ** 2 < ((right ? 1 : 0) - appP) ** 2;
// LIVE: points add up. Day calls count double because they are rarer and riskier.
export function livePoints({ right, conf, reason, source, appP, fk }) {
  const r = REASONS[reason] || REASONS.gut, mult = frame(fk).days ? 2 : 1;
  const accuracy = brier(right, conf), reasoning = right ? r.right : r.wrong, beat = beats(right, conf, appP) ? 15 : 0, research = source === 'research' ? 5 : 0;
  return { accuracy, reasoning, beat, research, mult, total: (accuracy + reasoning + beat + research) * mult };
}
// HISTORY: unlimited rounds, so players are ranked by their AVERAGE over the last 20 rounds (a skill rating), not a sum.
export function historyPoints({ right, conf, reason, appP }) {
  const r = REASONS[reason] || REASONS.gut;
  const accuracy = brier(right, conf), reasoning = Math.round((right ? r.right : r.wrong) / 2), beat = beats(right, conf, appP) ? 10 : 0;
  return { accuracy, reasoning, beat, research: 0, mult: 1, total: accuracy + reasoning + beat };
}
export const previewPts = (mode, conf, reason, fk) => {
  const f = mode === 'live' ? livePoints : historyPoints;
  return { ifRight: f({ right: true, conf, reason, fk }).total, ifWrong: f({ right: false, conf, reason, fk }).total };
};

/* ---------- resolution ---------- */
// call.entryTs (unix s, intraday) or call.entryDate (daily). data: {daily, intra}
export function resolve(call, data) {
  const f = frame(call.fk); let exit = null, exitAt = null;
  if (call.exitPrice != null) { exit = call.exitPrice; exitAt = call.exitAt; } // history rounds, and live calls already settled on the server
  else if (f.min && data?.intra) {
    const target = call.entryTs + f.min * 60, i = data.intra.ts.findIndex(t => t >= target);
    if (i >= 0 && data.intra.ts[i] - target < 30 * 60) { exit = data.intra.close[i]; exitAt = data.intra.ts[i]; }
  } else if (f.days && data?.daily) {
    const after = data.daily.dates.map((d, i) => [d, i]).filter(([d]) => d > call.entryDate);
    if (after.length >= f.days) { const i = after[f.days - 1][1]; exit = data.daily.close[i]; exitAt = data.daily.dates[i]; }
  }
  if (exit == null) return null;
  const ret = exit / call.entryPrice - 1, right = call.dir === 'up' ? ret > 0 : ret < 0;
  const appP = call.dir === 'up' ? call.appUp : 1 - call.appUp;
  const pts = (call.mode === 'live' ? livePoints : historyPoints)({ right, conf: call.conf, reason: call.reason, source: call.source, appP, fk: call.fk });
  return { exit, exitAt, ret, right, pnl: call.stake * ret * (call.dir === 'up' ? 1 : -1), pts };
}

/* ---------- leaderboards ---------- */
export function stats(calls) {
  const live = {}, hist = {}, league = { hype: [], evidence: [], social: [], research: [] };
  for (const c of calls) {
    const book = c.mode === 'live' ? live : hist;
    const m = book[c.name] ??= { name: c.name, pts: 0, n: 0, right: 0, conf: 0, pnl: 0, open: 0, recent: [] };
    if (!c.res) { m.open++; continue; }
    m.n++; m.pts += c.res.pts.total; m.right += c.res.right ? 1 : 0; m.conf += c.conf; m.pnl += c.res.pnl; m.recent.push(c.res.pts.total);
    const ev = REASONS[c.reason]?.ev;
    (ev === 'strong' || ev === 'medium' ? league.evidence : league.hype).push(c);
    if (SOCIAL.includes(c.source)) league.social.push(c); else league.research.push(c);
  }
  const fin = m => ({ ...m, hit: m.n ? m.right / m.n : null, avgConf: m.n ? m.conf / m.n / 100 : null, over: m.n ? m.conf / m.n / 100 - m.right / m.n : null,
    rating: m.recent.length ? Math.round(m.recent.slice(-20).reduce((a, b) => a + b, 0) / Math.min(20, m.recent.length)) : null });
  const liveRows = Object.values(live).map(fin).sort((a, b) => b.pts - a.pts);
  const histRows = Object.values(hist).map(fin).sort((a, b) => (b.n >= 5) - (a.n >= 5) || (b.rating ?? -999) - (a.rating ?? -999));
  const sum = a => ({ n: a.length, hit: a.length ? a.filter(c => c.res.right).length / a.length : null, avg: a.length ? a.reduce((s, c) => s + c.res.pts.accuracy, 0) / a.length : null });
  return { liveRows, histRows, league: Object.fromEntries(Object.entries(league).map(([k, v]) => [k, sum(v)])) };
}
