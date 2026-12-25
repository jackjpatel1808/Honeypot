import { dateKey, dateOf, label, shift, validDate } from '../money.js';
import { formatAmount } from './entryDraft.js';

export const RECURRING_FREQUENCIES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'every_n_weeks', label: 'Every N weeks' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

function daysInMonth(year, month) {
  return new Date(year, month + 1, 0, 12, 0, 0).getDate();
}

export function stepOccurrenceDate(rule, currentDate) {
  const interval = Math.max(1, Number.parseInt(rule.intervalCount, 10) || 1);
  if (rule.frequency === 'daily') return shift(currentDate, interval);
  if (rule.frequency === 'weekly') return shift(currentDate, 7);
  if (rule.frequency === 'every_n_weeks') return shift(currentDate, 7 * interval);

  const d = dateOf(currentDate);
  if (rule.frequency === 'monthly') {
    const targetMonth = d.getMonth() + 1;
    const year = d.getFullYear() + Math.floor(targetMonth / 12);
    const month = ((targetMonth % 12) + 12) % 12;
    const maxDay = daysInMonth(year, month);
    const day = rule.lastDayOfMonth
      ? maxDay
      : Math.min(maxDay, Math.max(1, rule.dayOfMonth || dateOf(rule.date).getDate()));
    return dateKey(new Date(year, month, day, 12, 0, 0));
  }

  if (rule.frequency === 'yearly') {
    const year = d.getFullYear() + 1;
    const base = dateOf(rule.date);
    const month = base.getMonth();
    const maxDay = daysInMonth(year, month);
    const day = Math.min(maxDay, base.getDate());
    return dateKey(new Date(year, month, day, 12, 0, 0));
  }

  return null;
}

export function firstOccurrenceDate(rule) {
  if (!validDate(rule?.date)) return null;
  if (rule.frequency === 'monthly' && rule.lastDayOfMonth) {
    const d = dateOf(rule.date);
    return dateKey(new Date(d.getFullYear(), d.getMonth(), daysInMonth(d.getFullYear(), d.getMonth()), 12, 0, 0));
  }
  if (rule.frequency === 'monthly' && rule.dayOfMonth) {
    const d = dateOf(rule.date);
    const maxDay = daysInMonth(d.getFullYear(), d.getMonth());
    const clamped = Math.min(maxDay, Math.max(1, rule.dayOfMonth));
    const candidate = dateKey(new Date(d.getFullYear(), d.getMonth(), clamped, 12, 0, 0));
    return candidate < rule.date ? stepOccurrenceDate(rule, candidate) : candidate;
  }
  return rule.date;
}

export function getOccurrencesInRange(rule, fromDate, toDate, maxCount = 366) {
  if (!rule || rule.active === false || rule.active === 0 || rule.frequency === 'once') return [];
  let cursor = firstOccurrenceDate(rule);
  if (!cursor) return [];

  const hardEnd = rule.endDate && validDate(rule.endDate) && rule.endDate < toDate ? rule.endDate : toDate;
  const out = [];
  let steps = 0;

  while (cursor && cursor <= hardEnd && steps < maxCount) {
    if (cursor >= fromDate) {
      out.push(cursor);
    }
    const next = stepOccurrenceDate(rule, cursor);
    if (!next || next <= cursor) break;
    cursor = next;
    steps++;
  }
  return out;
}

