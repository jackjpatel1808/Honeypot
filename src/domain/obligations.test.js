import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import initSqlJs from 'sql.js';
import { createSqlJsAdapter } from '../data/sqlAdapter.js';
import { createRepository } from '../data/repository.js';
import {
  buildSplitDebtForEntry,
  computeGoalProjection,
  computeInstallmentSummary,
  computePeopleBalances,
  generateInstallmentSchedule,
  getUpcomingInstallments,
  settleDebtRecord,
} from './obligations.js';

test('computePeopleBalances tracks I owe, owes me, net, and settled debts', () => {
  const people = [
    { id: 'p1', name: 'Ana', note: '' },
    { id: 'p2', name: 'Raj', note: '' },
  ];
  const debts = [
    { id: 'd1', personId: 'p1', amount: 120000, direction: 'owed', settledAt: null },
    { id: 'd2', personId: 'p1', amount: 20000, direction: 'owe', settledAt: null },
    { id: 'd3', personId: 'p1', amount: 50000, direction: 'owed', settledAt: 1700000000000 },
    { id: 'd4', personId: 'p2', amount: 45000, direction: 'owe', settledAt: null },
  ];

  const summary = computePeopleBalances(people, debts);
  assert.equal(summary.totalOwesMeMinor, 120000);
  assert.equal(summary.totalIOweMinor, 65000);
  assert.equal(summary.netMinor, 55000);

  const ana = summary.people.find((p) => p.id === 'p1');
  assert.equal(ana.owesMeMinor, 120000);
  assert.equal(ana.iOweMinor, 20000);
  assert.equal(ana.netMinor, 100000);
  assert.equal(ana.openCount, 2);
  assert.equal(ana.settledCount, 1);

  const settled = settleDebtRecord(debts[0], 1700000001000);
  assert.equal(settled.settledAt, 1700000001000);
});

test('buildSplitDebtForEntry auto-creates debt for split person and reuses existing person', () => {
  let n = 0;
  const makeId = () => `id-${++n}`;
  const entry = {
    id: 'e1',
    currency: 'INR',
    date: '2026-12-20',
    merchant: 'Dinner',
    splitInfo: {
      personName: 'Ana',
      peopleCount: 2,
      totalMinor: 240000,
      yourShareMinor: 120000,
      otherShareMinor: 120000,
    },
  };

  const created = buildSplitDebtForEntry(entry, [], [], makeId);
  assert.equal(created.person.name, 'Ana');
  assert.equal(created.debt.amount, 120000);
  assert.equal(created.debt.direction, 'owed');
  assert.equal(created.debt.entryId, 'e1');

  // Re-running for the same entryId returns null (no duplicate debt).
  assert.equal(buildSplitDebtForEntry(entry, [created.person], [created.debt], makeId), null);

  // Another split entry with "ana" (case-insensitive) reuses existing person.
  const entry2 = { ...entry, id: 'e2', splitInfo: { ...entry.splitInfo, personName: 'ana' } };
  const reused = buildSplitDebtForEntry(entry2, [created.person], [created.debt], makeId);
  assert.equal(reused.person, null);
  assert.equal(reused.debt.personId, created.person.id);
});

test('generateInstallmentSchedule splits total strictly with integer remainder and clamps short months', () => {
  let n = 0;
  const makeId = () => `pay-${++n}`;
  const schedule = generateInstallmentSchedule({
    planId: 'plan-1',
    totalMinor: 100000,
    paymentCount: 3,
    startDate: '2026-01-31',
    currency: 'INR',
    makeId,
  });

  assert.equal(schedule.length, 3);
  assert.equal(schedule[0].amount, 33334);
  assert.equal(schedule[1].amount, 33333);
  assert.equal(schedule[2].amount, 33333);
  assert.equal(schedule.reduce((s, p) => s + p.amount, 0), 100000);
  assert.deepEqual(
    schedule.map((p) => p.date),
    ['2026-01-31', '2026-02-28', '2026-03-31'],
  );

  // Mark first payment paid and check summary & upcoming list.
  const paidSchedule = schedule.map((p, i) => (i === 0 ? { ...p, paidAt: 1700000000000 } : p));
  const plan = { id: 'plan-1', name: 'Phone EMI', totalMinor: 100000, paymentCount: 3, currency: 'INR' };
  const summary = computeInstallmentSummary(plan, paidSchedule);
  assert.equal(summary.paidCount, 1);
  assert.equal(summary.remainingMinor, 66666);
  assert.equal(summary.nextPayment.date, '2026-02-28');

  const upcoming = getUpcomingInstallments([plan], paidSchedule, '2026-02-01', 3);
  assert.equal(upcoming.length, 2);
  assert.equal(upcoming[0].remainingMinor, 66666);
  assert.match(upcoming[0].name, /Phone EMI \(2\/3\)/);
});

