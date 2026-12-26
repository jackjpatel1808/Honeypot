import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import initSqlJs from 'sql.js';
import { createSqlJsAdapter } from './sqlAdapter.js';
import { createRepository } from './repository.js';
import { seedCategories } from './schema.js';
import { demo, stats } from '../money.js';

const requiredTables = [
  'accounts',
  'categories',
  'merchants',
  'entries',
  'transfers',
  'tags',
  'entry_tags',
  'budgets',
  'goals',
  'recurring_rules',
  'people',
  'debts',
  'installment_plans',
  'installment_payments',
  'attachments',
  'pending_writes',
  'app_meta',
];

async function makeDb(existingBytes) {
  const SQL = await initSqlJs();
  const raw = existingBytes ? new SQL.Database(existingBytes) : new SQL.Database();
  const db = createSqlJsAdapter(raw);
  let persistedBytes = null;
  const repo = createRepository(db, () => crypto.randomUUID(), (adapter) => {
    persistedBytes = adapter.exportBytes();
  });
  return { db, repo, getBytes: () => persistedBytes };
}

test('creates all 17 required tables, seeds all 13 categories, and blocks hard deletes', async () => {
  const { db, repo } = await makeDb();
  const book = await repo.load(async () => null);
  assert.ok(book.profiles.personal);

  const info = await repo.getSchemaInfo();
  for (const name of requiredTables) {
    assert.ok(info.tables.includes(name), `Missing table: ${name}`);
  }

  const ledgerRow = await db.getFirstAsync('SELECT id FROM ledgers WHERE local_key = ?', [
    'personal',
  ]);
  const catRows = await repo.listRows('categories', ledgerRow.id);
  const catNames = new Set(catRows.map((r) => r.name));
  for (const expected of seedCategories) {
    assert.ok(catNames.has(expected), `Missing seeded category: ${expected}`);
  }

  // Every row has UUID id, created_at, updated_at, deleted_at, dirty
  for (const row of catRows) {
    assert.match(row.id, /^[a-f0-9-]{36}$/);
    assert.equal(typeof row.created_at, 'number');
    assert.equal(typeof row.updated_at, 'number');
    assert.equal(row.deleted_at, null);
    assert.equal(row.dirty, 1);
  }

  // Hard delete must be blocked by BEFORE DELETE trigger
  await assert.rejects(
    () => db.runAsync('DELETE FROM categories WHERE id = ?', [catRows[0].id]),
    /Use a tombstone/,
  );

  // Integer minor units & currency checks enforced
  await assert.rejects(
    () =>
      db.runAsync(
        `INSERT INTO entries (id,ledger_id,type,amount_minor,currency,fx_rate_to_main,amount_main_minor,main_currency,date,time,local_minute,source)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          crypto.randomUUID(),
          ledgerRow.id,
          'expense',
          12.34,
          'INR',
          '1',
          1234,
          'INR',
          '2026-12-24',
          1700000000000,
          600,
          'typed',
        ],
      ),
  );
  await assert.rejects(
    () =>
      db.runAsync(
        `INSERT INTO entries (id,ledger_id,type,amount_minor,currency,fx_rate_to_main,amount_main_minor,main_currency,date,time,local_minute,source)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          crypto.randomUUID(),
          ledgerRow.id,
          'expense',
          500,
          'inr',
          '1',
          500,
          'INR',
          '2026-12-24',
          1700000000000,
          600,
          'typed',
        ],
      ),
  );

  db.close();
});