export function getCatchUpEntries(rules = [], existingEntries = [], today, makeId) {
  const existingKeys = new Set();
  for (const e of existingEntries) {
    if (e.recurringRuleId && e.date) {
      existingKeys.add(`${e.recurringRuleId}:${e.date}`);
    }
  }

  const created = [];
  for (const rule of rules) {
    if (!rule || rule.active === false || rule.active === 0 || rule.frequency === 'once') continue;
    const dueDates = getOccurrencesInRange(rule, rule.date, today);
    for (const date of dueDates) {
      const key = `${rule.id}:${date}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      const isIncome = rule.type === 'income' || !!rule.income;
      const d = dateOf(date);
      d.setHours(9, 0, 0, 0);
      created.push({
        id: makeId(),
        amount: rule.amount,
        currency: (rule.currency || 'INR').toUpperCase(),
        fxRate: '1',
        mainAmount: rule.amount,
        type: isIncome ? 'income' : 'expense',
        category: isIncome ? 'Income' : rule.category || 'Bills',
        account: rule.account || 'Savings account',
        merchant: rule.name,
        note: rule.name,
        date,
        time: 540, // 9:00 AM local minute
        timestamp: d.getTime(),
        createdAt: d.getTime(),
        feeMinor: 0,
        recurringRuleId: rule.id,
        source: 'typed',
      });
    }
  }
  return created;
}

export function getUpcomingCharges(rules = [], today, monthsAhead = 3, existingEntries = []) {
  const loggedKeys = new Set(
    existingEntries
      .filter((e) => e.recurringRuleId && e.date)
      .map((e) => `${e.recurringRuleId}:${e.date}`),
  );
  const d = dateOf(today);
  const horizon = dateKey(new Date(d.getFullYear(), d.getMonth() + monthsAhead, d.getDate(), 12, 0, 0));

  const items = [];
  for (const rule of rules) {
    if (!rule || rule.active === false || rule.active === 0) continue;
    const dates =
      rule.frequency === 'once'
        ? rule.date >= today && rule.date <= horizon
          ? [rule.date]
          : []
        : getOccurrencesInRange(rule, today, horizon);

    for (const date of dates) {
      if (loggedKeys.has(`${rule.id}:${date}`)) continue;
      const isIncome = rule.type === 'income' || !!rule.income;
      items.push({
        key: `${rule.id}:${date}`,
        ruleId: rule.id,
        name: rule.name,
        date,
        monthKey: date.slice(0, 7),
        amount: rule.amount,
        currency: (rule.currency || 'INR').toUpperCase(),
        income: isIncome,
        frequency: rule.frequency,
        intervalCount: rule.intervalCount || 1,
        category: isIncome ? 'Income' : rule.category || 'Bills',
      });
    }
  }

  items.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.monthKey)) {
      groups.set(item.monthKey, {
        monthKey: item.monthKey,
        title: label(item.date, { month: 'long', year: 'numeric' }),
        items: [],
      });
    }
    groups.get(item.monthKey).items.push(item);
  }
  return { items, groups: [...groups.values()] };
}

function ruleAnnualizedMinor(rule) {
  const amt = Number.isSafeInteger(rule.amount) ? rule.amount : 0;
  const interval = Math.max(1, Number.parseInt(rule.intervalCount, 10) || 1);
  switch (rule.frequency) {
    case 'daily':
      return amt * 365;
    case 'weekly':
      return amt * 52;
    case 'every_n_weeks':
      return Math.round((amt * 52) / interval);
    case 'monthly':
      return amt * 12;
    case 'yearly':
      return amt;
    default:
      return 0;
  }
}

export function computeSubscriptionsSummary(rules = [], today, currency = 'INR', existingEntries = []) {
  const subs = rules.filter(
    (r) =>
      r &&
      r.active !== false &&
      r.active !== 0 &&
      r.frequency !== 'once' &&
      r.type !== 'income' &&
      !r.income,
  );
  const yearlyMinor = subs.reduce((sum, r) => sum + ruleAnnualizedMinor(r), 0);
  const monthlyMinor = Math.round(yearlyMinor / 12);
  const { items } = getUpcomingCharges(subs, today, 12, existingEntries);
  const nextCharge = items[0] || null;

  const base = `${subs.length} subscription${subs.length === 1 ? '' : 's'} cost you ${formatAmount(
    monthlyMinor,
    currency,
  )} a month, ${formatAmount(yearlyMinor, currency)} a year.`;
  const headline = nextCharge
    ? `${base} Next charge: ${nextCharge.name} on ${label(nextCharge.date)}.`
    : base;

  return {
    count: subs.length,
    monthlyMinor,
    yearlyMinor,
    nextCharge,
    headline,
  };
}

export function getTomorrowReminders(rules = [], today, currency = 'INR') {
  const tomorrow = shift(today, 1);
  const { items } = getUpcomingCharges(rules, tomorrow, 1);
  return items
    .filter((i) => i.date === tomorrow)
    .map((i) => ({
      key: `rem:${i.ruleId}:${tomorrow}`,
      ruleId: i.ruleId,
      name: i.name,
      date: tomorrow,
      amount: i.amount,
      income: i.income,
      message: i.income
        ? `Tomorrow ${i.name} arrives: ${formatAmount(i.amount, i.currency || currency)}.`
        : `Tomorrow ${i.name} charges ${formatAmount(i.amount, i.currency || currency)}.`,
    }));
}

export function findMatchingSubscription(entry, rules = []) {
  if (!entry || entry.recurringRuleId || !validDate(entry.date)) return null;
  const entryType = entry.category === 'Income' || entry.type === 'income' ? 'income' : 'expense';
  const entryText = `${entry.merchant || ''} ${entry.note || ''}`.trim().toLowerCase();
  if (!entryText) return null;

  for (const rule of rules) {
    if (!rule || rule.active === false || rule.active === 0 || rule.frequency === 'once') continue;
    const ruleType = rule.type === 'income' || rule.income ? 'income' : 'expense';
    if (ruleType !== entryType) continue;
    const ruleName = (rule.name || '').trim().toLowerCase();
    if (!ruleName) continue;
    if (!entryText.includes(ruleName) && !ruleName.includes(entryText)) continue;

    const windowStart = shift(entry.date, -5);
    const windowEnd = shift(entry.date, 5);
    const due = getOccurrencesInRange(rule, windowStart, windowEnd);
    if (due.length > 0) {
      return rule;
    }
  }
  return null;
}

export function settleSubscriptionWithEntry(rule, entry) {
  const oldAmount = rule.amount;
  const newAmount = entry.amount;
  const priceChanged = Number.isSafeInteger(newAmount) && newAmount > 0 && newAmount !== oldAmount;
  return {
    entryPatch: { recurringRuleId: rule.id },
    rulePatch: priceChanged ? { amount: newAmount } : null,
    priceChanged,
    oldAmount,
    newAmount,
  };
}

export function frequencyLabel(rule) {
  const interval = Math.max(1, Number.parseInt(rule.intervalCount, 10) || 1);
  switch (rule.frequency) {
    case 'daily':
      return 'Daily';
    case 'weekly':
      return 'Weekly';
    case 'every_n_weeks':
      return `Every ${interval} week${interval === 1 ? '' : 's'}`;
    case 'monthly':
      return rule.lastDayOfMonth ? 'Monthly (last day)' : 'Monthly';
    case 'yearly':
      return 'Yearly';
    default:
      return 'One-time';
  }
}
