import { byDate, dateKey, dateOf, label, shift } from '../money.js';
import { computeBalancesSummary, convertToMainMinor, isAdjustmentEntry } from './ledger.js';

export function getPeriodBounds(today, period = 'week') {
  if (period === 'month') {
    const d = dateOf(today);
    const start = dateKey(new Date(d.getFullYear(), d.getMonth(), 1, 12, 0, 0));
    const end = dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12, 0, 0));
    const prevStart = dateKey(new Date(d.getFullYear(), d.getMonth() - 1, 1, 12, 0, 0));
    const prevEnd = dateKey(new Date(d.getFullYear(), d.getMonth(), 0, 12, 0, 0));
    return { period: 'month', start, end, prevStart, prevEnd };
  }

  // Monday-start week containing today.
  const d = dateOf(today);
  const dow = d.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  const start = shift(today, offsetToMonday);
  const end = shift(start, 6);
  const prevStart = shift(start, -7);
  const prevEnd = shift(start, -1);
  return { period: 'week', start, end, prevStart, prevEnd };
}

export function pctChange(current, previous) {
  if (!previous) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

export function formatPctChange(pct) {
  if (pct === null || pct === undefined) return 'New';
  if (pct === 0) return '0%';
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`;
}

function entryMainMinor(entry, mainCurrency, fxRates) {
  const raw = Number.isSafeInteger(entry.amount) ? entry.amount : 0;
  const fee = Number.isSafeInteger(entry.feeMinor) ? entry.feeMinor : 0;
  const isIncome = entry.category === 'Income' || entry.type === 'income';
  const total = isIncome ? raw : raw + fee;
  if ((entry.currency || mainCurrency).toUpperCase() === mainCurrency.toUpperCase()) {
    return total;
  }
  if (Number.isSafeInteger(entry.mainAmount) && fee === 0) {
    return entry.mainAmount;
  }
  return convertToMainMinor(total, entry.currency, mainCurrency, fxRates).amountMinor;
}

function sumPeriod(entries, start, end, mainCurrency, fxRates) {
  let inMinor = 0;
  let outMinor = 0;
  for (const e of entries) {
    if (e.transferId || isAdjustmentEntry(e)) continue;
    if (!e.date || e.date < start || e.date > end) continue;
    const isIncome = e.category === 'Income' || e.type === 'income';
    const amt = entryMainMinor(e, mainCurrency, fxRates);
    if (isIncome) inMinor += amt;
    else outMinor += amt;
  }
  return { inMinor, outMinor, netMinor: inMinor - outMinor };
}

export function computePeriodSummary(
  entries = [],
  today,
  period = 'week',
  mainCurrency = 'INR',
  fxRates = {},
) {
  const bounds = getPeriodBounds(today, period);
  const current = sumPeriod(entries, bounds.start, bounds.end, mainCurrency, fxRates);
  const prev = sumPeriod(entries, bounds.prevStart, bounds.prevEnd, mainCurrency, fxRates);

  return {
    ...bounds,
    ...current,
    prevInMinor: prev.inMinor,
    prevOutMinor: prev.outMinor,
    prevNetMinor: prev.netMinor,
    inChangePct: pctChange(current.inMinor, prev.inMinor),
    outChangePct: pctChange(current.outMinor, prev.outMinor),
    netChangePct: pctChange(current.netMinor, prev.netMinor),
  };
}

export function computeHomeCards({
  accounts = [],
  entries = [],
  transfers = [],
  bills = [],
  debts = [],
  today,
  mainCurrency = 'INR',
  fxRates = null,
}) {
  const bal = computeBalancesSummary(accounts, entries, transfers, mainCurrency, fxRates);

  const horizon = shift(today, 7);
  const upcomingBills = bills
    .filter((b) => !b.income && b.date >= today && b.date <= horizon)
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcomingTotalMinor = upcomingBills.reduce(
    (sum, b) => sum + (Number.isSafeInteger(b.amount) ? b.amount : 0),
    0,
  );

  const unpaidDebts = debts.filter((d) => !d.settledAt && d.direction === 'owe');
  const debtsTotalMinor = unpaidDebts.reduce(
    (sum, d) => sum + (Number.isSafeInteger(d.amount) ? d.amount : 0),
    0,
  );

  return {
    accounts: {
      totalMinor: bal.netMinor,
      inAccountsMinor: bal.inAccountsMinor,
      oweMinor: bal.oweMinor,
      count: bal.accounts.length,
    },
    upcoming: {
      totalMinor: upcomingTotalMinor,
      count: upcomingBills.length,
      nextBill: upcomingBills[0] || null,
    },
    debts: {
      totalMinor: debtsTotalMinor,
      count: unpaidDebts.length,
    },
  };
}

export function filterLogEntries(entries = [], filters = {}) {
  const {
    query = '',
    kind = 'All',
    account = '',
    category = '',
    tag = '',
    minMinor = null,
    maxMinor = null,
    fromDate = '',
    toDate = '',
  } = filters;

  const q = query.trim().toLowerCase();

  return entries
    .filter((e) => {
      const isIncome = e.category === 'Income' || e.type === 'income';
      if (kind === 'Spent' && isIncome) return false;
      if (kind === 'Income' && !isIncome) return false;
      if (fromDate && (!e.date || e.date < fromDate)) return false;
      if (toDate && (!e.date || e.date > toDate)) return false;
      if (account && (e.account || '') !== account) return false;
      if (category && (e.category || '') !== category) return false;
      if (tag && !(Array.isArray(e.tags) && e.tags.includes(tag))) return false;
      if (minMinor !== null && Number.isSafeInteger(minMinor) && e.amount < minMinor) return false;
      if (maxMinor !== null && Number.isSafeInteger(maxMinor) && e.amount > maxMinor) return false;

      if (q) {
        const haystack = [
          e.merchant,
          e.note,
          e.category,
          e.account,
          e.date,
          e.date ? label(e.date) : '',
          e.currency,
          String((e.amount || 0) / 100),
          ...(Array.isArray(e.tags) ? e.tags : []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort(byDate);
}

export function groupEntriesByDay(entries = [], mainCurrency = 'INR', fxRates = {}) {
  const sorted = [...entries].sort(byDate);
  const groups = new Map();

  for (const e of sorted) {
    const key = e.date || 'unknown';
    if (!groups.has(key)) {
      groups.set(key, { date: key, inMinor: 0, outMinor: 0, netMinor: 0, entries: [] });
    }
    const g = groups.get(key);
    g.entries.push(e);
    if (!e.transferId && !isAdjustmentEntry(e)) {
      const isIncome = e.category === 'Income' || e.type === 'income';
      const amt = entryMainMinor(e, mainCurrency, fxRates);
      if (isIncome) g.inMinor += amt;
      else g.outMinor += amt;
      g.netMinor = g.inMinor - g.outMinor;
    }
  }

  return [...groups.values()];
}

export function formatEntryTime(localMinute = 0) {
  const safe = Number.isInteger(localMinute) ? Math.max(0, Math.min(1439, localMinute)) : 0;
  const h = Math.floor(safe / 60) % 12 || 12;
  const m = String(safe % 60).padStart(2, '0');
  return `${h}:${m} ${safe >= 720 ? 'PM' : 'AM'}`;
}

export function countActiveFilters(filters = {}) {
  let count = 0;
  if (filters.account) count++;
  if (filters.category) count++;
  if (filters.tag) count++;
  if (filters.minMinor !== null && filters.minMinor !== undefined) count++;
  if (filters.maxMinor !== null && filters.maxMinor !== undefined) count++;
  return count;
}
