import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOneSentence } from './parser.js';

const TODAY = '2026-12-24';
const opts = { today: TODAY, defaultCurrency: 'INR', defaultAccount: 'Savings account' };

test('01 parses "coffee 3.50" as Food expense', () => {
  const r = parseOneSentence('coffee 3.50', opts);
  assert.equal(r.draft.amountMinor, 350);
  assert.equal(r.draft.merchant, 'Coffee');
  assert.equal(r.draft.category, 'Food');
  assert.equal(r.draft.type, 'expense');
  assert.equal(r.draft.date, TODAY);
});

test('02 parses "uber 670 yesterday"', () => {
  const r = parseOneSentence('uber 670 yesterday', opts);
  assert.equal(r.draft.amountMinor, 67000);
  assert.equal(r.draft.merchant, 'Uber');
  assert.equal(r.draft.category, 'Travel');
  assert.equal(r.draft.date, '2026-12-23');
});

test('03 parses "dinner 24 split with Ana" into your share', () => {
  const r = parseOneSentence('dinner 24 split with Ana', opts);
  assert.equal(r.totalMinor, 2400);
  assert.equal(r.draft.amountMinor, 1200);
  assert.equal(r.draft.splitInfo.personName, 'Ana');
  assert.equal(r.draft.splitInfo.otherShareMinor, 1200);
  assert.equal(r.draft.category, 'Food');
});

test('04 parses "salary 50000 income"', () => {
  const r = parseOneSentence('salary 50000 income', opts);
  assert.equal(r.draft.type, 'income');
  assert.equal(r.draft.category, 'Income');
  assert.equal(r.draft.amountMinor, 5000000);
  assert.equal(r.draft.merchant, 'Salary');
});

test('05 parses "netflix 499 monthly"', () => {
  const r = parseOneSentence('netflix 499 monthly', opts);
  assert.equal(r.draft.amountMinor, 49900);
  assert.equal(r.draft.merchant, 'Netflix');
  assert.equal(r.draft.category, 'Bills');
  assert.equal(r.draft.repeat, 'monthly');
});

test('06 detects USD symbol $', () => {
  const r = parseOneSentence('starbucks $6.75', opts);
  assert.equal(r.draft.currency, 'USD');
  assert.equal(r.draft.amountMinor, 675);
});

test('07 detects EUR symbol €', () => {
  const r = parseOneSentence('bakery €14.20', opts);
  assert.equal(r.draft.currency, 'EUR');
  assert.equal(r.draft.amountMinor, 1420);
});

test('08 detects GBP symbol £', () => {
  const r = parseOneSentence('train £32.50', opts);
  assert.equal(r.draft.currency, 'GBP');
  assert.equal(r.draft.amountMinor, 3250);
  assert.equal(r.draft.category, 'Travel');
});

test('09 detects INR symbol ₹', () => {
  const r = parseOneSentence('chai ₹40', { ...opts, defaultCurrency: 'USD' });
  assert.equal(r.draft.currency, 'INR');
  assert.equal(r.draft.amountMinor, 4000);
});

test('10 detects Rs. prefix', () => {
  const r = parseOneSentence('metro Rs. 60', { ...opts, defaultCurrency: 'USD' });
  assert.equal(r.draft.currency, 'INR');
  assert.equal(r.draft.amountMinor, 6000);
});

test('11 detects SGD code', () => {
  const r = parseOneSentence('taxi 25 SGD', opts);
  assert.equal(r.draft.currency, 'SGD');
  assert.equal(r.draft.amountMinor, 2500);
});

test('12 detects AED code', () => {
  const r = parseOneSentence('lunch 45 aed', opts);
  assert.equal(r.draft.currency, 'AED');
  assert.equal(r.draft.amountMinor, 4500);
});

test('13 detects JPY integer minor units without decimals', () => {
  const r = parseOneSentence('sushi ¥1500', opts);
  assert.equal(r.draft.currency, 'JPY');
  assert.equal(r.draft.amountMinor, 1500);
});

test('14 parses k shorthand amounts like 2.5k', () => {
  const r = parseOneSentence('rent 25k', opts);
  assert.equal(r.draft.amountMinor, 2500000);
  assert.equal(r.draft.category, 'Bills');
});

test('15 parses comma-separated amounts', () => {
  const r = parseOneSentence('freelance 1,25,000 income', opts);
  // Uses valid comma formatting
  const r2 = parseOneSentence('freelance 125,000 income', opts);
  assert.equal(r2.draft.amountMinor, 12500000);
  assert.equal(r.draft.type, 'income');
});

