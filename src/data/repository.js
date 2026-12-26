import { categories, createProfile, dateOf, validDate } from '../money.js';
import {
  schema,
  seedExpenseCategories,
  seedIncomeCategories,
  tableNames,
} from './schema.js';

const defaultAccounts = [
  ['Savings account', 'savings'],
  ['Cash', 'cash'],
  ['Credit card', 'card'],
];
const mainCurrency = 'INR';
const live = 'deleted_at IS NULL';
const allowedRemoveTables = new Set([
  'accounts',
  'categories',
  'merchants',
  'entries',
  'transfers',
  'tags',
  'entry_tags',
  'budgets',
  'goals',
  'goal_moves',
  'recurring_rules',
  'people',
  'debts',
  'installment_plans',
  'installment_payments',
  'attachments',
  'pending_writes',
]);
const allowedReadTables = new Set(tableNames);
const uuidRegex = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function normalizeId(value, uuid) {
  return typeof value === 'string' && uuidRegex.test(value) ? value : uuid();
}

export function prepareProfile(profile, uuid) {
  if (
    !profile?.name ||
    !Array.isArray(profile.limits) ||
    profile.limits.length !== categories.length ||
    !Array.isArray(profile.entries) ||
    !Array.isArray(profile.bills)
  ) {
    throw new Error('Invalid local ledger');
  }
  const currency = profile.currency ?? mainCurrency;
  return {
    ...profile,
    currency,
    entries: profile.entries.map((e) => {
      if (!validDate(e.date) || !Number.isInteger(e.time)) {
        throw new Error('Invalid entry date or time');
      }
      const date = dateOf(e.date);
      date.setHours(0, e.time, 0, 0);
      return {
        ...e,
        id: normalizeId(e.id, uuid),
        currency: e.currency ?? currency,
        source: e.source ?? 'typed',
        timestamp: e.timestamp ?? e.createdAt ?? date.getTime(),
      };
    }),
    bills: profile.bills.map((b) => ({
      ...b,
      id: normalizeId(b.id, uuid),
      currency: b.currency ?? currency,
    })),
    recurringRules: (profile.recurringRules ?? []).map((r) => ({
      ...r,
      id: normalizeId(r.id, uuid),
      currency: (r.currency ?? currency).toUpperCase(),
      frequency: r.frequency ?? 'monthly',
      intervalCount: Math.max(1, Number.parseInt(r.intervalCount, 10) || 1),
      active: r.active === false || r.active === 0 ? 0 : 1,
      lastDayOfMonth: r.lastDayOfMonth ? 1 : 0,
    })),
    transfers: (profile.transfers ?? []).map((t) => ({
      ...t,
      id: normalizeId(t.id, uuid),
      fromCurrency: t.fromCurrency ?? currency,
      toCurrency: t.toCurrency ?? currency,
      feeMinor: Number.isSafeInteger(t.feeMinor) ? t.feeMinor : 0,
    })),
    people: (profile.people ?? []).map((person) => ({
      ...person,
      id: normalizeId(person.id, uuid),
    })),
    debts: (profile.debts ?? []).map((d) => ({
      ...d,
      id: normalizeId(d.id, uuid),
      currency: (d.currency ?? currency).toUpperCase(),
    })),
    installmentPlans: (profile.installmentPlans ?? []).map((plan) => ({
      ...plan,
      id: normalizeId(plan.id, uuid),
      currency: (plan.currency ?? currency).toUpperCase(),
    })),
    installmentPayments: (profile.installmentPayments ?? []).map((pay) => ({
      ...pay,
      id: normalizeId(pay.id, uuid),
      currency: (pay.currency ?? currency).toUpperCase(),
    })),
    goal: profile.goal
      ? {
          ...profile.goal,
          currency,
          deadline: profile.goal.deadline ?? null,
          accountId: profile.goal.accountId ?? null,
          account: profile.goal.account ?? null,
          moves: profile.goal.moves.map((m) => ({
            ...m,
            currency: m.currency ?? currency,
          })),
        }
      : null,
  };
}

function changedRows(before, after) {
  const previous = new Map(before.map((r) => [r.id, r]));
  const changed = [];
  for (const item of after) {
    if (item !== previous.get(item.id)) changed.push([item, previous.has(item.id)]);
    previous.delete(item.id);
  }
  return { changed, removed: [...previous.keys()] };
}

