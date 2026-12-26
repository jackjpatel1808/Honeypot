import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSplitShare,
  createEntryDraft,
  draftToEntry,
  entryToDraft,
  formatAmount,
  getRecentMerchants,
  upsertMerchantMemory,
  validateEntryDraft,
} from './entryDraft.js';

test('creates and validates entry drafts across all supported sources', () => {
  for (const source of ['typed', 'voice', 'receipt', 'notification', 'bank', 'import']) {
    const draft = createEntryDraft({
      source,
      amountMinor: 45000,
      currency: 'INR',
      date: '2026-12-24',
      merchant: 'Blue Tokai',
      category: 'Food',
      account: 'Cash',
    });
    assert.equal(draft.source, source);
    assert.equal(validateEntryDraft(draft, '2026-12-24').ok, true);
  }

  assert.equal(
    validateEntryDraft(createEntryDraft({ amountMinor: 0, date: '2026-12-24' }), '2026-12-24').ok,
    false,
  );
  assert.equal(
    validateEntryDraft(createEntryDraft({ amountMinor: 100, date: '2026-12-25' }), '2026-12-24').ok,
    false,
  );
  assert.equal(
    validateEntryDraft(createEntryDraft({ amountMinor: 12.5, date: '2026-12-24' }), '2026-12-24').ok,
    false,
  );
});

test('computes integer minor-unit split shares without rounding drift', () => {
  const odd = computeSplitShare(1000, 3);
  assert.equal(odd.yourShareMinor + odd.otherShareMinor, 1000);
  assert.equal(odd.yourShareMinor, 334);
  assert.equal(odd.otherShareMinor, 666);

  const even = computeSplitShare(2400, 2);
  assert.equal(even.yourShareMinor, 1200);
  assert.equal(even.otherShareMinor, 1200);

  assert.throws(() => computeSplitShare(10.5, 2));
});

test('converts drafts to entries and back while preserving currency, fee, tags, split, and note', () => {
  const draft = createEntryDraft({
    amountMinor: 2400,
    currency: 'USD',
    fxRateToMain: '84',
    date: '2026-12-20',
    localMinute: 1205,
    merchant: 'Olive Garden',
    category: 'Food',
    account: 'Credit card',
    tags: ['dinner', 'friends', 'dinner'],
    splitInfo: { mode: 'even', peopleCount: 2, personName: 'Ana', totalMinor: 4800, yourShareMinor: 2400, otherShareMinor: 2400 },
    feeMinor: 150,
    repeat: 'none',
    source: 'voice',
  });
  const entry = draftToEntry(draft, { id: '11111111-1111-4111-8111-111111111111', mainCurrency: 'INR', nowMs: 1700000000000 });
  assert.equal(entry.amount, 2400);
  assert.equal(entry.currency, 'USD');
  assert.equal(entry.mainAmount, 201600);
  assert.equal(entry.feeMinor, 150);
  assert.equal(entry.note, 'Olive Garden');
  assert.deepEqual(entry.tags, ['dinner', 'friends']);
  assert.equal(entry.source, 'voice');

  const roundTrip = entryToDraft(entry);
  assert.equal(roundTrip.amountMinor, 2400);
  assert.equal(roundTrip.merchant, 'Olive Garden');
  assert.equal(roundTrip.feeMinor, 150);
  assert.deepEqual(roundTrip.tags, ['dinner', 'friends']);
});

test('tracks merchant recents and auto-fills last category and account', () => {
  let memory = [];
  memory = upsertMerchantMemory(memory, {
    merchant: 'Uber',
    category: 'Travel',
    account: 'Credit card',
    timestamp: 1000,
  });
  memory = upsertMerchantMemory(memory, {
    merchant: 'Swiggy',
    category: 'Food',
    account: 'Savings account',
    timestamp: 2000,
  });

  const recents = getRecentMerchants([], memory);
  assert.equal(recents[0].name, 'Swiggy');
  assert.equal(recents[1].name, 'Uber');
  assert.equal(recents[1].lastCategory, 'Travel');
  assert.equal(recents[1].lastAccount, 'Credit card');
});

test('formats currencies using minor units and locale grouping', () => {
  assert.equal(formatAmount(125631000, 'INR'), '₹12,56,310');
  assert.equal(formatAmount(125631000, 'USD'), '$1,256,310');
  assert.equal(formatAmount(-42050, 'INR'), '−₹420.5');
});
