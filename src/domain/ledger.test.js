import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import initSqlJs from 'sql.js';
import { createSqlJsAdapter } from '../data/sqlAdapter.js';
import { createRepository } from '../data/repository.js';
import {
  ACCOUNT_TYPES,
  buildAdjustmentEntry,
  computeAccountBalance,
  computeBalancesSummary,
  createTransferRecord,
  deriveFxRatesFromTransfers,
  groupCategoriesByParent,
  mergeCategoryInState,
  reorderItems,
} from './ledger.js';

test('supports all 6 account types', () => {
  const types = ACCOUNT_TYPES.map((t) => t.value);
  assert.deepEqual(types, ['cash', 'bank', 'card', 'upi', 'savings', 'credit']);
});

test('computes account balance from opening + income - expenses +- transfers +- adjustments', () => {
  const bank = { id: 'acc-1', name: 'HDFC', type: 'bank', currency: 'INR', opening: 100000 };
  const savings = { id: 'acc-2', name: 'Savings', type: 'savings', currency: 'INR', opening: 50000 };

  const entries = [
    { id: 'e1', accountId: 'acc-1', account: 'HDFC', category: 'Income', amount: 50000 },
    { id: 'e2', accountId: 'acc-1', account: 'HDFC', category: 'Food', amount: 12000, feeMinor: 500 },
    {
      id: 'e3',
      accountId: 'acc-1',
      account: 'HDFC',
      category: 'Other',
      amount: 2500,
      note: 'Balance adjustment',
      isAdjustment: true,
    },
  ];
  const transfers = [
    createTransferRecord({
      id: 'tr-1',
      fromAccount: bank,
      toAccount: savings,
      fromMinor: 20000,
      feeMinor: 100,
      date: '2026-12-20',
    }),
  ];

  const bankBal = computeAccountBalance(bank, entries, transfers);
  assert.equal(bankBal.opening, 100000);
  assert.equal(bankBal.income, 50000);
  assert.equal(bankBal.expenses, 12500);
  assert.equal(bankBal.transfersOut, 20100);
  assert.equal(bankBal.adjustments, -2500);
  assert.equal(bankBal.balance, 100000 + 50000 - 12500 - 20100 - 2500);

  const savingsBal = computeAccountBalance(savings, entries, transfers);
  assert.equal(savingsBal.transfersIn, 20000);
  assert.equal(savingsBal.balance, 70000);
});

test('Set balance builds adjustment entries without changing opening balance', () => {
  const acc = { id: 'acc-1', name: 'Cash', type: 'cash', currency: 'INR', opening: 1000 };
  const up = buildAdjustmentEntry({
    id: 'adj-1',
    account: acc,
    targetBalanceMinor: 1500,
    currentBalanceMinor: 1000,
    date: '2026-12-24',
  });
  assert.equal(up.category, 'Income');
  assert.equal(up.amount, 500);
  assert.equal(up.note, 'Balance adjustment');

  const down = buildAdjustmentEntry({
    id: 'adj-2',
    account: acc,
    targetBalanceMinor: 700,
    currentBalanceMinor: 1000,
    date: '2026-12-24',
  });
  assert.equal(down.category, 'Other');
  assert.equal(down.amount, 300);

  const same = buildAdjustmentEntry({
    id: 'adj-3',
    account: acc,
    targetBalanceMinor: 1000,
    currentBalanceMinor: 1000,
    date: '2026-12-24',
  });
  assert.equal(same, null);
});

test('computes cross-currency transfers, In accounts, and Owe totals excluding archived accounts', () => {
  const inrBank = { id: 'a1', name: 'HDFC', type: 'bank', currency: 'INR', opening: 100000, position: 0 };
  const usdWallet = { id: 'a2', name: 'Travel USD', type: 'upi', currency: 'USD', opening: 0, position: 1 };
  const credit = { id: 'a3', name: 'Visa', type: 'credit', currency: 'INR', opening: -25000, position: 2 };
  const archived = {
    id: 'a4',
    name: 'Old Bank',
    type: 'bank',
    currency: 'INR',
    opening: 999999,
    archived: 1,
    position: 3,
  };

  // Send ₹8,400 (840000) → Receive $100 (10000) implies 1 USD = 84 INR
  const transfers = [
    createTransferRecord({
      id: 't1',
      fromAccount: inrBank,
      toAccount: usdWallet,
      fromMinor: 840000,
      toMinor: 10000,
      date: '2026-12-20',
    }),
  ];
  const rates = deriveFxRatesFromTransfers(transfers, 'INR');
  assert.equal(rates.USD, 84);

  const summary = computeBalancesSummary(
    [inrBank, usdWallet, credit, archived],
    [],
    transfers,
    'INR',
  );
  // HDFC = 100000 - 840000 = -740000; Credit = -25000; USD = +10000 * 84 = +840000
  assert.equal(summary.inAccountsMinor, 840000);
  assert.equal(summary.oweMinor, 765000);
  assert.equal(summary.netMinor, 75000);
  assert.equal(summary.archivedAccounts.length, 1);
  assert.equal(summary.hasEstimated, false);
});

