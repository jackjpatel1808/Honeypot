import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReceiptResult } from './receipt.js';

test('normalizes valid receipt extraction into integer minor units with receipt source', () => {
  const result = normalizeReceiptResult(
    {
      merchant: 'Saffron Kitchen',
      totalMinor: 124550,
      currency: 'usd',
      date: '2026-12-22',
      category: 'food',
      taxMinor: 9550,
      tipMinor: 15000,
      items: [
        { name: 'Pasta', amountMinor: 50000 },
        { name: 'Pizza', amountMinor: 50000 },
        { name: '   ', amountMinor: 100 },
      ],
    },
    { today: '2026-12-24', defaultCurrency: 'INR' },
  );

  assert.equal(result.draft.source, 'receipt');
  assert.equal(result.draft.type, 'expense');
  assert.equal(result.draft.amountMinor, 124550);
  assert.equal(result.draft.currency, 'USD');
  assert.equal(result.draft.date, '2026-12-22');
  assert.equal(result.draft.category, 'Food');
  assert.equal(result.draft.merchant, 'Saffron Kitchen');
  assert.equal(result.taxMinor, 9550);
  assert.equal(result.tipMinor, 15000);
  assert.equal(result.items.length, 2);
  assert.ok(result.confidence >= 0.85);
});

test('falls back safely when date, category, currency, or totalMinor are invalid or missing', () => {
  const result = normalizeReceiptResult(
    {
      merchant: 'Local Bakery',
      total: '350.25',
      currency: 'ZZZ',
      date: 'not-a-date',
      category: 'UnknownCat',
    },
    { today: '2026-12-24', defaultCurrency: 'INR' },
  );

  assert.equal(result.draft.amountMinor, 35025);
  assert.equal(result.draft.currency, 'INR');
  assert.equal(result.draft.date, '2026-12-24');
  assert.equal(result.draft.category, 'Other');
  assert.equal(result.taxMinor, 0);
  assert.equal(result.tipMinor, 0);
  assert.deepEqual(result.items, []);
});

test('supports JPY zero-decimal totals and income receipts', () => {
  const result = normalizeReceiptResult(
    {
      merchant: 'Refund Desk',
      total: '1500',
      currency: 'JPY',
      category: 'Income',
      type: 'income',
    },
    { today: '2026-12-24', defaultCurrency: 'INR' },
  );

  assert.equal(result.draft.type, 'income');
  assert.equal(result.draft.category, 'Income');
  assert.equal(result.draft.currency, 'JPY');
  assert.equal(result.draft.amountMinor, 1500);
});