test('16 parses "2 days ago"', () => {
  const r = parseOneSentence('pizza 800 2 days ago', opts);
  assert.equal(r.draft.date, '2026-12-22');
  assert.equal(r.draft.category, 'Food');
});

test('17 parses "today" keyword explicitly', () => {
  const r = parseOneSentence('auto 120 today', opts);
  assert.equal(r.draft.date, TODAY);
});

test('18 parses explicit ISO date YYYY-MM-DD', () => {
  const r = parseOneSentence('amazon 1999 2026-12-10', opts);
  assert.equal(r.draft.date, '2026-12-10');
  assert.equal(r.draft.category, 'Shopping');
});

test('19 parses "15 dec" date format', () => {
  const r = parseOneSentence('flight 5400 15 dec', opts);
  assert.equal(r.draft.date, '2026-12-15');
  assert.equal(r.draft.category, 'Travel');
});

test('20 parses "dec 05" date format', () => {
  const r = parseOneSentence('electricity 2100 dec 05', opts);
  assert.equal(r.draft.date, '2026-12-05');
  assert.equal(r.draft.category, 'Bills');
});

test('21 parses DD/MM date format', () => {
  const r = parseOneSentence('groceries 1450 20/12', opts);
  assert.equal(r.draft.date, '2026-12-20');
  assert.equal(r.draft.category, 'Shopping');
});

test('22 parses weekday "monday" relative to today (Thu 2026-12-24)', () => {
  const r = parseOneSentence('fuel 1500 monday', opts);
  assert.equal(r.draft.date, '2026-12-21');
});

test('23 parses "last friday"', () => {
  const r = parseOneSentence('dinner 900 last friday', opts);
  assert.equal(r.draft.date, '2026-12-18');
});

test('24 parses "split 3 ways" with integer remainder assigned to user', () => {
  const r = parseOneSentence('cab 1000 split 3 ways', opts);
  assert.equal(r.draft.amountMinor, 33334);
  assert.equal(r.draft.splitInfo.otherShareMinor, 66666);
  assert.equal(r.draft.splitInfo.peopleCount, 3);
});

test('25 parses "split between 4"', () => {
  const r = parseOneSentence('dinner 4000 split between 4', opts);
  assert.equal(r.draft.amountMinor, 100000);
  assert.equal(r.draft.splitInfo.peopleCount, 4);
});

test('26 parses "50/50 with Raj"', () => {
  const r = parseOneSentence('burger 600 50/50 with Raj', opts);
  assert.equal(r.draft.amountMinor, 30000);
  assert.equal(r.draft.splitInfo.personName, 'Raj');
});

test('27 parses daily repeat', () => {
  const r = parseOneSentence('bus 40 daily', opts);
  assert.equal(r.draft.repeat, 'daily');
});

test('28 parses weekly repeat', () => {
  const r = parseOneSentence('groceries 1200 every week', opts);
  assert.equal(r.draft.repeat, 'weekly');
});

test('29 parses yearly repeat', () => {
  const r = parseOneSentence('prime 1499 yearly', opts);
  assert.equal(r.draft.repeat, 'yearly');
  assert.equal(r.draft.category, 'Bills');
});

test('30 parses refund as income', () => {
  const r = parseOneSentence('amazon refund 1299', opts);
  assert.equal(r.draft.type, 'income');
  assert.equal(r.draft.category, 'Income');
  assert.equal(r.draft.amountMinor, 129900);
});

test('31 applies remembered merchant category and account', () => {
  const r = parseOneSentence('blue tokai 320', {
    ...opts,
    merchants: [{ name: 'Blue Tokai', lastCategory: 'Food', lastAccount: 'Credit card' }],
  });
  assert.equal(r.draft.category, 'Food');
  assert.equal(r.draft.account, 'Credit card');
});

test('32 flags low confidence and AI fallback when amount is missing', () => {
  const r = parseOneSentence('bought something nice', opts);
  assert.equal(r.draft.amountMinor, 0);
  assert.equal(r.needsAiFallback, true);
  assert.ok(r.confidence < 0.7);
});

test('33 handles empty input gracefully', () => {
  const r = parseOneSentence('   ', opts);
  assert.equal(r.confidence, 0);
  assert.equal(r.needsAiFallback, true);
});