test('reorders items, groups category hierarchies, and merges categories safely', () => {
  const reordered = reorderItems(
    [
      { id: '1', name: 'A', position: 0 },
      { id: '2', name: 'B', position: 1 },
      { id: '3', name: 'C', position: 2 },
    ],
    2,
    0,
  );
  assert.deepEqual(
    reordered.map((x) => [x.id, x.position]),
    [
      ['3', 0],
      ['1', 1],
      ['2', 2],
    ],
  );

  const cats = [
    { id: 'c1', name: 'Food', type: 'expense', parentId: null, position: 0 },
    { id: 'c2', name: 'Coffee', type: 'expense', parentId: 'c1', position: 1 },
    { id: 'c3', name: 'Tea', type: 'expense', parentId: null, position: 2 },
    { id: 'c4', name: 'Salary', type: 'income', parentId: null, position: 0 },
  ];
  const expGroups = groupCategoriesByParent(cats, 'expense');
  assert.equal(expGroups.length, 2);
  assert.equal(expGroups[0].subcategories[0].name, 'Coffee');
  assert.equal(groupCategoriesByParent(cats, 'income').length, 1);

  const merged = mergeCategoryInState(
    {
      categories: cats,
      entries: [{ id: 'e1', category: 'Tea', categoryId: 'c3' }],
      merchants: [{ name: 'Chai Point', lastCategory: 'Tea' }],
    },
    cats[2],
    cats[0],
  );
  assert.equal(merged.categories.some((c) => c.id === 'c3'), false);
  assert.equal(merged.entries[0].category, 'Food');
  assert.equal(merged.entries[0].categoryId, 'c1');
  assert.equal(merged.merchants[0].lastCategory, 'Food');

  assert.throws(() => mergeCategoryInState({ categories: cats, entries: [], merchants: [] }, cats[0], cats[3]));
});

test('persists account edits/archives, cross-currency transfers, subcategories, and category merges in SQLite', async () => {
  const SQL = await initSqlJs();
  const sqlDb = new SQL.Database();
  const repo = createRepository(createSqlJsAdapter(sqlDb), () => crypto.randomUUID());
  const book = await repo.load();
  const personal = book.profiles.personal;

  const usdId = crypto.randomUUID();
  const upiId = crypto.randomUUID();
  const catParentId = crypto.randomUUID();
  const catChildId = crypto.randomUUID();
  const transferId = crypto.randomUUID();

  const savings = personal.accounts.find((a) => a.name === 'Savings account');
  const nextPersonal = {
    ...personal,
    accounts: [
      ...personal.accounts,
      { id: usdId, name: 'Travel USD', type: 'card', currency: 'USD', opening: 0, archived: 0, position: 10 },
      { id: upiId, name: 'GPay UPI', type: 'upi', currency: 'INR', opening: 5000, archived: 1, position: 11 },
    ],
    categories: [
      ...personal.categories,
      { id: catParentId, name: 'Wellness', type: 'expense', parentId: null, icon: 'Goal', color: '#1b8756', position: 40 },
      { id: catChildId, name: 'Gym', type: 'expense', parentId: catParentId, icon: 'Spark', color: '#3067e1', position: 41 },
    ],
    transfers: [
      {
        id: transferId,
        fromAccountId: savings.id,
        fromAccount: savings.name,
        toAccountId: usdId,
        toAccount: 'Travel USD',
        fromMinor: 840000,
        fromCurrency: 'INR',
        toMinor: 10000,
        toCurrency: 'USD',
        feeMinor: 1000,
        date: '2026-12-24',
        createdAt: Date.now(),
      },
    ],
  };

  await repo.save({ ...book, profiles: { ...book.profiles, personal: nextPersonal } });
  const reloaded = await repo.readBook();
  const rp = reloaded.profiles.personal;

  assert.equal(rp.accounts.find((a) => a.id === usdId)?.currency, 'USD');
  assert.equal(rp.accounts.find((a) => a.id === upiId)?.archived, 1);
  assert.equal(rp.categories.find((c) => c.id === catChildId)?.parentId, catParentId);
  assert.equal(rp.transfers.length, 1);
  assert.equal(rp.transfers[0].toMinor, 10000);
  assert.equal(rp.transfers[0].feeMinor, 1000);

  // Merge Wellness child into parent and verify tombstone works cleanly.
  const merged = mergeCategoryInState(
    rp,
    rp.categories.find((c) => c.id === catChildId),
    rp.categories.find((c) => c.id === catParentId),
  );
  await repo.save({
    ...reloaded,
    profiles: { ...reloaded.profiles, personal: { ...rp, ...merged } },
  });
  const afterMerge = await repo.readBook();
  assert.equal(afterMerge.profiles.personal.categories.some((c) => c.id === catChildId), false);
});
