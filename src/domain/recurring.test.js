import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import initSqlJs from 'sql.js';
import { createSqlJsAdapter } from '../data/sqlAdapter.js';
import { createRepository } from '../data/repository.js';
import {
  computeSubscriptionsSummary,
  findMatchingSubscription,
  getCatchUpEntries,
  getOccurrencesInRange,
  getTomorrowReminders,
  getUpcomingCharges,
  settleSubscriptionWithEntry,
  stepOccurrenceDate,
} from './recurring.js';

test('stepOccurrenceDate handles daily, weekly, every N weeks, monthly clamping, last day, and yearly leap year', () => {
  assert.equal(stepOccurrenceDate({ frequency: 'daily', intervalCount: 1, date: '2026-01-10' }, '2026-01-10'), '2026-01-11');
  assert.equal(stepOccurrenceDate({ frequency: 'weekly', intervalCount: 1, date: '2026-01-10' }, '2026-01-10'), '2026-01-17');
  assert.equal(stepOccurrenceDate({ frequency: 'every_n_weeks', intervalCount: 2, date: '2026-01-10' }, '2026-01-10'), '2026-01-24');

  // Monthly 31st clamps to Feb 28 and Apr 30.
  const m31 = { frequency: 'monthly', dayOfMonth: 31, lastDayOfMonth: false, date: '2026-01-31' };
  assert.equal(stepOccurrenceDate(m31, '2026-01-31'), '2026-02-28');
  assert.equal(stepOccurrenceDate(m31, '2026-02-28'), '2026-03-31');
  assert.equal(stepOccurrenceDate(m31, '2026-03-31'), '2026-04-30');

  // Monthly last day of month.
  const lastDay = { frequency: 'monthly', lastDayOfMonth: true, date: '2024-01-15' };
  assert.equal(stepOccurrenceDate(lastDay, '2024-01-31'), '2024-02-29');
  assert.equal(stepOccurrenceDate(lastDay, '2024-02-29'), '2024-03-31');

  // Yearly Feb 29 clamps to Feb 28 on non-leap year.
  const leap = { frequency: 'yearly', date: '2024-02-29' };
  assert.equal(stepOccurrenceDate(leap, '2024-02-29'), '2025-02-28');
  assert.equal(stepOccurrenceDate(leap, '2027-02-28'), '2028-02-29');
});

test('getOccurrencesInRange respects optional endDate and paused status', () => {
  const rule = {
    id: 'r1',
    frequency: 'monthly',
    dayOfMonth: 15,
    date: '2026-01-15',
    endDate: '2026-03-20',
    active: true,
  };
  assert.deepEqual(getOccurrencesInRange(rule, '2026-01-01', '2026-06-01'), [
    '2026-01-15',
    '2026-02-15',
    '2026-03-15',
  ]);
  assert.deepEqual(getOccurrencesInRange({ ...rule, active: false }, '2026-01-01', '2026-06-01'), []);
});

test('getCatchUpEntries logs missed dates including paychecks and never duplicates', () => {
  const rules = [
    {
      id: 'sub-1',
      name: 'Netflix',
      type: 'expense',
      amount: 49900,
      currency: 'INR',
      frequency: 'monthly',
      dayOfMonth: 5,
      date: '2026-10-05',
      active: true,
      category: 'Entertainment',
      account: 'Credit card',
    },
    {
      id: 'pay-1',
      name: 'Salary',
      type: 'income',
      income: true,
      amount: 5000000,
      currency: 'INR',
      frequency: 'monthly',
      lastDayOfMonth: true,
      date: '2026-10-31',
      active: true,
      account: 'Savings account',
    },
  ];
  let n = 0;
  const makeId = () => `id-${++n}`;

  const firstRun = getCatchUpEntries(rules, [], '2026-12-10', makeId);
  assert.equal(firstRun.length, 5); // Netflix Oct/Nov/Dec 5 + Salary Oct 31 / Nov 30
  const salaryEntries = firstRun.filter((e) => e.recurringRuleId === 'pay-1');
  assert.equal(salaryEntries.length, 2);
  assert.ok(salaryEntries.every((e) => e.type === 'income' && e.category === 'Income'));

  // Re-running with existing entries produces zero duplicates.
  const secondRun = getCatchUpEntries(rules, firstRun, '2026-12-10', makeId);
  assert.equal(secondRun.length, 0);
});

test('getUpcomingCharges groups charges by month and excludes already-logged occurrences', () => {
  const rules = [
    {
      id: 'r-net',
      name: 'Netflix',
      type: 'expense',
      amount: 49900,
      currency: 'INR',
      frequency: 'monthly',
      dayOfMonth: 15,
      date: '2026-12-15',
      active: true,
    },
    {
      id: 'r-bill',
      name: 'Electricity',
      type: 'expense',
      amount: 180000,
      currency: 'INR',
      frequency: 'once',
      date: '2027-01-05',
      active: true,
    },
  ];
  const logged = [{ id: 'e1', recurringRuleId: 'r-net', date: '2026-12-15' }];
  const { items, groups } = getUpcomingCharges(rules, '2026-12-10', 3, logged);

  assert.ok(!items.some((i) => i.key === 'r-net:2026-12-15'));
  assert.equal(groups.length, 2);
  assert.equal(groups[0].monthKey, '2027-01');
  assert.equal(groups[0].items.length, 2); // Electricity Jan 5 + Netflix Jan 15
  assert.equal(groups[1].monthKey, '2027-02');
});

