import { validDate } from '../money.js';

export const ACCOUNT_TYPES = [
  { value: 'cash', label: 'Cash', icon: 'Bills' },
  { value: 'bank', label: 'Bank', icon: 'Case' },
  { value: 'card', label: 'Card', icon: 'Receipt' },
  { value: 'upi', label: 'UPI / Wallet', icon: 'Spark' },
  { value: 'savings', label: 'Savings', icon: 'Goal' },
  { value: 'credit', label: 'Credit / Loan', icon: 'Flag' },
];

export const ACCOUNT_TYPE_SET = new Set(ACCOUNT_TYPES.map((t) => t.value));

export const CATEGORY_COLORS = [
  '#3067e1',
  '#1b8756',
  '#c43e3e',
  '#e07b2e',
  '#7c5ce0',
  '#1f8a9c',
  '#b85d8e',
  '#5c667a',
];

export function accountTypeMeta(type) {
  return ACCOUNT_TYPES.find((t) => t.value === type) || ACCOUNT_TYPES[1];
}

export function isAdjustmentEntry(entry) {
  return !!entry?.isAdjustment || entry?.note === 'Balance adjustment';
}

export function convertToMainMinor(amountMinor, currency, mainCurrency, fxRates = {}) {
  const value = Number.isSafeInteger(amountMinor) ? amountMinor : 0;
  const from = (currency || mainCurrency || 'INR').toUpperCase();
  const to = (mainCurrency || 'INR').toUpperCase();
  if (from === to) return { amountMinor: value, estimated: false, rate: 1 };

  const rawRate = fxRates[from];
  const rate = typeof rawRate === 'string' ? Number(rawRate) : rawRate;
  if (!Number.isFinite(rate) || rate <= 0) {
    return { amountMinor: value, estimated: true, rate: 1 };
  }

  // Adjust decimal places for JPY (0 decimals) vs standard 2-decimal currencies.
  const fromScale = from === 'JPY' ? 1 : 100;
  const toScale = to === 'JPY' ? 1 : 100;
  const converted = Math.round(((value / fromScale) * rate) * toScale);
  return { amountMinor: converted, estimated: false, rate };
}

export function deriveFxRatesFromTransfers(transfers = [], mainCurrency = 'INR') {
  const main = (mainCurrency || 'INR').toUpperCase();
  const rates = {};
  const sorted = [...transfers].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  for (const t of sorted) {
    const fromCur = (t.fromCurrency || '').toUpperCase();
    const toCur = (t.toCurrency || '').toUpperCase();
    if (!fromCur || !toCur || fromCur === toCur || !(t.fromMinor > 0) || !(t.toMinor > 0)) continue;
    const fromScale = fromCur === 'JPY' ? 1 : 100;
    const toScale = toCur === 'JPY' ? 1 : 100;
    if (toCur === main && !rates[fromCur]) {
      rates[fromCur] = (t.toMinor / toScale) / (t.fromMinor / fromScale);
    } else if (fromCur === main && !rates[toCur]) {
      rates[toCur] = (t.fromMinor / fromScale) / (t.toMinor / toScale);
    }
  }
  return rates;
}

function matchesAccount(account, entryAccountId, entryAccountName) {
  if (entryAccountId && account.id && entryAccountId === account.id) return true;
  if (entryAccountName && account.name && entryAccountName === account.name) return true;
  return false;
}

export function computeAccountBalance(account, entries = [], transfers = []) {
  const opening = Number.isSafeInteger(account.opening) ? account.opening : 0;
  let income = 0;
  let expenses = 0;
  let transfersIn = 0;
  let transfersOut = 0;
  let adjustments = 0;

  for (const e of entries) {
    if (e.transferId) continue;
    if (!matchesAccount(account, e.accountId, e.account)) continue;
    const amount = Number.isSafeInteger(e.amount) ? e.amount : 0;
    const fee = Number.isSafeInteger(e.feeMinor) ? e.feeMinor : 0;
    const isIncome = e.category === 'Income' || e.type === 'income';
    if (isAdjustmentEntry(e)) {
      adjustments += isIncome ? amount : -amount;
    } else if (isIncome) {
      income += amount;
    } else {
      expenses += amount + fee;
    }
  }

  for (const t of transfers) {
    const isFrom = matchesAccount(account, t.fromAccountId, t.fromAccount);
    const isTo = matchesAccount(account, t.toAccountId, t.toAccount);
    if (isFrom) {
      const outAmt = Number.isSafeInteger(t.fromMinor) ? t.fromMinor : 0;
      const fee = Number.isSafeInteger(t.feeMinor) ? t.feeMinor : 0;
      transfersOut += outAmt + fee;
    }
    if (isTo) {
      const inAmt = Number.isSafeInteger(t.toMinor) ? t.toMinor : 0;
      transfersIn += inAmt;
    }
  }

  const balance = opening + income - expenses + transfersIn - transfersOut + adjustments;
  return {
    accountId: account.id,
    name: account.name,
    type: account.type || 'bank',
    currency: (account.currency || 'INR').toUpperCase(),
    archived: !!account.archived,
    position: Number.isInteger(account.position) ? account.position : 0,
    opening,
    income,
    expenses,
    transfersIn,
    transfersOut,
    adjustments,
    balance,
  };
}

