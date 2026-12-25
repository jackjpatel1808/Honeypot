import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBudgetStatusText,
  computeBudgetForecast,
  evaluateBudgetAlerts,
  getBudgetPeriod,
  isBigRecurringEntry,
} from './budgets.js';

test('computes weekly, monthly, and custom start-day budget periods', () => {
  const wk = getBudgetPeriod('2026-12-24', { period: 'weekly' });
  assert.equal(wk.start, '2026-12-21');
  assert.equal(wk.end, '2026-12-27');
  assert.equal(wk.totalDays, 7);
  assert.equal(wk.elapsedDays, 4);

  const mo = getBudgetPeriod('2026-12-24', { period: 'monthly' });
  assert.equal(mo.start, '2026-12-01');
  assert.equal(mo.end, '2026-12-31');
  assert.equal(mo.totalDays, 31);
  assert.equal(mo.elapsedDays, 24);
  assert.equal(mo.futureDays, 7);

  // Custom start day 25 when today is Dec 24 => cycle is Nov 25..Dec 24
  const cBefore = getBudgetPeriod('2026-12-24', { period: 'custom', startDay: 25 });
  assert.equal(cBefore.start, '2026-11-25');
  assert.equal(cBefore.end, '2026-12-24');

  // Custom start day 25 when today is Dec 25 => cycle is Dec 25..Jan 24
  const cOn = getBudgetPeriod('2026-12-25', { period: 'custom', startDay: 25 });
  assert.equal(cOn.start, '2026-12-25');
  assert.equal(cOn.end, '2027-01-24');
});

test('excludes big recurring items like rent from daily pace and adds known upcoming charges', () => {
  assert.equal(isBigRecurringEntry({ category: 'Bills', note: 'Apartment rent', amount: 2000000 }, 5000000), true);
  assert.equal(isBigRecurringEntry({ category: 'Food', note: 'Coffee', amount: 30000 }, 5000000), false);

  const entries = [
    // Day 1 big rent (₹20,000) should NOT inflate variable pace
    { id: '1', date: '2026-12-01', category: 'Bills', note: 'Rent', amount: 2000000 },
    // Variable spend across 2 elapsed days (₹1,000 total => ₹500/day pace)
    { id: '2', date: '2026-12-01', category: 'Food', note: 'Lunch', amount: 50000 },
    { id: '3', date: '2026-12-02', category: 'Food', note: 'Dinner', amount: 50000 },
  ];
  const bills = [
    { id: 'b1', name: 'Internet', date: '2026-12-10', amount: 100000, income: false },
    { id: 'b2', name: 'Salary', date: '2026-12-25', amount: 5000000, income: true },
  ];

  const f = computeBudgetForecast({
    entries,
    bills,
    categoryNames: ['Food', 'Bills'],
    categoryLimits: [2000000, 2500000], // total 45,000
    today: '2026-12-02',
    config: { period: 'monthly', carryOver: false },
    currency: 'INR',
  });

  assert.equal(f.spentMinor, 2100000);
  assert.equal(f.variableSpentMinor, 100000);
  assert.equal(f.dailyPaceMinor, 50000); // ₹500/day, NOT ₹10,500/day
  assert.equal(f.upcomingTotalMinor, 100000);
  // Remaining after Dec 2 = 24,000. Future 29 days * 500 + 1,000 bill = 15,500 => end = 8,500
  assert.equal(f.projectedEndMinor, 850000);
  assert.equal(f.onTrack, true);
  assert.equal(f.series.length, 31);
});

test('supports carry-over of unspent and overspent amounts from previous period', () => {
  const unspent = computeBudgetForecast({
    entries: [{ id: '1', date: '2026-11-10', category: 'Food', amount: 600000 }],
    bills: [],
    categoryNames: ['Food'],
    categoryLimits: [1000000],
    today: '2026-12-10',
    config: { period: 'monthly', carryOver: true },
    currency: 'INR',
  });
  assert.equal(unspent.carryOverMinor, 400000);
  assert.equal(unspent.limitMinor, 1400000);

  const overspent = computeBudgetForecast({
    entries: [{ id: '1', date: '2026-11-10', category: 'Food', amount: 1200000 }],
    bills: [],
    categoryNames: ['Food'],
    categoryLimits: [1000000],
    today: '2026-12-10',
    config: { period: 'monthly', carryOver: true },
    currency: 'INR',
  });
  assert.equal(overspent.carryOverMinor, -200000);
  assert.equal(overspent.limitMinor, 800000);
});

test('builds plain-language status sentences and sorts categories by risk', () => {
  assert.equal(
    buildBudgetStatusText({
      leftMinor: 500000,
      aDayMinor: 20600,
      projectedEndMinor: 100000,
      runOutDate: null,
      end: '2026-12-31',
      currency: 'INR',
    }),
    '₹206/day left.',
  );
  assert.match(
    buildBudgetStatusText({
      leftMinor: 500000,
      aDayMinor: 20000,
      projectedEndMinor: -2667900,
      runOutDate: '2026-12-28',
      end: '2026-12-31',
      currency: 'INR',
    }),
    /Still solvent, but on this pace the period ends ₹26,679 short\./,
  );
  assert.match(
    buildBudgetStatusText({
      leftMinor: -50000,
      aDayMinor: 0,
      projectedEndMinor: -100000,
      runOutDate: '2026-09-10',
      end: '2026-09-30',
      currency: 'INR',
    }),
    /Ran out 10 Sept?, 20 days early\./,
  );

  const f = computeBudgetForecast({
    entries: [
      { id: '1', date: '2026-12-05', category: 'Food', amount: 120000 }, // over 1000 limit
      { id: '2', date: '2026-12-05', category: 'Travel', amount: 20000 }, // safe
      { id: '3', date: '2026-12-05', category: 'Bills', amount: 85000 }, // 85%
    ],
    bills: [],
    categoryNames: ['Travel', 'Bills', 'Food'],
    categoryLimits: [100000, 100000, 100000],
    today: '2026-12-24',
    config: { period: 'monthly' },
    currency: 'INR',
  });
  assert.equal(f.categoriesByRisk[0].name, 'Food');
  assert.equal(f.categoriesByRisk[1].name, 'Bills');
  assert.equal(f.categoriesByRisk[2].name, 'Travel');
});

test('emits deduplicated alerts at 80%, 100%, and when forecast goes negative', () => {
  const f80 = computeBudgetForecast({
    entries: [{ id: '1', date: '2026-12-05', category: 'Food', amount: 850000 }],
    bills: [],
    categoryNames: ['Food'],
    categoryLimits: [1000000],
    today: '2026-12-10',
    config: { period: 'monthly' },
    currency: 'INR',
  });
  const alerts80 = evaluateBudgetAlerts(f80, {}, 'INR');
  assert.equal(alerts80.some((a) => a.key.endsWith(':80')), true);
  assert.equal(alerts80.some((a) => a.key.endsWith(':negative')), true);

  const seen = Object.fromEntries(alerts80.map((a) => [a.key, 1]));
  assert.equal(evaluateBudgetAlerts(f80, seen, 'INR').length, 0);

  const f100 = computeBudgetForecast({
    entries: [{ id: '1', date: '2026-12-05', category: 'Food', amount: 1100000 }],
    bills: [],
    categoryNames: ['Food'],
    categoryLimits: [1000000],
    today: '2026-12-10',
    config: { period: 'monthly' },
    currency: 'INR',
  });
  const alerts100 = evaluateBudgetAlerts(f100, {}, 'INR');
  assert.equal(alerts100.some((a) => a.key.endsWith(':100')), true);
});
