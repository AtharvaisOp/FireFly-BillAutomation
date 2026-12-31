const test = require('node:test');
const assert = require('node:assert');
const S = require('../public/sales.js');
const b = (id, date, total, o = {}) => ({ id, no: id, date, total, status: 'sent', customer: 'Asha', updatedAt: 1, createdAt: 1, rows: [], ...o });

test('financial year and month ranges', () => {
  assert.deepEqual(S.range('fy', '2026-03-31'), ['2025-04-01', '2026-03-31']);
  assert.deepEqual(S.range('fy', '2026-04-01'), ['2026-04-01', '2027-03-31']);
  assert.deepEqual(S.range('last', '2027-01-05'), ['2026-12-01', '2026-12-31']);
  assert.deepEqual(S.range('month', '2028-02-05'), ['2028-02-01', '2028-02-29']);
});
test('counts only sent and approved bills, groups customers, totals agree everywhere', () => {
  const list = [b('1', '2026-04-02', 100), b('2', '2026-12-05', 250.5, { customer: ' asha ', status: 'approved', paidOn: '2026-12-06' }),
    b('3', '2026-12-05', 50, { customer: 'Ravi' }), b('4', '2026-12-05', 999, { status: 'draft' }), b('5', '2026-12-05', 999, { status: 'discarded' }), b('6', '2026-03-31', 999)];
  const d = S.compute(list, 'fy', null, '2026-12-31');
  assert.equal(d.total, 400.5);
  assert.equal(d.unpaidTotal, 150);
  assert.equal(d.waitingTotal, 150);
  assert.equal(d.customers.length, 2);
  assert.equal(d.buckets.length, 9);
  assert.equal(d.buckets.reduce((t, x) => t + x.total, 0), d.total);
  assert.equal(S.compute(list, 'fy', 'ravi', '2026-12-31').total, 50);
  for (const p of ['all', 'month', 'last', 'lastfy']) { const x = S.compute(list, p, null, '2026-12-31'); assert.equal(x.buckets.reduce((t, k) => t + k.total, 0), x.total); }
});
test('CSV escapes and cannot carry formulas', () => {
  const out = S.csv([b('1', '2026-04-02', 100, { customer: '=HYPERLINK("x")', ref: 'a,b' })]);
  assert.match(out, /"'=HYPERLINK\(""x""\)","a,b"/);
});