test('computeGoalProjection computes needed per week/month and on-track/behind/reached statuses', () => {
  const behind = computeGoalProjection(
    {
      name: 'Trip',
      target: 1200000, // ₹12,000
      monthly: 200000, // ₹2,000/mo
      deadline: '2027-02-24', // ~62 days away from 2026-12-24 (~3 months ceil)
      moves: [{ amount: 200000, date: '2026-12-01' }], // ₹2,000 saved, ₹10,000 left
    },
    '2026-12-24',
  );
  assert.equal(behind.leftMinor, 1000000);
  assert.equal(behind.status, 'Behind');
  assert.equal(behind.onTrack, false);
  assert.ok(behind.neededPerWeekMinor > 0);
  assert.ok(behind.neededPerMonthMinor > 200000);

  const onTrack = computeGoalProjection(
    {
      name: 'Trip',
      target: 1200000,
      monthly: 500000,
      deadline: '2027-06-24',
      moves: [{ amount: 200000, date: '2026-12-01' }],
    },
    '2026-12-24',
  );
  assert.equal(onTrack.status, 'On track');
  assert.equal(onTrack.onTrack, true);

  const reached = computeGoalProjection(
    { name: 'Trip', target: 500000, monthly: 100000, deadline: '2027-01-01', moves: [{ amount: 500000 }] },
    '2026-12-24',
  );
  assert.equal(reached.status, 'Reached');
  assert.equal(reached.leftMinor, 0);
});

test('SQLite repository persists people, debts, installment plans/payments, and goal deadline/account', async () => {
  const SQL = await initSqlJs();
  const db = createSqlJsAdapter(new SQL.Database());
  const repo = createRepository(db, randomUUID);
  const book = await repo.load();
  const p = book.profiles.personal;

  const personId = randomUUID();
  const debtId = randomUUID();
  const planId = randomUUID();
  const pay1Id = randomUUID();
  const pay2Id = randomUUID();
  const savingsAcc = p.accounts.find((a) => a.type === 'savings');

  await repo.save({
    ...book,
    profiles: {
      ...book.profiles,
      personal: {
        ...p,
        people: [{ id: personId, name: 'Ana', note: 'Friend' }],
        debts: [
          {
            id: debtId,
            personId,
            personName: 'Ana',
            entryId: null,
            currency: 'INR',
            amount: 120000,
            direction: 'owed',
            dueDate: '2026-12-24',
            settledAt: null,
            note: 'Dinner',
          },
        ],
        installmentPlans: [
          {
            id: planId,
            entryId: null,
            name: 'Laptop EMI',
            totalMinor: 200000,
            currency: 'INR',
            paymentCount: 2,
            startDate: '2026-12-24',
          },
        ],
        installmentPayments: [
          { id: pay1Id, planId, entryId: null, date: '2026-12-24', amount: 100000, currency: 'INR', paidAt: null },
          { id: pay2Id, planId, entryId: null, date: '2027-01-24', amount: 100000, currency: 'INR', paidAt: null },
        ],
        goal: {
          name: 'Emergency fund',
          target: 5000000,
          monthly: 500000,
          currency: 'INR',
          start: '2026-12-01',
          deadline: '2027-10-01',
          accountId: savingsAcc.id,
          account: savingsAcc.name,
          auto: false,
          locked: false,
          next: null,
          moves: [{ amount: 500000, currency: 'INR', date: '2026-12-01' }],
        },
      },
    },
  });

  const reloaded = await repo.readBook();
  const rp = reloaded.profiles.personal;
  assert.equal(rp.people.length, 1);
  assert.equal(rp.people[0].name, 'Ana');
  assert.equal(rp.debts.length, 1);
  assert.equal(rp.debts[0].amount, 120000);
  assert.equal(rp.installmentPlans.length, 1);
  assert.equal(rp.installmentPlans[0].name, 'Laptop EMI');
  assert.equal(rp.installmentPayments.length, 2);
  // Internal EMI anchor row must NOT leak into entries list.
  assert.equal(rp.entries.length, 0);
  assert.equal(rp.goal.deadline, '2027-10-01');
  assert.equal(rp.goal.account, savingsAcc.name);
});
