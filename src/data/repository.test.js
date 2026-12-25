import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createRepository, prepareProfile } from './repository.js';
import { schema, seeds } from './schema.js';
import { createProfile, demo } from '../money.js';

function openMemoryDb() {
  const raw = new DatabaseSync(':memory:');
  return {
    raw,
    db: {
      async execAsync(sql) {
        raw.exec(sql);
      },
      async runAsync(sql, params = []) {
        const result = raw.prepare(sql).run(...params);
        return { changes: Number(result.changes), lastInsertRowId: Number(result.lastInsertRowid) };
      },
      async getFirstAsync(sql, params = []) {
        return raw.prepare(sql).get(...params) ?? null;
      },
      async getAllAsync(sql, params = []) {
        return raw.prepare(sql).all(...params);
      },
    },
  };
}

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

test('schema creates all required tables with audit columns and blocks hard deletes', async () => {
  const { raw, db } = openMemoryDb();
  const repo = createRepository(db, randomUUID);
  await repo.load(async () => null);

  const tables = raw
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all()
    .map((r) => r.name);

  for (const name of requiredTables) {
    assert.ok(tables.includes(name), `missing table ${name}`);
    const cols = raw
      .prepare(`PRAGMA table_info(${name})`)
      .all()
      .map((c) => c.name);
    for (const auditCol of ['id', 'created_at', 'updated_at', 'deleted_at', 'dirty']) {
      assert.ok(cols.includes(auditCol), `table ${name} missing ${auditCol}`);
    }
  }

  const entryCols = raw
    .prepare('PRAGMA table_info(entries)')
    .all()
    .map((c) => c.name);
  for (const col of [
    'type',
    'amount_minor',
    'currency',
    'fx_rate_to_main',
    'amount_main_minor',
    'date',
    'time',
    'local_minute',
    'account_id',
    'category_id',
    'merchant_id',
    'note',
    'split_info',
    'fee_minor',
    'recurring_rule_id',
    'source',
  ]) {
    assert.ok(entryCols.includes(col), `entries missing ${col}`);
  }

  // Verify hard DELETE is blocked by tombstone trigger.
  const ledger = raw.prepare('SELECT id FROM ledgers LIMIT 1').get();
  assert.throws(
    () => raw.prepare('DELETE FROM ledgers WHERE id = ?').run(ledger.id),
    /Use a tombstone/,
  );

  // Verify all 13 seed categories exist on the default personal ledger.
  const cats = raw
    .prepare('SELECT name FROM categories WHERE ledger_id = ? AND deleted_at IS NULL')
    .all(ledger.id)
    .map((c) => c.name);
  for (const name of seeds) {
    assert.ok(cats.includes(name), `missing seed category ${name}`);
  }

  // Verify integer minor units and ISO currency CHECK constraints.
  assert.throws(() => {
    raw
      .prepare(
        `INSERT INTO entries(id,ledger_id,type,amount_minor,currency,fx_rate_to_main,amount_main_minor,main_currency,date,time,local_minute,source)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(randomUUID(), ledger.id, 'expense', 12.5, 'INR', '1', 1250, 'INR', '2026-12-24', 1000, 600, 'typed');
  });
  assert.throws(() => {
    raw
      .prepare(
        `INSERT INTO entries(id,ledger_id,type,amount_minor,currency,fx_rate_to_main,amount_main_minor,main_currency,date,time,local_minute,source)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(randomUUID(), ledger.id, 'expense', 100, 'inr', '1', 100, 'INR', '2026-12-24', 1000, 600, 'typed');
  });
  assert.throws(() => {
    raw
      .prepare(
        `INSERT INTO entries(id,ledger_id,type,amount_minor,currency,fx_rate_to_main,amount_main_minor,main_currency,date,time,local_minute,source)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(randomUUID(), ledger.id, 'expense', -100, 'INR', '1', 100, 'INR', '2026-12-24', 1000, 600, 'typed');
  });

  raw.close();
});

test('migrates legacy AsyncStorage ledger and round-trips saves', async () => {
  const { raw, db } = openMemoryDb();
  const legacyProfile = demo();
  const legacy = { active: 'demo', profiles: { demo: legacyProfile } };
  const repo = createRepository(db, randomUUID);

  const loaded = await repo.load(async () => JSON.stringify(legacy));
  assert.equal(loaded.active, 'demo');
  assert.ok(loaded.profiles.personal, 'default offline personal profile should be created');
  assert.equal(loaded.profiles.demo.entries.length, legacyProfile.entries.length);
  assert.equal(loaded.profiles.demo.bills.length, legacyProfile.bills.length);
  assert.equal(loaded.profiles.demo.goal.moves.length, legacyProfile.goal.moves.length);
  assert.equal(raw.prepare('PRAGMA user_version').get().user_version, 1);

  // Add an entry, edit another, delete one, update budgets & goal moves, and reload.
  const newEntry = {
    id: randomUUID(),
    timestamp: Date.now(),
    createdAt: Date.now(),
    time: 720,
    date: '2026-12-25',
    amount: 25050,
    currency: 'INR',
    category: 'Food',
    account: 'Cash',
    note: 'Coffee',
    source: 'typed',
  };
  const [removed, edited, ...rest] = loaded.profiles.demo.entries;
  const updatedEntry = { ...edited, amount: 99900, note: 'Updated note' };
  const nextBook = {
    ...loaded,
    profiles: {
      ...loaded.profiles,
      demo: {
        ...loaded.profiles.demo,
        limits: [1000000, 800000, 700000, 600000, 500000],
        entries: [newEntry, updatedEntry, ...rest],
        goal: {
          ...loaded.profiles.demo.goal,
          moves: [...loaded.profiles.demo.goal.moves, { date: '2026-12-25', amount: 50000, currency: 'INR' }],
        },
      },
    },
  };
  await repo.save(nextBook);

  const reloaded = await createRepository(db, randomUUID).load(async () => null);
  assert.equal(reloaded.profiles.demo.entries.length, legacyProfile.entries.length);
  assert.equal(reloaded.profiles.demo.entries.find((e) => e.id === newEntry.id).amount, 25050);
  assert.equal(reloaded.profiles.demo.entries.find((e) => e.id === updatedEntry.id).note, 'Updated note');
  assert.equal(reloaded.profiles.demo.entries.find((e) => e.id === removed.id), undefined);
  assert.deepEqual(reloaded.profiles.demo.limits, [1000000, 800000, 700000, 600000, 500000]);
  assert.equal(reloaded.profiles.demo.goal.moves.length, legacyProfile.goal.moves.length + 1);

  // Removed entry is still present as a tombstone row (never hard-deleted).
  const tomb = raw.prepare('SELECT deleted_at, dirty FROM entries WHERE id = ?').get(removed.id);
  assert.ok(tomb.deleted_at !== null);
  assert.equal(tomb.dirty, 1);

  raw.close();
});

test('deleting an entry cascades soft-delete to fees, transfer legs, installments, tags, attachments and debts', async () => {
  const { raw, db } = openMemoryDb();
  raw.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;');
  raw.exec(schema);

  const ledgerId = randomUUID();
  const accA = randomUUID();
  const accB = randomUUID();
  const catId = randomUUID();
  const personId = randomUUID();
  const tagId = randomUUID();
  const entryId = randomUUID();
  const feeId = randomUUID();
  const transferId = randomUUID();
  const legBId = randomUUID();
  const planId = randomUUID();
  const payId = randomUUID();
  const entryTagId = randomUUID();
  const attachmentId = randomUUID();
  const debtId = randomUUID();

  raw
    .prepare('INSERT INTO ledgers(id,local_key,name,main_currency) VALUES (?,?,?,?)')
    .run(ledgerId, 'personal', 'Personal', 'INR');
  raw
    .prepare('INSERT INTO accounts(id,ledger_id,name,type,currency,opening_minor) VALUES (?,?,?,?,?,?)')
    .run(accA, ledgerId, 'Bank', 'bank', 'INR', 100000);
  raw
    .prepare('INSERT INTO accounts(id,ledger_id,name,type,currency,opening_minor) VALUES (?,?,?,?,?,?)')
    .run(accB, ledgerId, 'Wallet', 'upi', 'INR', 0);
  raw
    .prepare('INSERT INTO categories(id,ledger_id,name,type) VALUES (?,?,?,?)')
    .run(catId, ledgerId, 'Shopping', 'expense');
  raw.prepare('INSERT INTO people(id,ledger_id,name) VALUES (?,?,?)').run(personId, ledgerId, 'Ana');
  raw.prepare('INSERT INTO tags(id,ledger_id,name) VALUES (?,?,?)').run(tagId, ledgerId, 'trip');

  raw
    .prepare(
      `INSERT INTO entries(id,ledger_id,type,amount_minor,currency,fx_rate_to_main,amount_main_minor,main_currency,date,time,local_minute,account_id,category_id,source)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(entryId, ledgerId, 'expense', 50000, 'INR', '1', 50000, 'INR', '2026-12-24', 1000, 600, accA, catId, 'typed');
  raw
    .prepare(
      `INSERT INTO transfers(id,ledger_id,entry_id,from_account_id,to_account_id,from_minor,from_currency,to_minor,to_currency,fee_minor,date)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(transferId, ledgerId, entryId, accA, accB, 50000, 'INR', 50000, 'INR', 500, '2026-12-24');
  raw.prepare('UPDATE entries SET transfer_id = ? WHERE id = ?').run(transferId, entryId);
  raw
    .prepare(
      `INSERT INTO entries(id,ledger_id,type,amount_minor,currency,fx_rate_to_main,amount_main_minor,main_currency,date,time,local_minute,account_id,source,transfer_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(legBId, ledgerId, 'income', 50000, 'INR', '1', 50000, 'INR', '2026-12-24', 1000, 600, accB, 'typed', transferId);
  raw
    .prepare(
      `INSERT INTO entries(id,ledger_id,type,amount_minor,currency,fx_rate_to_main,amount_main_minor,main_currency,date,time,local_minute,account_id,source,fee_for_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(feeId, ledgerId, 'expense', 500, 'INR', '1', 500, 'INR', '2026-12-24', 1000, 600, accA, 'typed', entryId);
  raw
    .prepare('INSERT INTO installment_plans(id,ledger_id,entry_id,total_minor,currency,payment_count,start_date) VALUES (?,?,?,?,?,?,?)')
    .run(planId, ledgerId, entryId, 50000, 'INR', 2, '2026-12-24');
  raw
    .prepare('INSERT INTO installment_payments(id,ledger_id,plan_id,date,amount_minor,currency) VALUES (?,?,?,?,?,?)')
    .run(payId, ledgerId, planId, '2027-01-24', 25000, 'INR');
  raw
    .prepare('INSERT INTO entry_tags(id,ledger_id,entry_id,tag_id) VALUES (?,?,?,?)')
    .run(entryTagId, ledgerId, entryId, tagId);
  raw
    .prepare('INSERT INTO attachments(id,ledger_id,entry_id,uri,mime_type) VALUES (?,?,?,?,?)')
    .run(attachmentId, ledgerId, entryId, 'file:///bill.jpg', 'image/jpeg');
  raw
    .prepare('INSERT INTO debts(id,ledger_id,person_id,entry_id,currency,amount_minor,direction) VALUES (?,?,?,?,?,?,?)')
    .run(debtId, ledgerId, personId, entryId, 'INR', 25000, 'owed');

  const repo = createRepository(db, randomUUID);
  await repo.remove('entries', entryId);

  for (const [table, id] of [
    ['entries', entryId],
    ['entries', feeId],
    ['entries', legBId],
    ['transfers', transferId],
    ['installment_plans', planId],
    ['installment_payments', payId],
    ['entry_tags', entryTagId],
    ['attachments', attachmentId],
    ['debts', debtId],
  ]) {
    const row = raw.prepare(`SELECT deleted_at, dirty FROM ${table} WHERE id = ?`).get(id);
    assert.ok(row.deleted_at !== null, `${table}:${id} should be tombstoned`);
    assert.equal(row.dirty, 1, `${table}:${id} should be marked dirty`);
  }

  raw.close();
});

test('deleting an account or category detaches entries and deletes its budgets and goals', async () => {
  const { raw, db } = openMemoryDb();
  raw.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;');
  raw.exec(schema);

  const ledgerId = randomUUID();
  const accountId = randomUUID();
  const catParent = randomUUID();
  const catChild = randomUUID();
  const merchantId = randomUUID();
  const entryId = randomUUID();
  const accBudgetId = randomUUID();
  const accGoalId = randomUUID();
  const catBudgetId = randomUUID();
  const catGoalId = randomUUID();

  raw
    .prepare('INSERT INTO ledgers(id,local_key,name,main_currency) VALUES (?,?,?,?)')
    .run(ledgerId, 'personal', 'Personal', 'INR');
  raw
    .prepare('INSERT INTO accounts(id,ledger_id,name,type,currency,opening_minor) VALUES (?,?,?,?,?,?)')
    .run(accountId, ledgerId, 'Card', 'card', 'INR', 0);
  raw
    .prepare('INSERT INTO categories(id,ledger_id,name,type) VALUES (?,?,?,?)')
    .run(catParent, ledgerId, 'Food', 'expense');
  raw
    .prepare('INSERT INTO categories(id,ledger_id,name,type,parent_id) VALUES (?,?,?,?,?)')
    .run(catChild, ledgerId, 'Coffee', 'expense', catParent);
  raw
    .prepare('INSERT INTO merchants(id,ledger_id,name,last_account_id,last_category_id) VALUES (?,?,?,?,?)')
    .run(merchantId, ledgerId, 'Blue Tokai', accountId, catParent);
  raw
    .prepare(
      `INSERT INTO entries(id,ledger_id,type,amount_minor,currency,fx_rate_to_main,amount_main_minor,main_currency,date,time,local_minute,account_id,category_id,merchant_id,source)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(entryId, ledgerId, 'expense', 35000, 'INR', '1', 35000, 'INR', '2026-12-24', 1000, 600, accountId, catParent, merchantId, 'typed');
  raw
    .prepare('INSERT INTO budgets(id,ledger_id,account_id,limit_minor,currency,period) VALUES (?,?,?,?,?,?)')
    .run(accBudgetId, ledgerId, accountId, 100000, 'INR', 'monthly');
  raw
    .prepare('INSERT INTO goals(id,ledger_id,account_id,name,currency,target_minor,monthly_minor,start_date) VALUES (?,?,?,?,?,?,?,?)')
    .run(accGoalId, ledgerId, accountId, 'Trip', 'INR', 500000, 50000, '2026-12-01');
  raw
    .prepare('INSERT INTO budgets(id,ledger_id,category_id,limit_minor,currency,period) VALUES (?,?,?,?,?,?)')
    .run(catBudgetId, ledgerId, catParent, 200000, 'INR', 'monthly');
  raw
    .prepare('INSERT INTO goals(id,ledger_id,category_id,name,currency,target_minor,monthly_minor,start_date) VALUES (?,?,?,?,?,?,?,?)')
    .run(catGoalId, ledgerId, catParent, 'Food Cap', 'INR', 300000, 30000, '2026-12-01');

  const repo = createRepository(db, randomUUID);
  await repo.remove('accounts', accountId);
  await repo.remove('categories', catParent);

  const entry = raw.prepare('SELECT deleted_at, account_id, category_id, dirty FROM entries WHERE id = ?').get(entryId);
  assert.equal(entry.deleted_at, null, 'entry must remain live');
  assert.equal(entry.account_id, null, 'account_id must be detached');
  assert.equal(entry.category_id, null, 'category_id must be detached');
  assert.equal(entry.dirty, 1);

  const merchant = raw.prepare('SELECT last_account_id, last_category_id FROM merchants WHERE id = ?').get(merchantId);
  assert.equal(merchant.last_account_id, null);
  assert.equal(merchant.last_category_id, null);

  const child = raw.prepare('SELECT deleted_at, parent_id FROM categories WHERE id = ?').get(catChild);
  assert.equal(child.deleted_at, null);
  assert.equal(child.parent_id, null);

  for (const [table, id] of [
    ['budgets', accBudgetId],
    ['goals', accGoalId],
    ['budgets', catBudgetId],
    ['goals', catGoalId],
  ]) {
    assert.ok(raw.prepare(`SELECT deleted_at FROM ${table} WHERE id = ?`).get(id).deleted_at !== null);
  }

  raw.close();
});

test('recurring_rule_id + date unique index prevents duplicate occurrences', async () => {
  const { raw } = openMemoryDb();
  raw.exec('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;');
  raw.exec(schema);

  const ledgerId = randomUUID();
  const ruleId = randomUUID();
  raw
    .prepare('INSERT INTO ledgers(id,local_key,name,main_currency) VALUES (?,?,?,?)')
    .run(ledgerId, 'personal', 'Personal', 'INR');
  raw
    .prepare('INSERT INTO recurring_rules(id,ledger_id,name,type,currency,amount_minor,frequency,date) VALUES (?,?,?,?,?,?,?,?)')
    .run(ruleId, ledgerId, 'Netflix', 'expense', 'INR', 49900, 'monthly', '2026-12-01');

  const insertEntry = () =>
    raw
      .prepare(
        `INSERT INTO entries(id,ledger_id,type,amount_minor,currency,fx_rate_to_main,amount_main_minor,main_currency,date,time,local_minute,recurring_rule_id,source)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(randomUUID(), ledgerId, 'expense', 49900, 'INR', '1', 49900, 'INR', '2026-12-01', 1000, 600, ruleId, 'typed');

  insertEntry();
  assert.throws(insertEntry, /UNIQUE constraint failed/);

  raw.close();
});

test('prepareProfile validates inputs and assigns UUIDs and currency', () => {
  const valid = prepareProfile(
    {
      ...createProfile('Test', 10000, 50000),
      entries: [{ date: '2026-12-24', time: 540, amount: 1500, category: 'Food' }],
    },
    randomUUID,
  );
  assert.equal(valid.currency, 'INR');
  assert.equal(valid.entries[0].currency, 'INR');
  assert.equal(valid.entries[0].source, 'typed');
  assert.match(valid.entries[0].id, /^[0-9a-f-]{36}$/);

  assert.throws(
    () =>
      prepareProfile(
        {
          ...createProfile('Bad', 0, 50000),
          entries: [{ date: '2026-02-29', time: 540, amount: 1500, category: 'Food' }],
        },
        randomUUID,
      ),
    /Invalid entry date or time/,
  );
});