test('deleting an entry cascades tombstones to fees, transfer legs, installments, tags, attachments, and debts', async () => {
  const { db, repo } = await makeDb();
  await repo.load(async () => null);
  const ledger = await db.getFirstAsync('SELECT id FROM ledgers WHERE local_key = ?', ['personal']);
  const lid = ledger.id;

  const accA = await repo.insertRow('accounts', {
    ledger_id: lid,
    name: 'Wallet A',
    type: 'upi',
    currency: 'INR',
    opening_minor: 100000,
  });
  const accB = await repo.insertRow('accounts', {
    ledger_id: lid,
    name: 'Bank B',
    type: 'bank',
    currency: 'INR',
    opening_minor: 500000,
  });
  const transferId = await repo.insertRow('transfers', {
    ledger_id: lid,
    from_account_id: accA,
    to_account_id: accB,
    from_minor: 10000,
    from_currency: 'INR',
    to_minor: 10000,
    to_currency: 'INR',
    fee_minor: 500,
    date: '2026-12-24',
  });
  const entryBase = {
    ledger_id: lid,
    type: 'expense',
    amount_minor: 10000,
    currency: 'INR',
    fx_rate_to_main: '1',
    amount_main_minor: 10000,
    main_currency: 'INR',
    date: '2026-12-24',
    time: 1700000000000,
    local_minute: 720,
    source: 'typed',
  };
  const leg1 = await repo.insertRow('entries', {
    ...entryBase,
    account_id: accA,
    transfer_id: transferId,
  });
  const leg2 = await repo.insertRow('entries', {
    ...entryBase,
    type: 'income',
    account_id: accB,
    transfer_id: transferId,
  });
  const feeEntry = await repo.insertRow('entries', {
    ...entryBase,
    amount_minor: 500,
    amount_main_minor: 500,
    fee_for_id: leg1,
  });
  const planId = await repo.insertRow('installment_plans', {
    ledger_id: lid,
    entry_id: leg1,
    total_minor: 10000,
    currency: 'INR',
    payment_count: 2,
    start_date: '2026-12-24',
  });
  const paymentId = await repo.insertRow('installment_payments', {
    ledger_id: lid,
    plan_id: planId,
    date: '2027-01-24',
    amount_minor: 5000,
    currency: 'INR',
  });
  const tagId = await repo.insertRow('tags', { ledger_id: lid, name: 'work' });
  const entryTagId = await repo.insertRow('entry_tags', {
    ledger_id: lid,
    entry_id: leg1,
    tag_id: tagId,
  });
  const attachmentId = await repo.insertRow('attachments', {
    ledger_id: lid,
    entry_id: leg1,
    uri: 'blob:receipt',
    mime_type: 'image/jpeg',
  });
  const personId = await repo.insertRow('people', { ledger_id: lid, name: 'Ana' });
  const debtId = await repo.insertRow('debts', {
    ledger_id: lid,
    person_id: personId,
    entry_id: leg1,
    currency: 'INR',
    amount_minor: 5000,
    direction: 'owed',
  });

  await repo.remove('entries', leg1);

  for (const [table, id] of [
    ['entries', leg1],
    ['entries', leg2],
    ['entries', feeEntry],
    ['transfers', transferId],
    ['installment_plans', planId],
    ['installment_payments', paymentId],
    ['entry_tags', entryTagId],
    ['attachments', attachmentId],
    ['debts', debtId],
  ]) {
    const row = await db.getFirstAsync(`SELECT deleted_at FROM ${table} WHERE id = ?`, [id]);
    assert.ok(row?.deleted_at !== null, `Expected ${table}:${id} to be tombstoned`);
  }

  db.close();
});

