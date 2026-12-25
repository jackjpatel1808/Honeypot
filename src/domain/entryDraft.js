import { dateOf, validDate } from '../money.js';
import {
  convertMinorAmount,
  formatCurrencyAmount,
  getCurrencyMeta,
} from './currency.js';

export const commonCurrencies = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'AED', symbol: 'AED', name: 'UAE Dirham' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
];

export const entrySources = ['typed', 'voice', 'receipt', 'notification', 'bank', 'import'];

export const iconOptions = [
  'Food',
  'Travel',
  'Shopping',
  'Bills',
  'Other',
  'Income',
  'Receipt',
  'Flag',
  'Case',
  'Goal',
  'Spark',
];

export const repeatOptions = [
  { value: 'none', label: 'No repeat' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

export function formatAmount(minor, currency = 'INR') {
  return formatCurrencyAmount(minor, currency);
}

export function currencySymbol(currency = 'INR') {
  return getCurrencyMeta(currency).symbol;
}

export function computeSplitShare(totalMinor, peopleCount = 2) {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 0) {
    throw new Error('Split total must be a non-negative integer in minor units');
  }
  const count = Math.max(2, Math.floor(peopleCount));
  const baseShare = Math.floor(totalMinor / count);
  const remainder = totalMinor - baseShare * count;
  // User absorbs remainder paise/cents so integer shares always sum exactly to totalMinor.
  const yourShareMinor = baseShare + remainder;
  const otherShareMinor = totalMinor - yourShareMinor;
  return { count, baseShare, yourShareMinor, otherShareMinor };
}

export function createEntryDraft(overrides = {}) {
  const now = new Date();
  const today =
    overrides.date ??
    [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-');
  const localMinute =
    overrides.localMinute ?? now.getHours() * 60 + now.getMinutes();

  const source = entrySources.includes(overrides.source) ? overrides.source : 'typed';
  const type = overrides.type === 'income' ? 'income' : 'expense';
  const currency =
    typeof overrides.currency === 'string' && /^[A-Z]{3}$/.test(overrides.currency)
      ? overrides.currency
      : 'INR';

  return {
    id: overrides.id ?? null,
    type,
    amountMinor: Number.isSafeInteger(overrides.amountMinor) ? overrides.amountMinor : 0,
    currency,
    fxRateToMain: overrides.fxRateToMain ?? '1',
    date: today,
    time: Number.isSafeInteger(overrides.time) ? overrides.time : now.getTime(),
    localMinute,
    merchant: typeof overrides.merchant === 'string' ? overrides.merchant : '',
    category: type === 'income' ? 'Income' : overrides.category || 'Food',
    account: overrides.account || 'Savings account',
    note: typeof overrides.note === 'string' ? overrides.note : '',
    icon: overrides.icon ?? null,
    tags: Array.isArray(overrides.tags) ? [...new Set(overrides.tags.filter(Boolean))] : [],
    splitInfo: overrides.splitInfo ?? null,
    repeat: overrides.repeat ?? 'none',
    attachment: overrides.attachment ?? null,
    feeMinor: Number.isSafeInteger(overrides.feeMinor) && overrides.feeMinor >= 0 ? overrides.feeMinor : 0,
    recurringRuleId: overrides.recurringRuleId ?? null,
    source,
  };
}

export function validateEntryDraft(draft, today) {
  const errors = [];
  if (!draft) return { ok: false, errors: ['Missing entry draft'] };
  if (!Number.isSafeInteger(draft.amountMinor) || draft.amountMinor <= 0) {
    errors.push('Enter an amount greater than zero.');
  }
  if (!/^[A-Z]{3}$/.test(draft.currency || '')) {
    errors.push('Choose a valid 3-letter currency code.');
  }
  if (!validDate(draft.date)) {
    errors.push('Enter a valid calendar date (YYYY-MM-DD).');
  } else if (today && draft.date > today) {
    errors.push('Entry date cannot be in the future.');
  }
  if (!Number.isInteger(draft.localMinute) || draft.localMinute < 0 || draft.localMinute > 1439) {
    errors.push('Invalid entry time.');
  }
  if (!entrySources.includes(draft.source)) {
    errors.push('Invalid entry source.');
  }
  if (!Number.isSafeInteger(draft.feeMinor) || draft.feeMinor < 0) {
    errors.push('Fee must be a non-negative integer.');
  }
  return { ok: errors.length === 0, errors };
}

// Single shared conversion path used by typed, voice, receipt, notification, bank, and import flows.
export function draftToEntry(draft, { id, existing = null, mainCurrency = 'INR', nowMs = Date.now() }) {
  const validation = validateEntryDraft(draft);
  if (!validation.ok) {
    throw new Error(validation.errors[0]);
  }
  const resolvedId = existing?.id || draft.id || id;
  if (!resolvedId) throw new Error('Entry id is required');

  const isIncome = draft.type === 'income';
  const entryDate = dateOf(draft.date);
  entryDate.setHours(0, draft.localMinute, 0, 0);

  const mainAmount = convertMinorAmount(
    draft.amountMinor,
    draft.currency,
    mainCurrency,
    draft.fxRateToMain || '1',
  );

  const cleanMerchant = draft.merchant.trim();
  const cleanNote = draft.note.trim();

  return {
    id: resolvedId,
    timestamp: existing?.timestamp ?? draft.time ?? nowMs,
    createdAt: existing?.createdAt ?? nowMs,
    date: draft.date,
    time: existing?.time ?? draft.localMinute,
    amount: draft.amountMinor,
    currency: draft.currency,
    fxRate: draft.fxRateToMain || '1',
    fxEstimated: draft.fxEstimated ? true : undefined,
    mainAmount,
    mainCurrency,
    category: isIncome ? 'Income' : draft.category || 'Other',
    merchant: cleanMerchant || undefined,
    account: draft.account || null,
    note: cleanNote || cleanMerchant || '',
    icon: draft.icon || undefined,
    tags: draft.tags.length ? [...draft.tags] : undefined,
    splitInfo: draft.splitInfo ?? undefined,
    repeat: draft.repeat && draft.repeat !== 'none' ? draft.repeat : undefined,
    attachment: draft.attachment ?? undefined,
    feeMinor: draft.feeMinor || 0,
    recurringRuleId: draft.recurringRuleId ?? undefined,
    source: existing?.source ?? draft.source,
  };
}

export function entryToDraft(entry) {
  const isIncome = entry.category === 'Income';
  return createEntryDraft({
    id: entry.id,
    type: isIncome ? 'income' : 'expense',
    amountMinor: entry.amount,
    currency: entry.currency || 'INR',
    fxRateToMain: entry.fxRate || '1',
    date: entry.date,
    time: entry.timestamp,
    localMinute: entry.time,
    merchant: entry.merchant || '',
    category: isIncome ? 'Income' : entry.category || 'Food',
    account: entry.account || 'Savings account',
    note: entry.note || '',
    icon: entry.icon ?? null,
    tags: entry.tags || [],
    splitInfo: entry.splitInfo ?? null,
    repeat: entry.repeat || 'none',
    attachment: entry.attachment ?? null,
    feeMinor: entry.feeMinor || 0,
    recurringRuleId: entry.recurringRuleId ?? null,
    source: entry.source || 'typed',
  });
}

export function getRecentMerchants(entries = [], savedMerchants = []) {
  const map = new Map();
  for (const m of savedMerchants) {
    if (m?.name) {
      map.set(m.name.toLowerCase(), {
        name: m.name,
        lastCategory: m.lastCategory || null,
        lastAccount: m.lastAccount || null,
        lastUsed: m.lastUsed || 0,
      });
    }
  }
  const sorted = [...entries].sort(
    (a, b) => b.date.localeCompare(a.date) || (b.timestamp ?? 0) - (a.timestamp ?? 0),
  );
  for (const e of sorted) {
    const name = (e.merchant || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const existing = map.get(key);
    const ts = e.timestamp ?? e.createdAt ?? 0;
    if (!existing || ts >= existing.lastUsed) {
      map.set(key, {
        name: existing?.name || name,
        lastCategory: e.category && e.category !== 'Income' ? e.category : existing?.lastCategory ?? null,
        lastAccount: e.account || existing?.lastAccount || null,
        lastUsed: ts,
      });
    }
  }
  return [...map.values()].sort((a, b) => b.lastUsed - a.lastUsed);
}

export function upsertMerchantMemory(savedMerchants = [], entry) {
  const name = (entry.merchant || '').trim();
  if (!name) return savedMerchants;
  const key = name.toLowerCase();
  const next = savedMerchants.filter((m) => m.name.toLowerCase() !== key);
  next.unshift({
    name,
    lastCategory:
      entry.category && entry.category !== 'Income' ? entry.category : null,
    lastAccount: entry.account || null,
    lastUsed: entry.timestamp ?? Date.now(),
  });
  return next;
}
