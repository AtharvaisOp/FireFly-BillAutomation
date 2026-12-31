// GET    /api/login             -> { ok } : is this device signed in?
// POST   /api/login {password}  -> sets the session cookie
// DELETE /api/login             -> signs this device out
const auth = require('../lib/auth');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', auth.clearCookie());
    return res.status(200).json({ ok: true });
  }
  if (!auth.configured()) return res.status(503).json({ error: 'password_not_set' });
  if (req.method === 'GET') return res.status(200).json({ ok: auth.loggedIn(req) });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'method not allowed' });
  }
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch (e) { body = null; }
  if (!auth.passwordOk(body && body.password)) {
    await new Promise((ok) => setTimeout(ok, 1000)); // slows guessing down
    return res.status(401).json({ error: 'wrong_password' });
  }
  res.setHeader('Set-Cookie', auth.sessionCookie());
  return res.status(200).json({ ok: true });
};
