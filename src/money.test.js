import test from 'node:test';
import assert from 'node:assert/strict';
import {
  paise,
  billTotal,
  stats,
  createProfile,
  demo,
  total,
  autoSave,
  validDate,
  shift,
  lastDay,
} from './money.js';

test('amounts, bill scanning and dates', () => {
  assert.equal(paise('10.05'), 1005);
  assert.equal(paise('0.1'), 10);
  for (const invalid of ['-2', '1.231', 'Infinity', '', '4e4']) assert.equal(paise(invalid), null);
  assert.equal(billTotal(['Subtotal 1110', 'Grand total ₹1,250.50']), 125050);
  assert.equal(lastDay('2028-02-01'), '2028-02-29');
  assert.equal(validDate('2026-02-29'), false);
  assert.equal(shift('2026-12-31', 1), '2027-01-01');
});
test('the Figma demo reconciles across screens', () => {
  const p = demo();
  const s = stats(p, '2026-12-24');
  assert.deepEqual(s.used, [1144000, 929500, 786500, 429000, 286000]);
  assert.deepEqual(
    [s.balance, s.safe, s.saved, s.due, s.spent, s.percent],
    [8425000, 1425000, 4200000, 204800, 3575000, 72],
  );
  assert.deepEqual([total(s.week), s.previous - total(s.week)], [1076800, 112000]);
  p.entries.push({ category: 'Food', amount: 12550, date: '2026-12-24' });
  const added = stats(p, s.today);
  assert.equal(added.balance, s.balance - 12550);
  assert.equal(added.safe, s.safe - 12550);
  assert.equal(added.used[0], s.used[0] + 12550);
  assert.equal(total(added.week), total(s.week) + 12550);
});
test('monthly rollovers, savings cap and repeat runs', () => {
  const p = createProfile('Test', 50000, 30000);
  p.entries = [
    { date: '2026-12-31', amount: 100, category: 'Travel' },
    { date: '2027-01-01', amount: 1000, category: 'Income' },
  ];
  p.goal = { moves: [], target: 15000, monthly: 10000, auto: true, next: '2027-01-02' };
  const a = autoSave(p, '2027-02-02');
  assert.equal(stats(a, '2027-02-02').balance, 35900);
  assert.equal(stats(a, '2027-02-02').spent, 0);
  assert.equal(total(a.goal.moves), 15000);
  assert.equal(autoSave(a, '2027-03-02'), a);
  assert.equal(autoSave({ ...p, opening: 0 }, '2027-03-02').goal.moves.length, 0);
});
