import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INSIGHT_COPY_TEMPLATES,
  computeInsights,
  formatInsightTemplate,
  getInsightPeriodBounds,
} from './insights.js';

test('getInsightPeriodBounds aligns week view to Sunday–Saturday and supports offsets', () => {
  // 2026-12-24 is a Thursday -> Sun 2026-12-20 .. Sat 2026-12-26
  const week0 = getInsightPeriodBounds('2026-12-24', 'week', 0);
  assert.equal(week0.start, '2026-12-20');
  assert.equal(week0.end, '2026-12-26');
  assert.equal(week0.prevStart, '2026-12-13');
  assert.equal(week0.prevEnd, '2026-12-19');
  assert.equal(week0.days, 7);

  const weekPrev = getInsightPeriodBounds('2026-12-24', 'week', -1);
  assert.equal(weekPrev.start, '2026-12-13');
  assert.equal(weekPrev.end, '2026-12-19');

  const month0 = getInsightPeriodBounds('2026-12-24', 'month', 0);
  assert.equal(month0.start, '2026-12-01');
  assert.equal(month0.end, '2026-12-31');
  assert.equal(month0.prevStart, '2026-11-01');
  assert.equal(month0.prevEnd, '2026-11-30');
  assert.equal(month0.days, 31);

  // Month offset from Jan 31 should land safely on Feb 2026 (28 days)
  const feb = getInsightPeriodBounds('2026-01-31', 'month', 1);
  assert.equal(feb.start, '2026-02-01');
  assert.equal(feb.end, '2026-02-28');
  assert.equal(feb.days, 28);
});

test('computeInsights computes 8-week average headline in integer minor units and ignores transfers/income/adjustments', () => {
  const entries = [
    // Current week (Sun 2026-12-20 .. Sat 2026-12-26): ₹600 spend
    { id: '1', date: '2026-12-22', category: 'Food', merchant: 'Cafe A', amount: 40000, currency: 'INR' },
    { id: '2', date: '2026-12-24', category: 'Travel', merchant: 'Metro', amount: 20000, currency: 'INR' },
    // Non-spend rows that MUST be ignored
    { id: '3', date: '2026-12-23', category: 'Income', merchant: 'Salary', amount: 500000, currency: 'INR', type: 'income' },
    { id: '4', date: '2026-12-23', category: 'Other', merchant: 'Transfer', amount: 100000, currency: 'INR', transferId: 't-1' },
    { id: '5', date: '2026-12-23', category: 'Other', merchant: 'Adjustment', amount: 50000, currency: 'INR', isAdjustment: true },
    // 8 prior weeks (total ₹8,000 -> ₹1,000/week average)
    { id: 'p1', date: '2026-12-15', category: 'Food', merchant: 'Cafe A', amount: 100000, currency: 'INR' },
    { id: 'p2', date: '2026-12-08', category: 'Food', merchant: 'Cafe A', amount: 100000, currency: 'INR' },
    { id: 'p3', date: '2026-12-01', category: 'Food', merchant: 'Cafe A', amount: 100000, currency: 'INR' },
    { id: 'p4', date: '2026-11-24', category: 'Food', merchant: 'Cafe A', amount: 100000, currency: 'INR' },
    { id: 'p5', date: '2026-11-17', category: 'Food', merchant: 'Cafe A', amount: 100000, currency: 'INR' },
    { id: 'p6', date: '2026-11-10', category: 'Food', merchant: 'Cafe A', amount: 100000, currency: 'INR' },
    { id: 'p7', date: '2026-11-03', category: 'Food', merchant: 'Cafe A', amount: 100000, currency: 'INR' },
    { id: 'p8', date: '2026-10-27', category: 'Food', merchant: 'Cafe A', amount: 100000, currency: 'INR' },
  ];

  const res = computeInsights({
    entries,
    today: '2026-12-24',
    view: 'week',
    currency: 'INR',
  });

  assert.equal(res.spentMinor, 60000);
  assert.equal(res.inMinor, 500000);
  assert.equal(res.netMinor, 440000);
  assert.equal(res.eightWeekTotalMinor, 800000);
  assert.equal(res.avgWeeklyMinor, 100000);
  assert.equal(res.activeWeeksCount, 8);
  assert.equal(res.vsBaselinePct, -40);
  assert.equal(res.headline, 'You spent ₹600 — 40% below your 8-week average of ₹1,000.');
  assert.equal(res.bars.length, 7);
  assert.equal(res.bars[0].date, '2026-12-20');
  assert.equal(res.bars[6].date, '2026-12-26');
});

