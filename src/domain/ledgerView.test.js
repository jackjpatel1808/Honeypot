import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHomeCards,
  computePeriodSummary,
  countActiveFilters,
  filterLogEntries,
  formatEntryTime,
  formatPctChange,
  getPeriodBounds,
  groupEntriesByDay,
  pctChange,
} from './ledgerView.js';

test('computes Monday-start week and calendar month bounds with previous period', () => {
  const wk = getPeriodBounds('2026-12-24', 'week'); // Thursday
  assert.equal(wk.start, '2026-12-21');
  assert.equal(wk.end, '2026-12-27');
  assert.equal(wk.prevStart, '2026-12-14');
  assert.equal(wk.prevEnd, '2026-12-20');

  const mo = getPeriodBounds('2026-12-24', 'month');
  assert.equal(mo.start, '2026-12-01');
  assert.equal(mo.end, '2026-12-31');
  assert.equal(mo.prevStart, '2026-11-01');
  assert.equal(mo.prevEnd, '2026-11-30');
});

test('computes Net, In, Out and % change vs previous period excluding adjustments and transfers', () => {
  const entries = [
    // Current week (Dec 21 - Dec 27)
    { id: '1', date: '2026-12-24', category: 'Income', amount: 100000, currency: 'INR' },
    { id: '2', date: '2026-12-24', category: 'Food', amount: 25000, feeMinor: 500, currency: 'INR' },
    { id: '3', date: '2026-12-23', category: 'Other', amount: 5000, note: 'Balance adjustment', isAdjustment: true, currency: 'INR' },
    { id: '4', date: '2026-12-23', category: 'Other', amount: 9000, transferId: 't1', currency: 'INR' },
    // Previous week (Dec 14 - Dec 20)
    { id: '5', date: '2026-12-15', category: 'Income', amount: 80000, currency: 'INR' },
    { id: '6', date: '2026-12-16', category: 'Food', amount: 50000, currency: 'INR' },
  ];

  const s = computePeriodSummary(entries, '2026-12-24', 'week', 'INR');
  assert.equal(s.inMinor, 100000);
  assert.equal(s.outMinor, 25500);
  assert.equal(s.netMinor, 74500);
  assert.equal(s.inChangePct, 25); // (100000 - 80000) / 80000
  assert.equal(s.outChangePct, -49); // (25500 - 50000) / 50000
  assert.equal(pctChange(500, 0), null);
  assert.equal(formatPctChange(null), 'New');
  assert.equal(formatPctChange(-12), '−12%');
  assert.equal(formatPctChange(15), '+15%');
});

test('computes Home cards: Accounts total & count, Upcoming in 7 days, Debts you owe', () => {
  const cards = computeHomeCards({
    accounts: [
      { id: 'a1', name: 'Bank', type: 'bank', currency: 'INR', opening: 50000, archived: 0 },
      { id: 'a2', name: 'Cash', type: 'cash', currency: 'INR', opening: 10000, archived: 0 },
      { id: 'a3', name: 'Old', type: 'bank', currency: 'INR', opening: 99999, archived: 1 },
    ],
    entries: [],
    transfers: [],
    bills: [
      { id: 'b1', name: 'Internet', date: '2026-12-26', amount: 99900, income: false },
      { id: 'b2', name: 'Rent', date: '2027-01-05', amount: 1500000, income: false }, // > 7 days
      { id: 'b3', name: 'Salary', date: '2026-12-28', amount: 5000000, income: true },
    ],
    debts: [
      { id: 'd1', direction: 'owe', amount: 25000, settledAt: null },
      { id: 'd2', direction: 'owe', amount: 10000, settledAt: 12345 }, // settled
      { id: 'd3', direction: 'owed', amount: 40000, settledAt: null }, // owed to user
    ],
    today: '2026-12-24',
    mainCurrency: 'INR',
  });

  assert.equal(cards.accounts.totalMinor, 60000);
  assert.equal(cards.accounts.count, 2);
  assert.equal(cards.upcoming.totalMinor, 99900);
  assert.equal(cards.upcoming.count, 1);
  assert.equal(cards.debts.totalMinor, 25000);
  assert.equal(cards.debts.count, 1);
});

test('filters entries by search query, account, category, tag, and amount range', () => {
  const entries = [
    { id: '1', date: '2026-12-24', time: 540, merchant: 'Tokai Coffee', category: 'Food', account: 'Cash', amount: 35000, tags: ['work'] },
    { id: '2', date: '2026-12-24', time: 720, merchant: 'Uber', category: 'Travel', account: 'Card', amount: 67000, tags: ['commute'] },
    { id: '3', date: '2026-12-23', time: 600, merchant: 'Salary', category: 'Income', account: 'Bank', amount: 5000000, tags: [] },
  ];

  assert.equal(filterLogEntries(entries, { query: 'tokai' }).length, 1);
  assert.equal(filterLogEntries(entries, { query: 'commute' }).length, 1);
  assert.equal(filterLogEntries(entries, { account: 'Card' }).length, 1);
  assert.equal(filterLogEntries(entries, { category: 'Food' }).length, 1);
  assert.equal(filterLogEntries(entries, { tag: 'work' }).length, 1);
  assert.equal(filterLogEntries(entries, { minMinor: 40000, maxMinor: 100000 }).length, 1);
  assert.equal(filterLogEntries(entries, { kind: 'Income' }).length, 1);
  assert.equal(filterLogEntries(entries, { fromDate: '2026-12-24', toDate: '2026-12-24' }).length, 2);
  assert.equal(countActiveFilters({ account: 'Cash', minMinor: 100, tag: '' }), 2);
});

test('groups log entries by day with daily net and formats local minutes', () => {
  const entries = [
    { id: '1', date: '2026-12-24', time: 785, timestamp: 2, category: 'Food', amount: 25000, currency: 'INR' },
    { id: '2', date: '2026-12-24', time: 600, timestamp: 1, category: 'Income', amount: 100000, currency: 'INR' },
    { id: '3', date: '2026-12-23', time: 1140, timestamp: 1, category: 'Travel', amount: 15000, currency: 'INR' },
  ];

  const groups = groupEntriesByDay(entries, 'INR');
  assert.equal(groups.length, 2);
  assert.equal(groups[0].date, '2026-12-24');
  assert.equal(groups[0].netMinor, 75000);
  assert.equal(groups[1].date, '2026-12-23');
  assert.equal(groups[1].netMinor, -15000);

  assert.equal(formatEntryTime(0), '12:00 AM');
  assert.equal(formatEntryTime(785), '1:05 PM');
  assert.equal(formatEntryTime(1140), '7:00 PM');
});