export function computeBalancesSummary(
  accounts = [],
  entries = [],
  transfers = [],
  mainCurrency = 'INR',
  fxRates = null,
) {
  const main = (mainCurrency || 'INR').toUpperCase();
  const effectiveRates = fxRates || deriveFxRatesFromTransfers(transfers, main);
  const sorted = [...accounts].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0) || (a.name || '').localeCompare(b.name || ''),
  );

  const active = [];
  const archived = [];
  let inAccountsMinor = 0;
  let oweMinor = 0;
  let hasEstimated = false;

  for (const acc of sorted) {
    const detail = computeAccountBalance(acc, entries, transfers);
    const conv = convertToMainMinor(detail.balance, detail.currency, main, effectiveRates);
    const row = {
      ...detail,
      balanceMainMinor: conv.amountMinor,
      estimatedFx: conv.estimated,
      fxRate: conv.rate,
    };
    if (detail.archived) {
      archived.push(row);
    } else {
      active.push(row);
      if (conv.estimated) hasEstimated = true;
      if (conv.amountMinor >= 0) {
        inAccountsMinor += conv.amountMinor;
      } else {
        oweMinor += Math.abs(conv.amountMinor);
      }
    }
  }

  return {
    mainCurrency: main,
    accounts: active,
    archivedAccounts: archived,
    inAccountsMinor,
    oweMinor,
    netMinor: inAccountsMinor - oweMinor,
    hasEstimated,
  };
}

export function buildAdjustmentEntry({
  id,
  account,
  targetBalanceMinor,
  currentBalanceMinor,
  date,
  nowMs = Date.now(),
  mainCurrency = 'INR',
}) {
  if (!Number.isSafeInteger(targetBalanceMinor) || !Number.isSafeInteger(currentBalanceMinor)) {
    throw new Error('Balance amounts must be integer minor units');
  }
  const delta = targetBalanceMinor - currentBalanceMinor;
  if (delta === 0) return null;

  const isIncrease = delta > 0;
  const amount = Math.abs(delta);
  const local = new Date(nowMs);
  const localMinute = local.getHours() * 60 + local.getMinutes();

  return {
    id,
    amount,
    currency: (account.currency || mainCurrency).toUpperCase(),
    fxRate: '1',
    mainAmount: amount,
    category: isIncrease ? 'Income' : 'Other',
    account: account.name,
    accountId: account.id,
    merchant: undefined,
    note: 'Balance adjustment',
    isAdjustment: true,
    date,
    time: localMinute,
    timestamp: nowMs,
    createdAt: nowMs,
    feeMinor: 0,
    source: 'typed',
  };
}

export function createTransferRecord({
  id,
  fromAccount,
  toAccount,
  fromMinor,
  toMinor,
  feeMinor = 0,
  date,
  nowMs = Date.now(),
}) {
  if (!fromAccount || !toAccount) throw new Error('Choose both accounts.');
  if (fromAccount.id === toAccount.id || fromAccount.name === toAccount.name) {
    throw new Error('Choose two different accounts.');
  }
  if (!Number.isSafeInteger(fromMinor) || fromMinor <= 0) {
    throw new Error('Enter a transfer amount.');
  }
  const fromCurrency = (fromAccount.currency || 'INR').toUpperCase();
  const toCurrency = (toAccount.currency || 'INR').toUpperCase();
  const finalToMinor = toMinor ?? (fromCurrency === toCurrency ? fromMinor : null);
  if (!Number.isSafeInteger(finalToMinor) || finalToMinor <= 0) {
    throw new Error('Enter the received amount for this cross-currency transfer.');
  }
  if (!Number.isSafeInteger(feeMinor) || feeMinor < 0) {
    throw new Error('Fee must be a non-negative integer.');
  }
  if (!validDate(date)) throw new Error('Enter a valid transfer date.');

  return {
    id,
    fromAccountId: fromAccount.id,
    fromAccount: fromAccount.name,
    toAccountId: toAccount.id,
    toAccount: toAccount.name,
    fromMinor,
    fromCurrency,
    toMinor: finalToMinor,
    toCurrency,
    feeMinor,
    date,
    createdAt: nowMs,
  };
}

export function reorderItems(items, fromIndex, toIndex) {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy.map((item, position) => ({ ...item, position }));
}

export function groupCategoriesByParent(categories = [], type = 'expense') {
  const filtered = categories
    .filter((c) => typeof c === 'object' && c.type === type)
    .sort(
      (a, b) => (a.position ?? 0) - (b.position ?? 0) || (a.name || '').localeCompare(b.name || ''),
    );
  const byId = new Set(filtered.map((c) => c.id));
  const topLevel = filtered.filter((c) => !c.parentId || !byId.has(c.parentId));
  return topLevel.map((parent) => ({
    ...parent,
    subcategories: filtered.filter((c) => c.parentId === parent.id),
  }));
}

export function mergeCategoryInState(state, sourceCat, targetCat) {
  if (!sourceCat || !targetCat || sourceCat.id === targetCat.id) {
    throw new Error('Choose two different categories to merge.');
  }
  if (sourceCat.type !== targetCat.type) {
    throw new Error('You can only merge categories of the same type.');
  }

  const nextCategories = (state.categories || [])
    .filter((c) => c.id !== sourceCat.id)
    .map((c) => (c.parentId === sourceCat.id ? { ...c, parentId: targetCat.id } : c));

  const nextEntries = (state.entries || []).map((e) => {
    const matches =
      (e.categoryId && e.categoryId === sourceCat.id) ||
      (e.category && e.category === sourceCat.name && sourceCat.type === 'expense');
    if (!matches) return e;
    return {
      ...e,
      category: sourceCat.type === 'income' ? 'Income' : targetCat.name,
      categoryId: targetCat.id,
    };
  });

  const nextMerchants = (state.merchants || []).map((m) =>
    m.lastCategory === sourceCat.name ? { ...m, lastCategory: targetCat.name } : m,
  );

  return {
    categories: nextCategories,
    entries: nextEntries,
    merchants: nextMerchants,
  };
}