test('ranks top categories, top merchants, and biggest changes accurately', () => {
  const entries = [
    // Current week
    { id: 'c1', date: '2026-12-21', category: 'Food', merchant: 'Swiggy', amount: 150000, currency: 'INR' },
    { id: 'c2', date: '2026-12-22', category: 'Food', merchant: 'swiggy', amount: 50000, currency: 'INR' },
    { id: 'c3', date: '2026-12-23', category: 'Shopping', merchant: 'Amazon', amount: 100000, currency: 'INR' },
    // Previous week (Sun 13 – Sat 19)
    { id: 'p1', date: '2026-12-14', category: 'Food', merchant: 'Swiggy', amount: 50000, currency: 'INR' },
    { id: 'p2', date: '2026-12-16', category: 'Travel', merchant: 'Uber', amount: 200000, currency: 'INR' },
  ];

  const res = computeInsights({
    entries,
    today: '2026-12-24',
    view: 'week',
    currency: 'INR',
  });

  assert.equal(res.topCategories[0].name, 'Food');
  assert.equal(res.topCategories[0].amountMinor, 200000);
  assert.equal(res.topCategories[0].sharePct, 67);
  assert.equal(res.topCategories[0].count, 2);

  assert.equal(res.topMerchants[0].name, 'Swiggy');
  assert.equal(res.topMerchants[0].amountMinor, 200000);
  assert.equal(res.topMerchants[0].count, 2);

  // Travel dropped by ₹2,000, Uber dropped by ₹2,000, Food rose by ₹1,500, Swiggy rose by ₹1,500
  assert.equal(res.biggestChanges[0].kind, 'category');
  assert.equal(res.biggestChanges[0].name, 'Travel');
  assert.equal(res.biggestChanges[0].deltaMinor, -200000);
  assert.equal(res.biggestChanges[0].direction, 'down');
});

test('supports month view buckets, FX conversion, subscriptions summary, and translatable templates', () => {
  const entries = [
    { id: 'm1', date: '2026-12-03', category: 'Food', merchant: 'Dinner', amount: 1000, currency: 'USD', mainAmount: 85000 },
    { id: 'm2', date: '2026-12-18', category: 'Bills', merchant: 'Power', amount: 150000, currency: 'INR' },
  ];
  const recurringRules = [
    {
      id: 'sub-1',
      name: 'Music',
      amount: 19900,
      currency: 'INR',
      frequency: 'monthly',
      startDate: '2026-12-01',
      dayOfMonth: 28,
      active: true,
      type: 'expense',
    },
  ];
  const customTemplates = {
    ...INSIGHT_COPY_TEMPLATES,
    subsHeadline: '{count} abon. coûtent {monthly}/mois ({yearly}/an).',
    subsNext: ' Prochain : {name} le {date}.',
  };

  const res = computeInsights({
    entries,
    recurringRules,
    today: '2026-12-24',
    view: 'month',
    currency: 'INR',
    templates: customTemplates,
  });

  assert.equal(res.spentMinor, 235000);
  assert.equal(res.bars.length, 5); // 1–7, 8–14, 15–21, 22–28, 29–31
  assert.equal(res.subscriptions.count, 1);
  assert.equal(res.subscriptions.monthlyMinor, 19900);
  assert.equal(res.subscriptions.yearlyMinor, 238800);
  assert.match(res.subscriptions.headline, /^1 abon\. coûtent ₹199\/mois/);
  assert.equal(formatInsightTemplate('Hello {name}', { name: 'Ana' }), 'Hello Ana');
});
