// /api/sync — GET ?code=XXX → latest state; POST body {code,state} → saves
// Storage: Vercel Blob, one file per family code: sync/<code>.json
// Auth: server-side BLOB_READ_WRITE_TOKEN (never exposed to client)

import { put, head } from '@vercel/blob';

const CODE_RE = /^[A-Z0-9]{4,12}$/;

export default async function handler(req, res) {
  // Permissive CORS so the static HTML can talk to it from the same origin
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }

  try {
    if (req.method === 'GET') {
      const code = String(req.query.code || '').toUpperCase();
      if (!CODE_RE.test(code)) { res.status(400).json({ error: 'invalid code' }); return; }
      const key = `sync/${code}.json`;
      let info;
      try { info = await head(key); } catch { info = null; }
      if (!info) { res.status(200).json({ state: null, updatedAt: 0 }); return; }
      const r = await fetch(info.url, { cache: 'no-store' });
      if (!r.ok) { res.status(502).json({ error: 'fetch failed' }); return; }
      const body = await r.json();
      res.status(200).json(body);
      return;
    }

    if (req.method === 'POST') {
      // Parse JSON body (Vercel doesn't always auto-parse)
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
      if (!body) body = {};
      const code = String(body.code || '').toUpperCase();
      if (!CODE_RE.test(code)) { res.status(400).json({ error: 'invalid code' }); return; }
      if (!body.state || typeof body.state !== 'object') { res.status(400).json({ error: 'missing state' }); return; }
      const key = `sync/${code}.json`;
      const payload = { state: body.state, updatedAt: Date.now() };
      await put(key, JSON.stringify(payload), {
        access: 'public',
        contentType: 'application/json',
        allowOverwrite: true,
        addRandomSuffix: false,
        cacheControlMaxAge: 0,
      });
      res.status(200).json(payload);
      return;
    }

    res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    console.error('sync error', e);
    res.status(500).json({ error: String(e.message || e) });
  }
}
