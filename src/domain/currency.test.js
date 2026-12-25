import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import initSqlJs from 'sql.js';
import { createSqlJsAdapter } from '../data/sqlAdapter.js';
import { createRepository } from '../data/repository.js';
import {
  ISO_CURRENCIES,
  buildFxCacheUpdate,
  convertMinorAmount,
  formatCurrencyAmount,
  getCurrencyMeta,
  minorToMajorInput,
  parseMajorToMinor,
  reconcileEstimatedEntries,
  resolveRateForEntry,
} from './currency.js';

test('includes complete ISO 4217 currency catalog with accurate minor units', () => {
  assert.ok(ISO_CURRENCIES.length >= 140);
  assert.equal(getCurrencyMeta('INR').minorUnits, 2);
  assert.equal(getCurrencyMeta('USD').minorUnits, 2);
  assert.equal(getCurrencyMeta('JPY').minorUnits, 0);
  assert.equal(getCurrencyMeta('KRW').minorUnits, 0);
  assert.equal(getCurrencyMeta('KWD').minorUnits, 3);
  assert.equal(getCurrencyMeta('BHD').minorUnits, 3);
});

test('formats currency amounts by locale (Indian lakh grouping vs US grouping)', () => {
  assert.equal(formatCurrencyAmount(125631000, 'INR'), '₹12,56,310');
  assert.equal(formatCurrencyAmount(125631000, 'USD'), '$1,256,310');
  assert.equal(formatCurrencyAmount(1256310, 'JPY'), '¥1,256,310');
  assert.equal(formatCurrencyAmount(1250, 'KWD'), 'KWD 1.25');
  assert.equal(formatCurrencyAmount(-45050, 'INR'), '−₹450.5');
});

test('parses major units to integer minor units and converts across differing scales', () => {
  assert.equal(parseMajorToMinor('125.50', 'USD'), 12550);
  assert.equal(parseMajorToMinor('1,500', 'JPY'), 1500);
  assert.equal(parseMajorToMinor('1.234', 'KWD'), 1234);
  assert.equal(minorToMajorInput(1234, 'KWD'), '1.234');
  assert.equal(minorToMajorInput(1500, 'JPY'), '1500');

  // 10 USD @ 84.50 INR/USD = 845.00 INR (84500 paise)
  assert.equal(convertMinorAmount(1000, 'USD', 'INR', '84.5'), 84500);
  // 1000 JPY (0 decimals) @ 0.55 INR/JPY = 550.00 INR (55000 paise)
  assert.equal(convertMinorAmount(1000, 'JPY', 'INR', '0.55'), 55000);
  // 1.000 KWD (3 decimals) @ 275.00 INR/KWD = 275.00 INR (27500 paise)
  assert.equal(convertMinorAmount(1000, 'KWD', 'INR', '275'), 27500);
});

test('locks purchase-day rates and falls back to estimated rate offline', () => {
  const cache = buildFxCacheUpdate(null, {
    base: 'INR',
    date: '2026-12-20',
    rates: { USD: 0.0118343, EUR: 0.0109 },
  });

  // Exact date found -> not estimated
  const exact = resolveRateForEntry({
    fromCurrency: 'USD',
    toCurrency: 'INR',
    date: '2026-12-20',
    fxCache: cache,
  });
  assert.equal(exact.estimated, false);
  assert.equal(exact.source, 'cached');
  assert.ok(Number(exact.rate) > 84 && Number(exact.rate) < 85);

  // Different date not in cache -> falls back to latest cached and marks estimated
  const fallback = resolveRateForEntry({
    fromCurrency: 'USD',
    toCurrency: 'INR',
    date: '2026-12-24',
    fxCache: cache,
  });
  assert.equal(fallback.estimated, true);
  assert.equal(fallback.source, 'estimated');
  assert.equal(fallback.rateDate, '2026-12-20');

  // Same currency -> identity, never estimated
  const same = resolveRateForEntry({
    fromCurrency: 'INR',
    toCurrency: 'INR',
    date: '2026-12-24',
    fxCache: null,
  });
  assert.equal(same.rate, '1');
  assert.equal(same.estimated, false);
});

test('reconcileEstimatedEntries corrects offline estimated entries without altering locked history', () => {
  const cache = buildFxCacheUpdate(null, {
    base: 'INR',
    date: '2026-12-24',
    rates: { USD: 0.0117647 }, // ~85 INR per USD
  });

  const entries = [
    {
      id: 'locked-1',
      currency: 'USD',
      amount: 1000,
      date: '2026-12-01',
      fxRate: '83.5',
      mainAmount: 83500,
      fxEstimated: false,
    },
    {
      id: 'est-1',
      currency: 'USD',
      amount: 1000,
      date: '2026-12-24',
      fxRate: '1',
      mainAmount: 1000,
      fxEstimated: true,
    },
  ];

  const { entries: next, updatedCount } = reconcileEstimatedEntries(entries, 'INR', cache);
  assert.equal(updatedCount, 1);

  // Locked historical entry must remain untouched!
  assert.equal(next[0].fxRate, '83.5');
  assert.equal(next[0].mainAmount, 83500);

  // Estimated entry gets updated with exact date rate and cleared flag!
  assert.equal(next[1].fxEstimated, false);
  assert.ok(next[1].mainAmount >= 84900 && next[1].mainAmount <= 85100);
});

test('SQLite persists main_currency change, fxEstimated flags, and fx_rates_cache', async () => {
  const SQL = await initSqlJs();
  const db = createSqlJsAdapter(new SQL.Database());
  const repo = createRepository(db, randomUUID);
  const book = await repo.load();
  const p = book.profiles.personal;

  const entryId = randomUUID();
  const cache = buildFxCacheUpdate(null, {
    base: 'USD',
    date: '2026-12-24',
    rates: { INR: 84.5, EUR: 0.92 },
  });
  await repo.setMeta('fx_rates_cache', JSON.stringify(cache));

  await repo.save({
    ...book,
    profiles: {
      ...book.profiles,
      personal: {
        ...p,
        currency: 'USD',
        entries: [
          {
            id: entryId,
            amount: 100000,
            currency: 'INR',
            fxRate: '0.011834',
            fxEstimated: true,
            mainAmount: 1183,
            type: 'expense',
            category: 'Food',
            account: 'Cash',
            note: 'Lunch',
            date: '2026-12-24',
            time: 720,
            timestamp: Date.UTC(2026, 11, 24, 6, 30, 0),
            createdAt: Date.UTC(2026, 11, 24, 6, 30, 0),
            source: 'typed',
          },
        ],
      },
    },
  });

  const reloaded = await repo.readBook();
  assert.equal(reloaded.profiles.personal.currency, 'USD');
  assert.equal(reloaded.profiles.personal.entries[0].fxEstimated, true);
  assert.equal(reloaded.profiles.personal.entries[0].fxRate, '0.011834');
  const savedCache = JSON.parse(await repo.getMeta('fx_rates_cache'));
  assert.equal(savedCache.base, 'USD');
  assert.equal(savedCache.latest.INR, 84.5);
});