// Repository owns its SQLite connection. All reads, migrations, and writes are serialized.
export function createRepository(db, uuid, onPersist) {
  let queue = Promise.resolve();
  let snapshot = null;

  function transact(task, shouldPersist = false) {
    const operation = queue.then(async () => {
      await db.execAsync('BEGIN IMMEDIATE');
      try {
        const value = await task();
        await db.execAsync('COMMIT');
        if (shouldPersist && onPersist) await onPersist(db);
        return value;
      } catch (error) {
        try {
          await db.execAsync('ROLLBACK');
        } catch {
          // Ignore rollback error if transaction already closed.
        }
        throw error;
      }
    });
    queue = operation.catch(() => {});
    return operation;
  }

  async function insert(table, values) {
    const id = values.id ?? uuid();
    const data = { ...values, id };
    const fields = Object.keys(data);
    await db.runAsync(
      `INSERT INTO ${table} (${fields.join(',')}) VALUES (${fields.map(() => '?').join(',')})`,
      Object.values(data),
    );
    return id;
  }

  async function patch(table, id, values) {
    const sets = Object.keys(values).map((name) => `${name}=?`);
    const result = await db.runAsync(
      `UPDATE ${table} SET ${sets.join(',')}, updated_at=MAX(updated_at+1,?), dirty=1 WHERE id=? AND ${live}`,
      [...Object.values(values), Date.now(), id],
    );
    if (!result.changes) throw new Error('Record was removed. Reload before editing.');
  }

  async function setActive(active) {
    await db.runAsync(
      `INSERT INTO app_meta(id,key,value) VALUES (?,'active',?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=MAX(updated_at+1,?), dirty=1`,
      [uuid(), active ?? null, Date.now()],
    );
  }

  async function createLedger(key, p) {
    const ledger_id = await insert('ledgers', {
      local_key: key,
      name: p.name,
      main_currency: p.currency,
      demo: Number(!!p.demo),
      dismissed: p.dismissed ?? null,
    });

    const accounts = new Map(defaultAccounts);
    for (const e of p.entries) {
      if (e.account && !accounts.has(e.account)) accounts.set(e.account, 'bank');
    }
    let accPos = 0;
    for (const [name, type] of accounts) {
      await insert('accounts', {
        ledger_id,
        name,
        type,
        currency: p.currency,
        opening_minor: type === 'savings' ? p.opening : 0,
        position: accPos++,
      });
    }

    const expenseNames = new Set([
      ...seedExpenseCategories,
      ...categories,
      ...p.entries.filter((e) => e.category && e.category !== 'Income').map((e) => e.category),
    ]);
    let expPos = 0;
    for (const name of expenseNames) {
      await insert('categories', {
        ledger_id,
        name,
        type: 'expense',
        position: expPos++,
      });
    }

    const incomeNames = new Set([...seedIncomeCategories, 'Income']);
    let incPos = 0;
    for (const name of incomeNames) {
      await insert('categories', {
        ledger_id,
        name,
        type: 'income',
        position: incPos++,
      });
    }

    return ledger_id;
  }

  async function nameMap(table, ledgerId) {
    const rows = await db.getAllAsync(`SELECT id, name FROM ${table} WHERE ledger_id=? AND ${live}`, [
      ledgerId,
    ]);
    return new Map(rows.map((r) => [r.name, r.id]));
  }

  async function saveProfile(key, p, old) {
    const ledgerRow = old
      ? await db.getFirstAsync(`SELECT id FROM ledgers WHERE local_key=? AND ${live}`, [key])
      : null;
    const ledger_id = ledgerRow ? ledgerRow.id : await createLedger(key, p);

    if (old && old.dismissed !== p.dismissed) {
      await patch('ledgers', ledger_id, { dismissed: p.dismissed ?? null });
    }
    if (old && old.currency !== p.currency && /^[A-Z]{3}$/.test(p.currency || '')) {
      await patch('ledgers', ledger_id, { main_currency: p.currency });
    }

    if (p.budgetConfig && p.budgetConfig !== old?.budgetConfig) {
      const metaKey = `budget_config_${ledger_id}`;
      await db.runAsync(
        `INSERT INTO app_meta(id,key,value) VALUES (?,?,?)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=MAX(updated_at+1,?), dirty=1`,
        [uuid(), metaKey, JSON.stringify(p.budgetConfig), Date.now()],
      );
    }
    if (p.entries !== old?.entries) {
      const estimatedIds = p.entries.filter((e) => e.fxEstimated).map((e) => e.id);
      const estKey = `fx_estimated_${ledger_id}`;
      await db.runAsync(
        `INSERT INTO app_meta(id,key,value) VALUES (?,?,?)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=MAX(updated_at+1,?), dirty=1`,
        [uuid(), estKey, JSON.stringify(estimatedIds), Date.now()],
      );
    }

    const currency = p.currency;
    const entries = changedRows(old?.entries ?? [], p.entries);
    const accounts =
      entries.changed.length ||
      p.accounts !== old?.accounts ||
      p.merchants !== old?.merchants ||
      p.transfers !== old?.transfers ||
      p.recurringRules !== old?.recurringRules ||
      p.goal !== old?.goal
        ? await nameMap('accounts', ledger_id)
        : null;
    const types =
      entries.changed.length ||
      p.limits !== old?.limits ||
      p.categories !== old?.categories ||
      p.merchants !== old?.merchants ||
      p.recurringRules !== old?.recurringRules
        ? await nameMap('categories', ledger_id)
        : null;

    const removedAccountIds = [];
    if (p.accounts && p.accounts !== old?.accounts) {
      const oldAccounts = (old?.accounts || []).filter((a) => typeof a === 'object' && a?.id);
      const nextAccounts = (p.accounts || []).filter((a) => typeof a === 'object' && a?.name);
      const accDiff = changedRows(oldAccounts, nextAccounts);
      removedAccountIds.push(...accDiff.removed);

      for (const [acc, existing] of accDiff.changed) {
        const cleanName = acc.name?.trim();
        if (!cleanName) continue;
        const values = {
          name: cleanName,
          type: acc.type || 'bank',
          currency: (acc.currency || currency).toUpperCase(),
          opening_minor: Number.isSafeInteger(acc.opening) ? acc.opening : 0,
          archived: Number(!!acc.archived),
          position: Number.isInteger(acc.position) ? acc.position : 0,
          last4: acc.last4 ?? null,
        };
        if (existing) {
          await patch('accounts', acc.id, values);
          accounts.set(cleanName, acc.id);
        } else if (!accounts.has(cleanName)) {
          const id = await insert('accounts', {
            id: normalizeId(acc.id, uuid),
            ledger_id,
            ...values,
          });
          accounts.set(cleanName, id);
        }
      }
      // Also support string entries if any caller passes strings.
      for (const acc of p.accounts) {
        if (typeof acc !== 'string' || !acc.trim() || accounts.has(acc.trim())) continue;
        const id = await insert('accounts', {
          ledger_id,
          name: acc.trim(),
          type: 'bank',
          currency,
          opening_minor: 0,
          position: accounts.size,
        });
        accounts.set(acc.trim(), id);
      }
    }

    const removedCategoryIds = [];
    if (p.categories && p.categories !== old?.categories) {
      const oldCats = (old?.categories || []).filter((c) => typeof c === 'object' && c?.id);
      const nextCats = (p.categories || []).filter((c) => typeof c === 'object' && c?.name);
      const catDiff = changedRows(oldCats, nextCats);
      removedCategoryIds.push(...catDiff.removed);

      // First pass: insert new categories without parent_id to satisfy FK regardless of order.
      const pendingParents = [];
      for (const [cat, existing] of catDiff.changed) {
        const cleanName = cat.name?.trim();
        if (!cleanName) continue;
        const catType = cat.type === 'income' ? 'income' : 'expense';
        const baseValues = {
          name: cleanName,
          type: catType,
          icon: cat.icon ?? null,
          color: cat.color ?? null,
          position: Number.isInteger(cat.position) ? cat.position : 0,
        };
        if (existing) {
          await patch('categories', cat.id, baseValues);
          types.set(cleanName, cat.id);
          pendingParents.push([cat.id, cat.parentId ?? null]);
        } else if (!types.has(cleanName)) {
          const id = await insert('categories', {
            id: normalizeId(cat.id, uuid),
            ledger_id,
            ...baseValues,
            parent_id: null,
          });
          types.set(cleanName, id);
          if (cat.parentId) pendingParents.push([id, cat.parentId]);
        }
      }
      // Second pass: link parent_id after all category IDs exist.
      const removedSet = new Set(removedCategoryIds);
      for (const [catId, parentId] of pendingParents) {
        const validParent = parentId && parentId !== catId && !removedSet.has(parentId) ? parentId : null;
        await patch('categories', catId, { parent_id: validParent });
      }
    }

    const merchants =
      entries.changed.length || p.merchants !== old?.merchants
        ? await nameMap('merchants', ledger_id)
        : null;

    async function ensureAccountId(name) {
      if (!name) return null;
      if (accounts.has(name)) return accounts.get(name);
      const id = await insert('accounts', {
        ledger_id,
        name,
        type: 'bank',
        currency,
        opening_minor: 0,
        position: accounts.size,
      });
      accounts.set(name, id);
      return id;
    }

    async function ensureCategoryId(name, type = 'expense') {
      if (!name) return null;
      if (types.has(name)) return types.get(name);
      const id = await insert('categories', {
        ledger_id,
        name,
        type,
        position: types.size,
      });
      types.set(name, id);
      return id;
    }

    async function ensureMerchantId(name, lastAccountId, lastCategoryId) {
      const clean = (name || '').trim();
      if (!clean) return null;
      if (merchants.has(clean)) {
        const id = merchants.get(clean);
        if (lastAccountId || lastCategoryId) {
          const patchValues = {};
          if (lastAccountId) patchValues.last_account_id = lastAccountId;
          if (lastCategoryId) patchValues.last_category_id = lastCategoryId;
          await patch('merchants', id, patchValues);
        }
        return id;
      }
      const id = await insert('merchants', {
        ledger_id,
        name: clean,
        last_account_id: lastAccountId ?? null,
        last_category_id: lastCategoryId ?? null,
      });
      merchants.set(clean, id);
      return id;
    }

    if (p.merchants && p.merchants !== old?.merchants) {
      for (const m of p.merchants) {
        if (!m?.name) continue;
        const lastAccountId = m.lastAccount ? await ensureAccountId(m.lastAccount) : null;
        const lastCategoryId = m.lastCategory ? await ensureCategoryId(m.lastCategory) : null;
        await ensureMerchantId(m.name, lastAccountId, lastCategoryId);
      }
    }

    const tags =
      entries.changed.length || p.tags !== old?.tags ? await nameMap('tags', ledger_id) : null;

    async function ensureTagId(name) {
      const clean = (name || '').trim();
      if (!clean) return null;
      if (tags.has(clean)) return tags.get(clean);
      const id = await insert('tags', { ledger_id, name: clean });
      tags.set(clean, id);
      return id;
    }

    if (p.tags && p.tags !== old?.tags) {
      for (const t of p.tags) {
        await ensureTagId(typeof t === 'string' ? t : t?.name);
      }
    }

    // Persist recurring rules before entries so entries.recurring_rule_id FK always exists.
    const recurringRuleIds = new Set();
    if (p.recurringRules !== old?.recurringRules) {
      const ruleDiff = changedRows(old?.recurringRules ?? [], p.recurringRules ?? []);
      for (const id of ruleDiff.removed) {
        await patch('recurring_rules', id, { deleted_at: Date.now() });
      }
      for (const [r, existing] of ruleDiff.changed) {
        const isIncome = r.type === 'income' || !!r.income;
        const accountId =
          r.accountId || (r.account && accounts ? await ensureAccountId(r.account) : null);
        const categoryId =
          r.categoryId ||
          (r.category && types
            ? await ensureCategoryId(r.category, isIncome ? 'income' : 'expense')
            : null);
        const ruleId = normalizeId(r.id, uuid);
        const values = {
          name: (r.name || '').trim() || 'Untitled',
          type: isIncome ? 'income' : 'expense',
          currency: (r.currency || currency).toUpperCase(),
          amount_minor: r.amount,
          frequency: r.frequency === 'once' ? 'monthly' : r.frequency || 'monthly',
          interval_count: Math.max(1, Number.parseInt(r.intervalCount, 10) || 1),
          date: r.date,
          end_date: r.endDate || null,
          account_id: accountId,
          category_id: categoryId,
          day_of_month: Number.isInteger(r.dayOfMonth) ? r.dayOfMonth : null,
          last_day_of_month: Number(!!r.lastDayOfMonth),
          active: r.active === false || r.active === 0 ? 0 : 1,
        };
        if (existing) await patch('recurring_rules', ruleId, values);
        else await insert('recurring_rules', { id: ruleId, ledger_id, ...values });
        recurringRuleIds.add(ruleId);
      }
    }
    for (const r of p.recurringRules ?? []) {
      if (r?.id) recurringRuleIds.add(r.id);
    }

    for (const id of entries.removed) {
      await patch('entries', id, { deleted_at: Date.now() });
    }

    for (const [e, existing] of entries.changed) {
      if (
        !validDate(e.date) ||
        !Number.isSafeInteger(e.amount) ||
        !Number.isSafeInteger(e.timestamp)
      ) {
        throw new Error('Invalid entry');
      }
      const entryKind = e.category === 'Income' || e.type === 'income' ? 'income' : 'expense';
      const accountId = await ensureAccountId(e.account);
      const categoryId = await ensureCategoryId(e.category, entryKind);
      const merchantId = e.merchant
        ? await ensureMerchantId(e.merchant, accountId, entryKind === 'expense' ? categoryId : null)
        : null;
      const recurringRuleId =
        e.recurringRuleId && recurringRuleIds.has(e.recurringRuleId) ? e.recurringRuleId : null;
      const values = {
        type: entryKind,
        amount_minor: e.amount,
        currency: e.currency ?? currency,
        fx_rate_to_main: e.fxRate ?? '1',
        amount_main_minor: e.mainAmount ?? e.amount,
        main_currency: currency,
        date: e.date,
        time: e.timestamp,
        local_minute: e.time,
        account_id: accountId,
        category_id: categoryId,
        merchant_id: merchantId,
        note: e.note ?? '',
        split_info: e.splitInfo ? JSON.stringify(e.splitInfo) : null,
        fee_minor: e.feeMinor ?? 0,
        recurring_rule_id: recurringRuleId,
        source: e.source ?? 'typed',
      };
      if (existing) await patch('entries', e.id, values);
      else {
        await insert('entries', {
          id: e.id,
          ledger_id,
          ...values,
          created_at: e.createdAt ?? e.timestamp,
        });
      }

      if (Array.isArray(e.tags)) {
        const existingLinks = await db.getAllAsync(
          `SELECT id, tag_id FROM entry_tags WHERE entry_id=? AND ${live}`,
          [e.id],
        );
        const wantedIds = new Set();
        for (const tagName of e.tags) {
          const tagId = await ensureTagId(tagName);
          if (!tagId) continue;
          wantedIds.add(tagId);
          if (!existingLinks.some((link) => link.tag_id === tagId)) {
            await insert('entry_tags', { ledger_id, entry_id: e.id, tag_id: tagId });
          }
        }
        for (const link of existingLinks) {
          if (!wantedIds.has(link.tag_id)) {
            await patch('entry_tags', link.id, { deleted_at: Date.now() });
          }
        }
      }

      if (e.attachment?.uri) {
        const priorAtt = await db.getFirstAsync(
          `SELECT id FROM attachments WHERE entry_id=? AND ${live}`,
          [e.id],
        );
        if (!priorAtt) {
          await insert('attachments', {
            ledger_id,
            entry_id: e.id,
            uri: e.attachment.uri,
            mime_type: e.attachment.mimeType || 'application/octet-stream',
            size_bytes: e.attachment.sizeBytes ?? null,
          });
        }
      }
    }

    if (p.limits !== old?.limits) {
      for (const [i, name] of categories.entries()) {
        const category_id = types.get(name);
        if (!category_id || old?.limits[i] === p.limits[i]) continue;
        const prior = await db.getFirstAsync(
          `SELECT id FROM budgets WHERE ledger_id=? AND category_id=? AND period='monthly' AND ${live}`,
          [ledger_id, category_id],
        );
        if (prior) await patch('budgets', prior.id, { limit_minor: p.limits[i] });
        else {
          await insert('budgets', {
            ledger_id,
            category_id,
            limit_minor: p.limits[i],
            currency,
            period: 'monthly',
          });
        }
      }
    }

    const bills = changedRows(old?.bills ?? [], p.bills);
    for (const id of bills.removed) {
      await patch('recurring_rules', id, { deleted_at: Date.now() });
    }
    for (const [b, existing] of bills.changed) {
      const values = {
        name: b.name,
        date: b.date,
        type: b.income ? 'income' : 'expense',
        currency: b.currency ?? currency,
        amount_minor: b.amount,
      };
      if (existing) await patch('recurring_rules', b.id, values);
      else await insert('recurring_rules', { ledger_id, id: b.id, ...values, frequency: 'once' });
    }

    if (p.transfers !== old?.transfers) {
      const transferDiff = changedRows(old?.transfers ?? [], p.transfers ?? []);
      for (const id of transferDiff.removed) {
        await patch('transfers', id, { deleted_at: Date.now() });
      }
      for (const [t, existing] of transferDiff.changed) {
        const fromId = t.fromAccountId || (accounts ? await ensureAccountId(t.fromAccount) : null);
        const toId = t.toAccountId || (accounts ? await ensureAccountId(t.toAccount) : null);
        const values = {
          from_account_id: fromId,
          to_account_id: toId,
          from_minor: t.fromMinor,
          from_currency: (t.fromCurrency || currency).toUpperCase(),
          to_minor: t.toMinor,
          to_currency: (t.toCurrency || currency).toUpperCase(),
          fee_minor: Number.isSafeInteger(t.feeMinor) ? t.feeMinor : 0,
          date: t.date,
        };
        if (existing) await patch('transfers', t.id, values);
        else {
          await insert('transfers', {
            id: normalizeId(t.id, uuid),
            ledger_id,
            ...values,
            created_at: t.createdAt ?? Date.now(),
          });
        }
      }
    }

    // People & Debts (saved after entries so debt.entry_id FK exists).
    const peopleIdByName = new Map();
    const existingPeopleRows = await db.getAllAsync(
      `SELECT id, name FROM people WHERE ledger_id=? AND ${live}`,
      [ledger_id],
    );
    for (const row of existingPeopleRows) {
      peopleIdByName.set(row.name.toLowerCase(), row.id);
    }
    if (p.people !== old?.people) {
      const peopleDiff = changedRows(old?.people ?? [], p.people ?? []);
      for (const id of peopleDiff.removed) {
        await patch('people', id, { deleted_at: Date.now() });
      }
      for (const [person, existing] of peopleDiff.changed) {
        const personId = normalizeId(person.id, uuid);
        const cleanName = (person.name || '').trim() || 'Unknown';
        const values = { name: cleanName, note: person.note ?? '' };
        if (existing) await patch('people', personId, values);
        else await insert('people', { id: personId, ledger_id, ...values });
        peopleIdByName.set(cleanName.toLowerCase(), personId);
      }
    }
    if (p.debts !== old?.debts) {
      const debtDiff = changedRows(old?.debts ?? [], p.debts ?? []);
      for (const id of debtDiff.removed) {
        await patch('debts', id, { deleted_at: Date.now() });
      }
      for (const [d, existing] of debtDiff.changed) {
        const debtId = normalizeId(d.id, uuid);
        let personId = d.personId;
        if (personId) {
          const check = await db.getFirstAsync(
            `SELECT id FROM people WHERE id=? AND ${live}`,
            [personId],
          );
          if (!check) personId = null;
        }
        if (!personId && d.personName) {
          const keyName = d.personName.trim().toLowerCase();
          if (peopleIdByName.has(keyName)) {
            personId = peopleIdByName.get(keyName);
          } else {
            personId = await insert('people', {
              ledger_id,
              name: d.personName.trim(),
              note: '',
            });
            peopleIdByName.set(keyName, personId);
          }
        }
        if (!personId) continue;
        let entryId = null;
        if (d.entryId) {
          const entryCheck = await db.getFirstAsync(
            `SELECT id FROM entries WHERE id=? AND ${live}`,
            [d.entryId],
          );
          if (entryCheck) entryId = d.entryId;
        }
        const values = {
          person_id: personId,
          entry_id: entryId,
          currency: (d.currency || currency).toUpperCase(),
          amount_minor: d.amount,
          direction: d.direction === 'owe' ? 'owe' : 'owed',
          due_date: d.dueDate || null,
          settled_at: Number.isSafeInteger(d.settledAt) ? d.settledAt : null,
          note: d.note ?? '',
        };
        if (existing) await patch('debts', debtId, values);
        else await insert('debts', { id: debtId, ledger_id, ...values });
      }
    }

    // Installment plans & payments (create 0-minor anchor entry if no purchase entry is linked).
    if (p.installmentPlans !== old?.installmentPlans) {
      const planDiff = changedRows(old?.installmentPlans ?? [], p.installmentPlans ?? []);
      for (const id of planDiff.removed) {
        await patch('installment_plans', id, { deleted_at: Date.now() });
      }
      for (const [plan, existing] of planDiff.changed) {
        const planId = normalizeId(plan.id, uuid);
        let entryId = plan.entryId || null;
        if (entryId) {
          const check = await db.getFirstAsync(`SELECT id FROM entries WHERE id=?`, [entryId]);
          if (!check) entryId = null;
        }
        if (!entryId) {
          entryId = await insert('entries', {
            ledger_id,
            type: 'expense',
            amount_minor: 0,
            currency: (plan.currency || currency).toUpperCase(),
            fx_rate_to_main: '1',
            amount_main_minor: 0,
            main_currency: currency,
            date: plan.startDate,
            time: Date.now(),
            local_minute: 540,
            note: '[EMI_PLAN]',
            source: 'typed',
          });
        }
        const values = {
          entry_id: entryId,
          name: (plan.name || '').trim() || 'Installment plan',
          total_minor: plan.totalMinor,
          currency: (plan.currency || currency).toUpperCase(),
          payment_count: Math.max(1, Math.floor(plan.paymentCount || 1)),
          start_date: plan.startDate,
        };
        if (existing) await patch('installment_plans', planId, values);
        else await insert('installment_plans', { id: planId, ledger_id, ...values });
      }
    }
    if (p.installmentPayments !== old?.installmentPayments) {
      const payDiff = changedRows(old?.installmentPayments ?? [], p.installmentPayments ?? []);
      for (const id of payDiff.removed) {
        await patch('installment_payments', id, { deleted_at: Date.now() });
      }
      for (const [pay, existing] of payDiff.changed) {
        const payId = normalizeId(pay.id, uuid);
        const planCheck = await db.getFirstAsync(
          `SELECT id FROM installment_plans WHERE id=? AND ${live}`,
          [pay.planId],
        );
        if (!planCheck) continue;
        let entryId = null;
        if (pay.entryId) {
          const entryCheck = await db.getFirstAsync(
            `SELECT id FROM entries WHERE id=? AND ${live}`,
            [pay.entryId],
          );
          if (entryCheck) entryId = pay.entryId;
        }
        const values = {
          plan_id: pay.planId,
          entry_id: entryId,
          date: pay.date,
          amount_minor: pay.amount,
          currency: (pay.currency || currency).toUpperCase(),
          paid_at: Number.isSafeInteger(pay.paidAt) ? pay.paidAt : null,
        };
        if (existing) await patch('installment_payments', payId, values);
        else await insert('installment_payments', { id: payId, ledger_id, ...values });
      }
    }

    // Tombstone removed accounts & categories AFTER entries/merchants/subcategories are reassigned.
    for (const id of removedAccountIds) {
      await patch('accounts', id, { deleted_at: Date.now() });
    }
    for (const id of removedCategoryIds) {
      await patch('categories', id, { deleted_at: Date.now() });
    }

    if (p.goal !== old?.goal && (p.goal || old?.goal)) {
      const g = p.goal;
      const prior = await db.getFirstAsync(`SELECT id FROM goals WHERE ledger_id=? AND ${live}`, [
        ledger_id,
      ]);
      if (!g) {
        if (prior) await patch('goals', prior.id, { deleted_at: Date.now() });
        return;
      }
      const linkedAccountId =
        g.accountId || (g.account && accounts ? accounts.get(g.account) ?? null : null);
      const data = {
        name: g.name,
        account_id: linkedAccountId,
        currency,
        target_minor: g.target,
        monthly_minor: g.monthly,
        start_date: g.start,
        deadline: g.deadline || null,
        auto_save: Number(!!g.auto),
        next_date: g.next ?? null,
        locked: Number(!!g.locked),
      };
      const goal_id = prior?.id ?? (await insert('goals', { ledger_id, ...data }));
      if (prior) await patch('goals', prior.id, data);
      for (let position = old?.goal?.moves.length ?? 0; position < g.moves.length; position++) {
        const m = g.moves[position];
        await insert('goal_moves', {
          ledger_id,
          goal_id,
          currency: m.currency ?? currency,
          position,
          amount_minor: m.amount,
          date: m.date,
          planned: Number(!!m.planned),
        });
      }
    }
  }

  async function readBook() {
    const profiles = {};
    const active = await db.getFirstAsync(
      `SELECT value FROM app_meta WHERE key='active' AND ${live}`,
    );
    const ledgers = await db.getAllAsync(`SELECT * FROM ledgers WHERE ${live}`);
    for (const l of ledgers) {
      const rows = (sql) => db.getAllAsync(sql, [l.id]);
      const accounts = await rows(
        `SELECT id, name, type, currency, opening_minor AS opening, archived, position
         FROM accounts WHERE ledger_id=? AND ${live} ORDER BY position, name`,
      );
      const allCategories = await rows(
        `SELECT id, name, type, parent_id AS parentId, icon, color, position
         FROM categories WHERE ledger_id=? AND ${live} ORDER BY position, name`,
      );
      const merchants = await rows(
        `SELECT m.id, m.name, a.name AS lastAccount, c.name AS lastCategory, m.updated_at AS lastUsed
         FROM merchants m
         LEFT JOIN accounts a ON a.id=m.last_account_id AND a.deleted_at IS NULL
         LEFT JOIN categories c ON c.id=m.last_category_id AND c.deleted_at IS NULL
         WHERE m.ledger_id=? AND m.deleted_at IS NULL
         ORDER BY m.updated_at DESC`,
      );
      const tags = await rows(
        `SELECT id, name, color FROM tags WHERE ledger_id=? AND ${live} ORDER BY name`,
      );
      const tagLinks = await rows(
        `SELECT et.entry_id AS entryId, t.name
         FROM entry_tags et JOIN tags t ON t.id=et.tag_id
         WHERE et.ledger_id=? AND et.deleted_at IS NULL AND t.deleted_at IS NULL`,
      );
      const tagsByEntry = new Map();
      for (const link of tagLinks) {
        if (!tagsByEntry.has(link.entryId)) tagsByEntry.set(link.entryId, []);
        tagsByEntry.get(link.entryId).push(link.name);
      }
      const attachments = await rows(
        `SELECT entry_id AS entryId, uri, mime_type AS mimeType, size_bytes AS sizeBytes
         FROM attachments WHERE ledger_id=? AND ${live}`,
      );
      const attByEntry = new Map(attachments.map((a) => [a.entryId, a]));
      const limits = await rows(
        `SELECT c.name, b.limit_minor FROM budgets b JOIN categories c ON b.category_id=c.id
         WHERE b.ledger_id=? AND b.period='monthly' AND b.deleted_at IS NULL AND c.deleted_at IS NULL`,
      );
      const entries = await rows(
        `SELECT e.id, e.amount_minor AS amount, e.currency, e.source, e.time AS timestamp,
                e.local_minute AS time, e.date, e.note, a.name AS account,
                e.account_id AS accountId, e.category_id AS categoryId, e.transfer_id AS transferId,
                m.name AS merchant,
                CASE WHEN e.type='income' THEN 'Income' ELSE c.name END AS category,
                e.created_at AS createdAt, e.fx_rate_to_main AS fxRate,
                e.amount_main_minor AS mainAmount, e.fee_minor AS feeMinor,
                e.recurring_rule_id AS recurringRuleId,
                e.split_info AS splitInfo
         FROM entries e
         LEFT JOIN accounts a ON a.id=e.account_id
         LEFT JOIN categories c ON c.id=e.category_id
         LEFT JOIN merchants m ON m.id=e.merchant_id
         WHERE e.ledger_id=? AND e.deleted_at IS NULL AND NOT (e.note='[EMI_PLAN]' AND e.amount_minor=0)
         ORDER BY e.date DESC, e.time DESC`,
      );
      const transfers = await rows(
        `SELECT t.id, t.from_account_id AS fromAccountId, af.name AS fromAccount,
                t.to_account_id AS toAccountId, at.name AS toAccount,
                t.from_minor AS fromMinor, t.from_currency AS fromCurrency,
                t.to_minor AS toMinor, t.to_currency AS toCurrency,
                t.fee_minor AS feeMinor, t.date, t.created_at AS createdAt
         FROM transfers t
         LEFT JOIN accounts af ON af.id=t.from_account_id
         LEFT JOIN accounts at ON at.id=t.to_account_id
         WHERE t.ledger_id=? AND t.deleted_at IS NULL
         ORDER BY t.date DESC, t.created_at DESC`,
      );
      const bills = await rows(
        `SELECT id, name, date, amount_minor AS amount, currency, type='income' AS income
         FROM recurring_rules
         WHERE ledger_id=? AND frequency='once' AND deleted_at IS NULL`,
      );
      const recurringRules = await rows(
        `SELECT r.id, r.name, r.type, r.type='income' AS income, r.currency,
                r.amount_minor AS amount, r.frequency, r.interval_count AS intervalCount,
                r.date, r.end_date AS endDate, r.account_id AS accountId, a.name AS account,
                r.category_id AS categoryId, c.name AS category,
                r.day_of_month AS dayOfMonth, r.last_day_of_month AS lastDayOfMonth,
                r.active
         FROM recurring_rules r
         LEFT JOIN accounts a ON a.id=r.account_id AND a.deleted_at IS NULL
         LEFT JOIN categories c ON c.id=r.category_id AND c.deleted_at IS NULL
         WHERE r.ledger_id=? AND r.frequency!='once' AND r.deleted_at IS NULL
         ORDER BY r.date ASC, r.name ASC`,
      );
      const people = await rows(
        `SELECT id, name, note FROM people WHERE ledger_id=? AND ${live} ORDER BY name ASC`,
      );
      const debts = await rows(
        `SELECT d.id, d.person_id AS personId, p.name AS personName, d.entry_id AS entryId,
                d.currency, d.amount_minor AS amount, d.direction, d.due_date AS dueDate,
                d.settled_at AS settledAt, d.note
         FROM debts d
         LEFT JOIN people p ON p.id=d.person_id
         WHERE d.ledger_id=? AND d.deleted_at IS NULL
         ORDER BY d.due_date ASC`,
      );
      const installmentPlans = await rows(
        `SELECT id, entry_id AS entryId, name, total_minor AS totalMinor, currency,
                payment_count AS paymentCount, start_date AS startDate
         FROM installment_plans
         WHERE ledger_id=? AND deleted_at IS NULL
         ORDER BY start_date DESC, name ASC`,
      );
      const installmentPayments = await rows(
        `SELECT id, plan_id AS planId, entry_id AS entryId, date,
                amount_minor AS amount, currency, paid_at AS paidAt
         FROM installment_payments
         WHERE ledger_id=? AND deleted_at IS NULL
         ORDER BY date ASC`,
      );
      const [g] = await rows(
        `SELECT g.*, a.name AS account_name
         FROM goals g
         LEFT JOIN accounts a ON a.id=g.account_id AND a.deleted_at IS NULL
         WHERE g.ledger_id=? AND g.deleted_at IS NULL`,
      );
      const goal = g
        ? {
            name: g.name,
            target: g.target_minor,
            monthly: g.monthly_minor,
            currency: g.currency,
            start: g.start_date,
            deadline: g.deadline ?? null,
            accountId: g.account_id ?? null,
            account: g.account_name ?? null,
            auto: !!g.auto_save,
            locked: !!g.locked,
            next: g.next_date,
            moves: await db.getAllAsync(
              `SELECT amount_minor AS amount, currency, date, planned
               FROM goal_moves
               WHERE goal_id=? AND deleted_at IS NULL
               ORDER BY position`,
              [g.id],
            ),
          }
        : null;
      const budgetMeta = await db.getFirstAsync(
        `SELECT value FROM app_meta WHERE key=? AND ${live}`,
        [`budget_config_${l.id}`],
      );
      let budgetConfig = null;
      if (budgetMeta?.value) {
        try {
          budgetConfig = JSON.parse(budgetMeta.value);
        } catch {
          budgetConfig = null;
        }
      }
      const estMeta = await db.getFirstAsync(
        `SELECT value FROM app_meta WHERE key=? AND ${live}`,
        [`fx_estimated_${l.id}`],
      );
      let estimatedSet = new Set();
      if (estMeta?.value) {
        try {
          estimatedSet = new Set(JSON.parse(estMeta.value));
        } catch {
          estimatedSet = new Set();
        }
      }
      profiles[l.local_key] = {
        id: l.id,
        name: l.name,
        currency: l.main_currency,
        demo: !!l.demo,
        dismissed: l.dismissed,
        budgetConfig,
        opening: accounts.filter((a) => !a.archived).reduce((sum, a) => sum + a.opening, 0),
        accounts,
        categories: allCategories,
        merchants,
        tags: tags.map((t) => t.name),
        transfers,
        people,
        debts,
        installmentPlans,
        installmentPayments,
        entries: entries.map((e) => ({
          ...e,
          merchant: e.merchant || undefined,
          tags: tagsByEntry.get(e.id),
          attachment: attByEntry.get(e.id),
          isAdjustment: e.note === 'Balance adjustment' || undefined,
          fxEstimated: estimatedSet.has(e.id) || undefined,
          splitInfo: e.splitInfo ? JSON.parse(e.splitInfo) : undefined,
        })),
        bills,
        recurringRules: recurringRules.map((r) => ({
          ...r,
          income: !!r.income,
          lastDayOfMonth: !!r.lastDayOfMonth,
          active: !!r.active,
        })),
        goal,
        limits: categories.map((name) => limits.find((b) => b.name === name)?.limit_minor ?? 0),
      };
    }
    if (active?.value && !profiles[active.value]) {
      throw new Error('Unknown current ledger');
    }
    return { active: active?.value ?? null, profiles };
  }

  async function load(legacy) {
    await db.execAsync('PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;');
    let migrated = false;
    const book = await transact(async () => {
      const versionRow = await db.getFirstAsync('PRAGMA user_version');
      const userVersion = versionRow?.user_version ?? 0;
      if (userVersion === 0) {
        migrated = true;
        const raw = legacy ? await legacy() : null;
        const data = raw ? JSON.parse(raw) : { profiles: {}, active: null };
        if (
          !data.profiles ||
          Array.isArray(data.profiles) ||
          typeof data.profiles !== 'object' ||
          (data.active && !Object.hasOwn(data.profiles, data.active))
        ) {
          throw new Error('Invalid saved data');
        }
        await db.execAsync(schema);
        for (const [key, p] of Object.entries(data.profiles)) {
          await saveProfile(key, prepareProfile(p, uuid));
        }
        if (!data.profiles.personal) {
          await saveProfile('personal', prepareProfile(createProfile('Personal', 0, 0), uuid));
        }
        await setActive(data.active ?? null);
        await db.execAsync('PRAGMA user_version=1');
      } else if (userVersion !== 1) {
        throw new Error('Unknown database version');
      }
      return readBook();
    }, false);
    if (migrated && onPersist) await onPersist(db);
    snapshot = book;
    return book;
  }

  function save(book) {
    return transact(async () => {
      if (!snapshot) throw new Error('Load the ledger before saving');
      for (const [key, p] of Object.entries(book.profiles)) {
        if (p !== snapshot.profiles[key]) {
          await saveProfile(key, p, snapshot.profiles[key]);
        }
      }
      if (book.active !== snapshot.active) await setActive(book.active);
    }, true).then(() => {
      snapshot = book;
    });
  }

  async function remove(table, id) {
    if (!allowedRemoveTables.has(table)) {
      throw new Error('Unsupported record type');
    }
    await transact(async () => {
      const ts = Date.now();
      await db.runAsync(`UPDATE ${table} SET deleted_at=? WHERE id=? AND ${live}`, [ts, id]);
    }, true);
    snapshot = null;
  }

  async function insertRow(table, values) {
    if (!allowedReadTables.has(table)) throw new Error('Unsupported table');
    let id;
    await transact(async () => {
      id = await insert(table, values);
    }, true);
    return id;
  }

  async function listRows(table, ledgerId) {
    if (!allowedReadTables.has(table)) throw new Error('Unsupported table');
    if (['app_meta', 'ledgers'].includes(table)) {
      return db.getAllAsync(`SELECT * FROM ${table} WHERE ${live}`);
    }
    return db.getAllAsync(`SELECT * FROM ${table} WHERE ledger_id=? AND ${live}`, [ledgerId]);
  }

  async function getMeta(key) {
    const row = await db.getFirstAsync(`SELECT value FROM app_meta WHERE key=? AND ${live}`, [key]);
    return row?.value ?? null;
  }

  async function setMeta(key, value) {
    await transact(async () => {
      await db.runAsync(
        `INSERT INTO app_meta(id,key,value) VALUES (?,?,?)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=MAX(updated_at+1,?), dirty=1`,
        [uuid(), key, value ?? null, Date.now()],
      );
    }, true);
  }

  async function getSchemaInfo() {
    const tables = await db.getAllAsync(
      "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
    );
    return { tables: tables.map((r) => r.name) };
  }

  return { load, save, remove, insertRow, listRows, getMeta, setMeta, getSchemaInfo, readBook };
}
