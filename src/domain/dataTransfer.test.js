import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEntriesCsv,
  buildLedgerBackupJson,
  computeEntryFingerprint,
  escapeCsvCell,
  guessColumnMapping,
  mapCsvRowsToCandidates,
  normalizeDateString,
  normalizeStatementTransactions,
  parseCsv,
  parseSignedAmountToMinor,
  validateBackupJson,
} from './dataTransfer.js';

test('parseCsv handles quoted fields, escaped quotes, and CRLF', () => {
  const raw = 'Date,Description,Amount\r\n2026-12-20,"Cafe ""Luna"", Goa","-450.50"\r\n2026-12-21,Salary,"+50000"';
  const parsed = parseCsv(raw);
  assert.deepEqual(parsed.headers, ['Date', 'Description', 'Amount']);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0][1], 'Cafe "Luna", Goa');
  assert.equal(parsed.rows[0][2], '-450.50');
  assert.equal(parsed.rows[1][2], '+50000');
});

test('guessColumnMapping detects debit/credit and standard bank headers', () => {
  const map1 = guessColumnMapping(['Txn Date', 'Narration', 'Debit', 'Credit', 'Category']);
  assert.equal(map1.date, 0);
  assert.equal(map1.merchant, 1);
  assert.equal(map1.debit, 2);
  assert.equal(map1.credit, 3);
  assert.equal(map1.amount, -1);
  assert.equal(map1.category, 4);

  const map2 = guessColumnMapping(['Date', 'Merchant', 'Amount', 'Currency']);
  assert.equal(map2.date, 0);
  assert.equal(map2.merchant, 1);
  assert.equal(map2.amount, 2);
  assert.equal(map2.currency, 3);
});

test('normalizeDateString and parseSignedAmountToMinor handle common formats', () => {
  assert.equal(normalizeDateString('2026-12-24'), '2026-12-24');
  assert.equal(normalizeDateString('24/12/2026'), '2026-12-24');
  assert.equal(normalizeDateString('2026/01/05 14:30'), '2026-01-05');
  assert.equal(normalizeDateString('bad-date'), null);

  assert.equal(parseSignedAmountToMinor('-1,250.75', 'INR'), -125075);
  assert.equal(parseSignedAmountToMinor('(45.00)', 'USD'), -4500);
  assert.equal(parseSignedAmountToMinor('₹999 DR', 'INR'), -99900);
  assert.equal(parseSignedAmountToMinor('¥1200 CR', 'JPY'), 1200);
  assert.equal(parseSignedAmountToMinor('0', 'INR'), null);
});

test('mapCsvRowsToCandidates detects existing and in-file duplicates by hash', () => {
  const existing = [
    {
      id: 'e1',
      date: '2026-12-20',
      type: 'expense',
      category: 'Food',
      amount: 42000,
      currency: 'INR',
      merchant: 'Saffron',
      note: 'Saffron',
    },
  ];
  const rows = [
    ['2026-12-20', 'Saffron', '-420.00', 'Food'],
    ['2026-12-21', 'Metro Pass', '-150.00', 'Travel'],
    ['2026-12-21', 'Metro Pass', '-150.00', 'Travel'],
    ['bad-date', 'Broken', '-10', 'Other'],
  ];
  const mapping = { date: 0, merchant: 1, amount: 2, category: 3, debit: -1, credit: -1, note: -1, currency: -1, account: -1, type: -1 };
  const result = mapCsvRowsToCandidates({ rows, mapping, defaultCurrency: 'INR', existingEntries: existing });

  assert.equal(result.candidates.length, 3);
  assert.equal(result.invalidCount, 1);
  assert.equal(result.duplicateCount, 2);
  assert.equal(result.freshCount, 1);
  assert.equal(result.candidates[0].duplicateReason, 'Already in ledger');
  assert.equal(result.candidates[0].selected, false);
  assert.equal(result.candidates[1].duplicate, false);
  assert.equal(result.candidates[1].selected, true);
  assert.equal(result.candidates[2].duplicateReason, 'Duplicate row');
  assert.equal(result.candidates[2].selected, false);

  // Verify deterministic fingerprint ignores punctuation/case differences.
  assert.equal(
    computeEntryFingerprint({ date: '2026-12-20', type: 'expense', amount: 42000, currency: 'INR', merchant: 'Saffron!' }),
    computeEntryFingerprint({ date: '2026-12-20', type: 'expense', amount: 42000, currency: 'INR', merchant: 'saffron' }),
  );
});

