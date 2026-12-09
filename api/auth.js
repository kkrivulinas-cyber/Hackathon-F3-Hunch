// POST /api/auth {action:'register'|'login', username, password} -> {token, username}
// GET  /api/auth  (Authorization: Bearer token)                  -> {username}
import { body, db, hashPassword, checkPassword, makeToken, needUser, okUser, send, wrap, HttpError } from './_lib.js';

export default async function handler(req, res) {
  await wrap(res, async () => {
    if (req.method !== 'POST') return send(res, 200, { username: needUser(req) });
    const b = body(req), u = String(b.username || '').trim().toLowerCase(), pw = String(b.password || '');
    if (!okUser(u)) throw new HttpError(400, 'Username: 3–16 characters, letters, numbers or _.');
    if (pw.length < 6 || pw.length > 100) throw new HttpError(400, 'Password: at least 6 characters.');
    if (b.action === 'register') {
      const ok = await db(['SET', `u:${u}`, JSON.stringify({ ...hashPassword(pw), at: new Date().toISOString() }), 'NX']);
      if (!ok) throw new HttpError(409, 'That username is taken.');
    } else {
      const raw = await db(['GET', `u:${u}`]);
      if (!raw || !checkPassword(pw, JSON.parse(raw))) throw new HttpError(401, 'Wrong username or password.');
    }
    send(res, 200, { token: makeToken(u), username: u });
  });
}
