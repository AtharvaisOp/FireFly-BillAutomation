// One shared password (APP_PASSWORD). A correct login sets a signed, HttpOnly cookie.
// The signing key is derived from the password, so changing it signs every device out.
const crypto = require('crypto');
const COOKIE = 'ff_session';
const DAYS = 30;

let cached = { pw: null, key: null };
function key() {
  const pw = process.env.APP_PASSWORD;
  if (!pw) return null;
  if (cached.pw !== pw) cached = { pw, key: crypto.scryptSync(pw, 'firefly-bills-session', 32) };
  return cached.key;
}
const sign = (text, k) => crypto.createHmac('sha256', k).update(text).digest('base64url');
const same = (a, b) => {
  const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};

const configured = () => !!process.env.APP_PASSWORD;
const passwordOk = (given) => configured() && typeof given === 'string' && same(given, process.env.APP_PASSWORD);

function cookie(value, maxAge) {
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}
function sessionCookie(now = Date.now()) {
  const exp = String(now + DAYS * 864e5);
  return cookie(`${exp}.${sign(exp, key())}`, DAYS * 86400);
}
const clearCookie = () => cookie('', 0);

function loggedIn(req, now = Date.now()) {
  const k = key();
  if (!k) return false;
  const m = String((req.headers && req.headers.cookie) || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([\\w-]+)`));
  return !!m && same(m[2], sign(m[1], k)) && Number(m[1]) > now;
}

// Answers the request itself (and returns false) when the caller is not signed in.
function requireLogin(req, res) {
  if (!configured()) { res.status(503).json({ error: 'password_not_set' }); return false; }
  if (!loggedIn(req)) { res.status(401).json({ error: 'login_required' }); return false; }
  return true;
}
module.exports = { configured, passwordOk, sessionCookie, clearCookie, loggedIn, requireLogin };
