const test = require('node:test');
const assert = require('node:assert');
const { createStore, unpack } = require('../lib/store');
const { save, clean } = require('../api/bills');

// In-memory stand-in for Vercel Blob with the same conditional-write rules.
function memory(files = {}) {
  let v = 0;
  const m = new Map(Object.entries(files).map(([k, x]) => [k, { buf: Buffer.from(x), etag: 'e' + ++v }]));
  return {
    m,
    async read(n) { await new Promise((r) => setTimeout(r, Math.random() * 5)); return m.get(n) || null; },
    async write(n, buf, etag) {
      await new Promise((r) => setTimeout(r, Math.random() * 5));
      const cur = m.get(n);
      if (etag !== undefined && (cur ? cur.etag : null) !== etag) throw new Error('precondition');
      m.set(n, { buf, etag: 'e' + ++v });
    },
  };
}
const bill = (id, no, o = {}) => clean({ id, no, status: 'sent', customer: 'C' + id, total: 100, createdAt: 1, updatedAt: 1, ...o });
const put = (s, bills, allow = []) => s.update((all) => save(all, bills, new Set(allow)));

test('migrates the old file and leaves it untouched', async () => {
  const old = JSON.stringify({ bills: [bill('a', '1')] });
  const b = memory({ 'register.json': old });
  const s = createStore(b, '');
  assert.equal((await s.all()).length, 1);
  await put(s, [bill('b', '2')]);
  assert.equal((await s.all()).length, 2);
  assert.equal(b.m.get('register.json').buf.toString(), old);
});

test('devices racing for one number: exactly one gets it, none is lost', async () => {
  const s = createStore(memory(), '');
  const out = await Promise.all(['a', 'b', 'c', 'd'].map((id) => put(s, [bill(id, '7')])));
  assert.equal(out.flat().filter((r) => r.bill).length, 1);
  assert.equal(out.flat().filter((r) => r.error === 'number_taken').length, 3);
  await Promise.all(['e', 'f', 'g'].map((id, i) => put(s, [bill(id, String(20 + i))])));
  assert.equal((await s.all()).length, 4);
});

test('a number can be reused on purpose, or after a discard; status changes on duplicates still work', async () => {
  const s = createStore(memory(), '');
  await put(s, [bill('a', '1')]);
  assert.ok((await put(s, [bill('b', '1')], ['b']))[0].bill);
  assert.ok((await put(s, [bill('b', '1', { status: 'approved', updatedAt: 2 })]))[0].bill);
  await put(s, [bill('c', '2', { status: 'discarded' })]);
  assert.ok((await put(s, [bill('d', '2')]))[0].bill);
  assert.equal((await put(s, [bill('c', '2', { updatedAt: 2 })]))[0].error, 'number_taken');
});

test('older copies never overwrite newer ones', async () => {
  const s = createStore(memory(), '');
  await put(s, [bill('a', '1', { updatedAt: 5, total: 500 })]);
  const [r] = await put(s, [bill('a', '1', { updatedAt: 3, total: 1 })]);
  assert.equal(r.bill.total, 500);
});

test('backs up once a day, before the first change', async () => {
  const b = memory();
  const s = createStore(b, '');
  await put(s, [bill('a', '1')]);
  const cur = unpack(b.m.get('register.json.gz').buf);
  b.m.get('register.json.gz').buf = Buffer.from(JSON.stringify({ ...cur, backedUp: '2020-01-01' }));
  await put(s, [bill('b', '2')]);
  await put(s, [bill('c', '3')]);
  const copies = [...b.m.keys()].filter((k) => k.startsWith('backups/'));
  assert.equal(copies.length, 2);
  copies.forEach((k) => assert.deepEqual(unpack(b.m.get(k).buf).bills.map((x) => x.id), ['a']));
});

test('preview starts from live bills but never writes to them', async () => {
  const b = memory({ 'register.json': JSON.stringify({ bills: [bill('a', '1')] }) });
  const s = createStore(b, 'preview/');
  await put(s, [bill('b', '2')]);
  assert.equal((await s.all()).length, 2);
  assert.ok([...b.m.keys()].every((k) => k === 'register.json' || k.startsWith('preview/')));
});

test('real storage failures are reported, not swallowed', async () => {
  const b = memory();
  b.write = async () => { throw new Error('store suspended'); };
  await assert.rejects(put(createStore(b, ''), [bill('a', '1')]), /suspended/);
});

test('sessions: valid, tampered, expired, password changed, not configured', () => {
  const auth = require('../lib/auth');
  const req = (c) => ({ headers: { cookie: c.split(';')[0] } });
  delete process.env.APP_PASSWORD;
  assert.equal(auth.passwordOk(undefined), false);
  assert.equal(auth.loggedIn(req('ff_session=9999999999999.x')), false);
  process.env.APP_PASSWORD = 'one';
  assert.ok(auth.passwordOk('one') && !auth.passwordOk('two') && !auth.passwordOk(''));
  const c = auth.sessionCookie();
  assert.ok(auth.loggedIn(req(c)));
  assert.ok(!auth.loggedIn(req(c.replace(/=\d/, '=9'))));
  assert.ok(!auth.loggedIn(req(c), Date.now() + 31 * 864e5));
  process.env.APP_PASSWORD = 'changed';
  assert.ok(!auth.loggedIn(req(c)));
});
