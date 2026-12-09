// GET  /api/clubs                       -> my clubs [{code, name, owner, members}]
// POST /api/clubs {action:'create', name} -> new club with a 6-character code
// POST /api/clubs {action:'join', code}   -> join a friend's club
import { body, db, needUser, newCode, okCode, send, wrap, HttpError } from './_lib.js';

async function info(code) {
  const raw = await db(['GET', `club:${code}`]); if (!raw) return null;
  return { code, ...JSON.parse(raw), members: (await db(['SMEMBERS', `cm:${code}`])).sort() };
}

export default async function handler(req, res) {
  await wrap(res, async () => {
    const me = needUser(req);
    if (req.method === 'POST') {
      const b = body(req);
      if (b.action === 'create') {
        const name = String(b.name || '').trim().slice(0, 30);
        if (name.length < 2) throw new HttpError(400, 'Give the club a name.');
        let code = null;
        for (let k = 0; k < 5 && !code; k++) { const c = newCode(); if (await db(['SET', `club:${c}`, JSON.stringify({ name, owner: me, at: new Date().toISOString() }), 'NX'])) code = c; }
        if (!code) throw new HttpError(500, 'Could not make a code, try again.');
        await db(['SADD', `cm:${code}`, me]); await db(['SADD', `uc:${me}`, code]);
        return send(res, 200, await info(code));
      }
      if (b.action === 'join') {
        const code = String(b.code || '').trim().toUpperCase();
        if (!okCode(code) || !(await db(['GET', `club:${code}`]))) throw new HttpError(404, 'No club with that code.');
        await db(['SADD', `cm:${code}`, me]); await db(['SADD', `uc:${me}`, code]);
        return send(res, 200, await info(code));
      }
      throw new HttpError(400, 'Unknown action.');
    }
    const codes = await db(['SMEMBERS', `uc:${me}`]);
    send(res, 200, { clubs: (await Promise.all(codes.map(info))).filter(Boolean) });
  });
}
