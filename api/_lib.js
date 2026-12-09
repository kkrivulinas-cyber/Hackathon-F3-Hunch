// Shared helpers for the serverless API. Files starting with "_" are not routes on Vercel.
import { scryptSync, randomBytes, createHmac, timingSafeEqual, randomInt } from 'node:crypto';

const SEC_UA = process.env.SEC_USER_AGENT || 'Hunch student project (ISM University) contact@example.com';
const cache = new Map();
export const clearCache = () => cache.clear(); // used by tests

export async function getJSON(url, { headers = {}, ttl = 600 } = {}) {
  const hit = cache.get(url);
  if (hit && hit.exp > Date.now()) return hit.data;
  const r = await fetch(url, { headers: { 'User-Agent': SEC_UA, Accept: 'application/json', ...headers } });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  const data = await r.json();
  if (ttl) cache.set(url, { data, exp: Date.now() + ttl * 1000 });
  return data;
}

export const okTicker = t => /^[A-Z0-9][A-Z0-9.\-]{0,9}$/.test(t || '');
export const okUser = u => /^[a-z0-9_]{3,16}$/.test(u || '');
export const okCode = c => /^[A-Z2-9]{6}$/.test(c || '');

export function send(res, status, body, maxAge = 0) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', maxAge ? `s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 4}` : 'no-store');
  res.status(status).send(JSON.stringify(body));
}
export const body = req => (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {});

export class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
// Upstash Redis over REST (Vercel's Upstash/KV integration). The result itself may be null (e.g. SET NX on an existing key).
export async function db(cmd) {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new HttpError(501, 'Database not configured: add Upstash Redis in Vercel (see README).');
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error('database answered ' + r.status);
  return (await r.json()).result;
}

/* passwords + sessions */
export function hashPassword(pw, salt = randomBytes(16).toString('hex')) { return { salt, hash: scryptSync(pw, salt, 32).toString('hex') }; }
export function checkPassword(pw, { salt, hash }) { const h = scryptSync(pw, salt, 32); const b = Buffer.from(hash, 'hex'); return b.length === h.length && timingSafeEqual(h, b); }
const secret = () => process.env.AUTH_SECRET || 'dev-only-secret-set-AUTH_SECRET-in-vercel';
export function makeToken(user, days = 30) {
  const p = Buffer.from(JSON.stringify({ u: user, exp: Date.now() + days * 864e5 })).toString('base64url');
  return p + '.' + createHmac('sha256', secret()).update(p).digest('base64url');
}
export function userFrom(req) {
  const t = String(req.headers?.authorization || '').replace(/^Bearer /, ''), [p, sig] = t.split('.');
  if (!p || !sig) return null;
  const want = createHmac('sha256', secret()).update(p).digest('base64url');
  if (want.length !== sig.length || !timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  try { const { u, exp } = JSON.parse(Buffer.from(p, 'base64url').toString()); return exp > Date.now() ? u : null; } catch { return null; }
}
export function needUser(req) { const u = userFrom(req); if (!u) throw new HttpError(401, 'Please log in again.'); return u; }
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
export async function wrap(res, fn) { try { await fn(); } catch (e) { send(res, e.status || 500, { error: String(e.message || e) }); } }