test('deleting an account or category detaches entries and tombstones its budgets and goals', async () => {
  const { db, repo } = await makeDb();
  await repo.load(async () => null);
  const ledger = await db.getFirstAsync('SELECT id FROM ledgers WHERE local_key = ?', ['personal']);
  const lid = ledger.id;

  const accId = await repo.insertRow('accounts', {
    ledger_id: lid,
    name: 'Travel Card',
    type: 'card',
    currency: 'INR',
    opening_minor: 0,
  });
  const catId = await repo.insertRow('categories', {
    ledger_id: lid,
    name: 'Subscriptions',
    type: 'expense',
  });
  const subCatId = await repo.insertRow('categories', {
    ledger_id: lid,
    name: 'Streaming',
    type: 'expense',
    parent_id: catId,
  });
  const entryId = await repo.insertRow('entries', {
    ledger_id: lid,
    type: 'expense',
    amount_minor: 49900,
    currency: 'INR',
    fx_rate_to_main: '1',
    amount_main_minor: 49900,
    main_currency: 'INR',
    date: '2026-12-24',
    time: 1700000000000,
    local_minute: 540,
    account_id: accId,
    category_id: catId,
    source: 'typed',
  });
  const accBudgetId = await repo.insertRow('budgets', {
    ledger_id: lid,
    account_id: accId,
    limit_minor: 100000,
    currency: 'INR',
    period: 'monthly',
  });
  const catBudgetId = await repo.insertRow('budgets', {
    ledger_id: lid,
    category_id: catId,
    limit_minor: 200000,
    currency: 'INR',
    period: 'monthly',
  });
  const accGoalId = await repo.insertRow('goals', {
    ledger_id: lid,
    account_id: accId,
    name: 'Card payoff',
    currency: 'INR',
    target_minor: 500000,
    monthly_minor: 50000,
    start_date: '2026-12-01',
  });
  const catGoalId = await repo.insertRow('goals', {
    ledger_id: lid,
    category_id: catId,
    name: 'Trim subs',
    currency: 'INR',
    target_minor: 100000,
    monthly_minor: 10000,
    start_date: '2026-12-01',
  });

  await repo.remove('accounts', accId);
  await repo.remove('categories', catId);

  const entryRow = await db.getFirstAsync(
    'SELECT account_id, category_id, deleted_at FROM entries WHERE id = ?',
    [entryId],
  );
  assert.equal(entryRow.deleted_at, null);
  assert.equal(entryRow.account_id, null);
  assert.equal(entryRow.category_id, null);

  const subRow = await db.getFirstAsync('SELECT parent_id, deleted_at FROM categories WHERE id = ?', [
    subCatId,
  ]);
  assert.equal(subRow.deleted_at, null);
  assert.equal(subRow.parent_id, null);

  for (const [table, id] of [
    ['budgets', accBudgetId],
    ['budgets', catBudgetId],
    ['goals', accGoalId],
    ['goals', catGoalId],
  ]) {
    const row = await db.getFirstAsync(`SELECT deleted_at FROM ${table} WHERE id = ?`, [id]);
    assert.ok(row?.deleted_at !== null, `Expected ${table}:${id} to be tombstoned`);
  }

  db.close();
});

test('migrates legacy ledger JSON and round-trips exported SQLite bytes accurately', async () => {
  const legacy = JSON.stringify({ active: 'demo', profiles: { demo: demo() } });
  const first = await makeDb();
  const loaded = await first.repo.load(async () => legacy);
  assert.equal(loaded.active, 'demo');
  assert.equal(stats(loaded.profiles.demo, '2026-12-24').safe, 1425000);

  const bytes = first.getBytes();
  assert.ok(bytes instanceof Uint8Array && bytes.byteLength > 0);
  first.db.close();

  // Reopen from persisted SQLite binary
  const second = await makeDb(bytes);
  const reloaded = await second.repo.load(async () => null);
  assert.equal(reloaded.active, 'demo');
  assert.equal(reloaded.profiles.demo.entries.length, demo().entries.length);
  assert.equal(stats(reloaded.profiles.demo, '2026-12-24').safe, 1425000);
  assert.equal(stats(reloaded.profiles.demo, '2026-12-24').saved, 4200000);
  second.db.close();
});

test('prevents duplicate recurring occurrences for the same rule_id and date', async () => {
  const { db, repo } = await makeDb();
  await repo.load(async () => null);
  const ledger = await db.getFirstAsync('SELECT id FROM ledgers WHERE local_key = ?', ['personal']);
  const ruleId = await repo.insertRow('recurring_rules', {
    ledger_id: ledger.id,
    name: 'Netflix',
    type: 'expense',
    currency: 'INR',
    amount_minor: 49900,
    frequency: 'monthly',
    date: '2026-12-01',
    day_of_month: 1,
  });

  const base = {
    ledger_id: ledger.id,
    type: 'expense',
    amount_minor: 49900,
    currency: 'INR',
    fx_rate_to_main: '1',
    amount_main_minor: 49900,
    main_currency: 'INR',
    date: '2026-12-01',
    time: 1700000000000,
    local_minute: 0,
    recurring_rule_id: ruleId,
    source: 'typed',
  };

  await repo.insertRow('entries', base);
  await assert.rejects(() => repo.insertRow('entries', base));
  db.close();
});
