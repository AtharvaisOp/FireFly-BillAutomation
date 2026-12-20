// Bill register: one private JSON file in Vercel Blob, shared by every device.
// GET  /api/bills          -> { bills: [...] }
// POST /api/bills {bill}   -> upsert one bill by id (newest updatedAt wins) -> { bill }
// GET  /api/bills?check=1  -> write/read round trip, to confirm storage works
const PATH = 'register.json';
const fs = require('fs');

function backend() {
  if (process.env.BILLS_BACKEND === 'file') {      // local testing only
    const f = process.env.BILLS_FILE || '/tmp/firefly-register.json';
    return {
      async read() { try { const t = fs.readFileSync(f, 'utf8'); return { data: JSON.parse(t), etag: String(t.length) }; } catch (e) { return { data: { bills: [] }, etag: null }; } },
      async write(data) { fs.writeFileSync(f, JSON.stringify(data)); },
    };
  }
  const { get, put } = require('@vercel/blob');
  return {
    async read() {
      const r = await get(PATH, { access: 'private', useCache: false });
      if (!r || r.statusCode !== 200) return { data: { bills: [] }, etag: null };
      const text = await new Response(r.stream).text();
      return { data: JSON.parse(text), etag: r.blob.etag };
    },
    async write(data, etag) {
      const opts = { access: 'private', contentType: 'application/json', allowOverwrite: true, addRandomSuffix: false };
      if (etag) opts.ifMatch = etag;
      await put(PATH, JSON.stringify(data), opts);
    },
  };
}

const clean = (b) => {
  const o = {
    id: String(b.id || '').slice(0, 80),
    no: String(b.no || '').slice(0, 40),
    status: ['draft', 'sent', 'approved', 'discarded'].includes(b.status) ? b.status : 'draft',
    customer: String(b.customer || '').slice(0, 200),
    ref: String(b.ref || '').slice(0, 200),
    date: String(b.date || '').slice(0, 20),
    total: Number(b.total) || 0,
    rows: Array.isArray(b.rows) ? b.rows.slice(0, 20) : [],
    createdAt: Number(b.createdAt) || Date.now(),
    updatedAt: Number(b.updatedAt) || Date.now(),
  };
  return o.id ? o : null;
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const store = backend();
  try {
    if (req.method === 'GET') {
      if (req.query && req.query.check) {
        const { data, etag } = await store.read();
        await store.write(data, etag);
        return res.status(200).json({ ok: true, bills: (data.bills || []).length });
      }
      const { data } = await store.read();
      return res.status(200).json({ bills: data.bills || [] });
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const incoming = clean(body.bill || {});
      if (!incoming) return res.status(400).json({ error: 'bill.id required' });
      for (let attempt = 0; attempt < 5; attempt++) {
        const { data, etag } = await store.read();
        const bills = data.bills || [];
        const i = bills.findIndex((b) => b.id === incoming.id);
        let result = incoming;
        if (i >= 0 && bills[i].updatedAt > incoming.updatedAt) result = bills[i]; // newer copy already stored
        else if (i >= 0) bills[i] = incoming; else bills.push(incoming);
        try {
          if (result === incoming) await store.write({ bills }, etag);
          return res.status(200).json({ bill: result });
        } catch (e) {
          if (e && /precondition|etag|ifMatch/i.test(String(e.name) + String(e.message))) continue; // someone else wrote; retry
          throw e;
        }
      }
      return res.status(409).json({ error: 'busy, try again' });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: String(e && e.message || e) });
  }
};
