// GET  /api/bills                                -> { bills: [...] }
// POST /api/bills { bills: [...], allowDuplicate: [id, ...] }
//      saves all of them in one write; the newest updatedAt wins per bill
//      -> { results: [ { id, bill } | { id, error: 'number_taken', by: { customer, status } } ] }
const zlib = require('zlib');
const { requireLogin } = require('../lib/auth');
const { createStore } = require('../lib/store');

const text = (v, max) => String(v == null ? '' : v).slice(0, max);
const row = (r) => {
  const o = {};
  for (const k of ['desc', 'rate', 'km', 'time', 'toll', 'da', 'nda', 'days', 'amount']) o[k] = text(r && r[k], k === 'desc' ? 300 : 40);
  o.heading = !!(r && r.heading);
  o.underline = !!(r && r.underline);
  return o;
};
const clean = (b) => {
  if (!b || typeof b !== 'object') return null;
  const o = {
    id: text(b.id, 80).replace(/[^\w-]/g, ''),
    no: text(b.no, 40).trim(),
    status: ['draft', 'sent', 'approved', 'discarded'].includes(b.status) ? b.status : 'draft',
    customer: text(b.customer, 200),
    ref: text(b.ref, 200),
    date: /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : '',
    paidOn: /^\d{4}-\d{2}-\d{2}$/.test(b.paidOn) ? b.paidOn : '',
    total: Number(b.total) || 0,
    rows: Array.isArray(b.rows) ? b.rows.slice(0, 100).map(row) : [],
    createdAt: Number(b.createdAt) || Date.now(),
    updatedAt: Number(b.updatedAt) || Date.now(),
  };
  return o.id ? o : null;
};

function save(bills, incoming, allowed) {
  let changed = false;
  const results = incoming.map((b) => {
    const i = bills.findIndex((x) => x.id === b.id);
    const old = i >= 0 ? bills[i] : null;
    if (old && old.updatedAt >= b.updatedAt) return { id: b.id, bill: old }; // same or newer already stored
    const alreadyHeld = old && old.status !== 'discarded' && old.no === b.no;
    if (b.no && b.status !== 'discarded' && !alreadyHeld && !allowed.has(b.id)) {
      const by = bills.find((x) => x.id !== b.id && x.status !== 'discarded' && x.no === b.no);
      if (by) return { id: b.id, error: 'number_taken', by: { customer: by.customer, status: by.status } };
    }
    if (old) bills[i] = b; else bills.push(b);
    changed = true;
    return { id: b.id, bill: b };
  });
  return { changed, result: results };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireLogin(req, res)) return undefined;
  try {
    const store = createStore();
    if (req.method === 'GET') {
      const json = JSON.stringify({ bills: await store.all() });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      if (!/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) return res.status(200).send(json);
      res.setHeader('Content-Encoding', 'gzip'); // keeps years of bills under Vercel's 4.5 MB response limit
      return res.status(200).send(zlib.gzipSync(json));
    }
    if (req.method === 'POST') {
      let body;
      try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}; } catch (e) { return res.status(400).json({ error: 'bad json' }); }
      const list = Array.isArray(body.bills) ? body.bills.map(clean) : [];
      if (!list.length || list.includes(null)) return res.status(400).json({ error: 'bills with an id are required' });
      const allowed = new Set(Array.isArray(body.allowDuplicate) ? body.allowDuplicate : []);
      return res.status(200).json({ results: await store.update((bills) => save(bills, list, allowed)) });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    console.error(e);
    return res.status((e && e.status) || 500).json({ error: String((e && e.message) || e) });
  }
};
module.exports.save = save;
module.exports.clean = clean;