test('computeSubscriptionsSummary and getTomorrowReminders format plain-language copy', () => {
  const rules = [
    {
      id: 's1',
      name: 'Netflix',
      type: 'expense',
      amount: 49900,
      currency: 'INR',
      frequency: 'monthly',
      dayOfMonth: 25,
      date: '2026-12-25',
      active: true,
    },
    {
      id: 's2',
      name: 'Domain',
      type: 'expense',
      amount: 120000,
      currency: 'INR',
      frequency: 'yearly',
      date: '2027-03-01',
      active: true,
    },
    {
      id: 'p1',
      name: 'Salary',
      type: 'income',
      income: true,
      amount: 5000000,
      currency: 'INR',
      frequency: 'monthly',
      dayOfMonth: 25,
      date: '2026-12-25',
      active: true,
    },
  ];

  const summary = computeSubscriptionsSummary(rules, '2026-12-24', 'INR', []);
  assert.equal(summary.count, 2); // Salary income excluded from subscriptions
  assert.equal(summary.yearlyMinor, 49900 * 12 + 120000);
  assert.equal(summary.monthlyMinor, Math.round(summary.yearlyMinor / 12));
  assert.match(summary.headline, /^2 subscriptions cost you .* a month, .* a year\. Next charge: Netflix on /);

  const reminders = getTomorrowReminders(rules, '2026-12-24', 'INR');
  assert.equal(reminders.length, 2);
  assert.match(reminders.find((r) => r.ruleId === 's1').message, /Tomorrow Netflix charges ₹499/);
  assert.match(reminders.find((r) => r.ruleId === 'p1').message, /Tomorrow Salary arrives: ₹50,000/);
});

test('findMatchingSubscription and settleSubscriptionWithEntry detect match and update price', () => {
  const rules = [
    {
      id: 's1',
      name: 'Netflix',
      type: 'expense',
      amount: 49900,
      currency: 'INR',
      frequency: 'monthly',
      dayOfMonth: 10,
      date: '2026-11-10',
      active: true,
    },
  ];

  const realCharge = {
    merchant: 'Netflix India',
    note: '',
    amount: 64900,
    date: '2026-12-12', // 2 days after due date (within ±5 day window)
    type: 'expense',
    category: 'Entertainment',
  };
  const match = findMatchingSubscription(realCharge, rules);
  assert.equal(match?.id, 's1');

  const tooFar = { ...realCharge, date: '2026-12-20' };
  assert.equal(findMatchingSubscription(tooFar, rules), null);

  const settled = settleSubscriptionWithEntry(match, realCharge);
  assert.deepEqual(settled.entryPatch, { recurringRuleId: 's1' });
  assert.deepEqual(settled.rulePatch, { amount: 64900 });
  assert.equal(settled.priceChanged, true);
});

test('SQLite repository round-trips recurringRules and enforces unique (recurring_rule_id, date)', async () => {
  const SQL = await initSqlJs();
  const db = createSqlJsAdapter(new SQL.Database());
  const repo = createRepository(db, randomUUID);
  const book = await repo.load();
  const p = book.profiles.personal;

  const ruleId = randomUUID();
  const rule = {
    id: ruleId,
    name: 'Spotify',
    type: 'expense',
    income: false,
    currency: 'INR',
    amount: 11900,
    frequency: 'every_n_weeks',
    intervalCount: 4,
    date: '2026-12-01',
    endDate: null,
    account: 'Credit card',
    category: 'Entertainment',
    lastDayOfMonth: false,
    dayOfMonth: null,
    active: true,
  };
  const entry = {
    id: randomUUID(),
    amount: 11900,
    currency: 'INR',
    fxRate: '1',
    mainAmount: 11900,
    type: 'expense',
    category: 'Entertainment',
    account: 'Credit card',
    merchant: 'Spotify',
    note: 'Spotify',
    date: '2026-12-01',
    time: 540,
    timestamp: Date.UTC(2026, 11, 1, 3, 30, 0),
    createdAt: Date.UTC(2026, 11, 1, 3, 30, 0),
    recurringRuleId: ruleId,
    source: 'typed',
  };

  const nextBook = {
    ...book,
    profiles: {
      ...book.profiles,
      personal: { ...p, recurringRules: [rule], entries: [entry] },
    },
  };
  await repo.save(nextBook);

  const reloaded = await repo.readBook();
  assert.equal(reloaded.profiles.personal.recurringRules.length, 1);
  assert.equal(reloaded.profiles.personal.recurringRules[0].name, 'Spotify');
  assert.equal(reloaded.profiles.personal.recurringRules[0].intervalCount, 4);
  assert.equal(reloaded.profiles.personal.entries[0].recurringRuleId, ruleId);

  // Attempting to insert a duplicate occurrence on the same date must fail the UNIQUE index.
  await assert.rejects(
    repo.insertRow('entries', {
      ledger_id: reloaded.profiles.personal.id,
      type: 'expense',
      amount_minor: 11900,
      currency: 'INR',
      fx_rate_to_main: '1',
      amount_main_minor: 11900,
      main_currency: 'INR',
      date: '2026-12-01',
      time: Date.UTC(2026, 11, 1, 4, 0, 0),
      local_minute: 570,
      note: 'dup',
      recurring_rule_id: ruleId,
      source: 'typed',
    }),
  );
});