test('normalizeStatementTransactions flags duplicates and maps currencies', () => {
  const existing = [
    { id: '1', date: '2026-12-10', type: 'income', category: 'Income', amount: 500000, currency: 'USD', merchant: 'Acme Corp' },
  ];
  const res = normalizeStatementTransactions(
    [
      { date: '2026-12-10', type: 'income', amountMinor: 500000, currency: 'USD', merchant: 'Acme Corp', category: 'Income' },
      { date: '2026-12-12', type: 'expense', amountMinor: 1200, currency: 'JPY', merchant: 'Ramen', category: 'Food' },
      { date: '2026-12-12', type: 'expense', amountMinor: 0, currency: 'JPY', merchant: 'Empty' },
    ],
    { defaultCurrency: 'INR', existingEntries: existing },
  );
  assert.equal(res.candidates.length, 2);
  assert.equal(res.duplicateCount, 1);
  assert.equal(res.freshCount, 1);
  assert.equal(res.candidates[1].draft.currency, 'JPY');
  assert.equal(res.candidates[1].draft.source, 'bank');
});

test('buildEntriesCsv neutralizes formula injection and handles JPY zero-decimals', () => {
  const csv = buildEntriesCsv(
    [
      {
        id: 'a1',
        date: '2026-12-24',
        time: 600,
        type: 'expense',
        amount: 1250,
        currency: 'JPY',
        mainAmount: 1250,
        fxRate: '1',
        category: 'Food',
        merchant: '=HYPERLINK("http://evil")',
        account: 'Cash',
        note: '+SUM(1,2)',
        tags: ['trip', 'tokyo'],
        source: 'typed',
      },
    ],
    'JPY',
  );
  assert.match(csv, /^date,time_minute,type,amount,/);
  assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"")"'));
  assert.ok(csv.includes("'+SUM(1,2)"));
  assert.ok(csv.includes(',1250,JPY,1250,JPY,'));
  assert.equal(escapeCsvCell('-cmd', { neutralizeFormula: true }), "'-cmd");
});

test('buildLedgerBackupJson and validateBackupJson round-trip safely and reject malformed input', () => {
  const profile = {
    name: 'Personal',
    currency: 'INR',
    opening: 100000,
    limits: [10000, 20000, 5000, 5000, 5000],
    entries: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        date: '2026-12-24',
        time: 720,
        amount: 25000,
        currency: 'INR',
        type: 'expense',
        category: 'Food',
        note: 'Lunch',
        source: 'typed',
      },
    ],
    accounts: [{ id: '22222222-2222-4222-8222-222222222222', name: 'Cash', type: 'cash', currency: 'INR', opening: 0 }],
    bills: [],
  };
  const json = buildLedgerBackupJson(profile, { exportedAt: '2026-12-25T00:00:00.000Z' });
  const checked = validateBackupJson(json);
  assert.equal(checked.ok, true);
  assert.equal(checked.summary.entries, 1);
  assert.equal(checked.summary.accounts, 1);
  assert.equal(checked.ledger.entries[0].amount, 25000);

  assert.equal(validateBackupJson('{bad json').ok, false);
  assert.equal(validateBackupJson(JSON.stringify({ ledger: { entries: [{ date: 'invalid', amount: 100 }] } })).ok, false);
  assert.equal(validateBackupJson(JSON.stringify({ ledger: { entries: [{ date: '2026-12-24', amount: 12.5 }] } })).ok, false);
});
