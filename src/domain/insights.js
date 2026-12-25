import { dateKey, dateOf, label, shift } from '../money.js';
import { formatCurrencyAmount, resolveRateForEntry, convertMinorAmount } from './currency.js';
import { isAdjustmentEntry } from './ledger.js';
import { computeSubscriptionsSummary } from './recurring.js';

export const INSIGHT_COPY_TEMPLATES = {
  weekTitle: 'Spent this week (Sun–Sat)',
  weekPastTitle: 'Spent {range}',
  monthTitle: 'Spent in {month}',
  headlineSameAsAvg: 'Right on your 8-week average ({avg}).',
  headlineBelowAvg: 'You spent {spent} — {pct}% below your 8-week average of {avg}.',
  headlineAboveAvg: 'You spent {spent} — {pct}% above your 8-week average of {avg}.',
  headlineNoHistory: 'You spent {spent}. Log a few weeks to unlock your 8-week average.',
  headlineNoSpend: 'No spending logged in this period yet.',
  deltaLess: '{amount} less than the {unit} before',
  deltaMore: '{amount} more than the {unit} before',
  deltaSame: 'Same as the {unit} before',
  changeUp: '{name} up {amount} ({pct}) vs last {unit}',
  changeDown: '{name} down {amount} ({pct}) vs last {unit}',
  changeNew: '{name} new this {unit}: {amount}',
  subsHeadline: '{count} subscription{plural} cost you {monthly}/mo ({yearly}/yr).',
  subsNext: ' Next: {name} on {date}.',
  subsEmpty: 'No active subscriptions yet.',
  emptyCategories: 'No expenses in this period.',
  emptyMerchants: 'No merchants logged in this period.',
  emptyChanges: 'Not enough change to compare against the previous {unit}.',
};

export function formatInsightTemplate(template, vars = {}) {
  return String(template || '').replace(/\{(\w+)\}/g, (_match, key) =>
    vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : '',
  );
}

function daysBetweenInclusive(startKey, endKey) {
  const a = dateOf(startKey);
  const b = dateOf(endKey);
  return Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
}

export function getInsightPeriodBounds(anchorDate, view = 'week', offset = 0) {
  const safeOffset = Number.isFinite(offset) ? Math.trunc(offset) : 0;

  if (view === 'month') {
    const base = dateOf(anchorDate);
    const targetMonth = new Date(base.getFullYear(), base.getMonth() + safeOffset, 1, 12, 0, 0);
    const start = dateKey(targetMonth);
    const end = dateKey(new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0, 12, 0, 0));
    const prevStart = dateKey(new Date(targetMonth.getFullYear(), targetMonth.getMonth() - 1, 1, 12, 0, 0));
    const prevEnd = dateKey(new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 0, 12, 0, 0));
    const periodLabel = label(start, { month: 'long', year: 'numeric' });
    return {
      view: 'month',
      offset: safeOffset,
      start,
      end,
      prevStart,
      prevEnd,
      days: daysBetweenInclusive(start, end),
      label: periodLabel,
      unit: 'month',
      rangeLabel: periodLabel,
    };
  }

  // Sunday–Saturday week containing anchorDate.
  const d = dateOf(anchorDate);
  const dow = d.getDay(); // 0 = Sun ... 6 = Sat
  const start = shift(anchorDate, -dow + safeOffset * 7);
  const end = shift(start, 6);
  const prevStart = shift(start, -7);
  const prevEnd = shift(start, -1);
  const startLabel = label(start, { day: 'numeric', month: 'short' });
  const endLabel = label(end, { day: 'numeric', month: 'short' });
  const rangeLabel = `${startLabel} – ${endLabel}`;
  return {
    view: 'week',
    offset: safeOffset,
    start,
    end,
    prevStart,
    prevEnd,
    days: 7,
    label: rangeLabel,
    unit: 'week',
    rangeLabel,
  };
}

function getEntryMainMinor(entry, mainCurrency, fxCache) {
  const raw = Number.isSafeInteger(entry.amount) ? entry.amount : 0;
  const fee = Number.isSafeInteger(entry.feeMinor) ? entry.feeMinor : 0;
  const isIncome = entry.category === 'Income' || entry.type === 'income';
  const total = isIncome ? raw : raw + fee;
  const entryCurrency = String(entry.currency || mainCurrency).toUpperCase();
  if (entryCurrency === mainCurrency) return total;
  if (Number.isSafeInteger(entry.mainAmount) && fee === 0) return entry.mainAmount;
  const fx = resolveRateForEntry({
    fromCurrency: entryCurrency,
    toCurrency: mainCurrency,
    date: entry.date,
    fxCache,
  });
  return convertMinorAmount(total, entryCurrency, mainCurrency, fx.rate);
}

function isSpendEntry(entry) {
  if (!entry || !entry.date) return false;
  if (entry.transferId || isAdjustmentEntry(entry)) return false;
  if (entry.category === 'Income' || entry.type === 'income') return false;
  return true;
}

function isIncomeEntry(entry) {
  if (!entry || !entry.date) return false;
  if (entry.transferId || isAdjustmentEntry(entry)) return false;
  return entry.category === 'Income' || entry.type === 'income';
}

function pctDiff(current, baseline) {
  if (!baseline) return current === 0 ? 0 : null;
  return Math.round(((current - baseline) / Math.abs(baseline)) * 100);
}

function formatPct(pct) {
  if (pct === null || pct === undefined) return 'New';
  if (pct === 0) return '0%';
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`;
}

function merchantDisplayName(entry) {
  const raw = String(entry.merchant || entry.note || entry.category || 'Other').trim();
  return raw || 'Other';
}

function aggregateByKey(entries, keyFn, displayFn, mainCurrency, fxCache) {
  const map = new Map();
  for (const e of entries) {
    const rawDisplay = displayFn(e);
    const key = keyFn(e);
    const amt = getEntryMainMinor(e, mainCurrency, fxCache);
    if (!map.has(key)) {
      map.set(key, {
        key,
        name: rawDisplay,
        amountMinor: 0,
        count: 0,
        category: e.category || 'Other',
      });
    }
    const row = map.get(key);
    row.amountMinor += amt;
    row.count += 1;
  }
  return map;
}

function buildBarSeries(entries, bounds, mainCurrency, fxCache) {
  if (bounds.view === 'week') {
    const byDay = new Map();
    for (const e of entries) {
      if (!isSpendEntry(e)) continue;
      if (e.date < bounds.start || e.date > bounds.end) continue;
      byDay.set(e.date, (byDay.get(e.date) || 0) + getEntryMainMinor(e, mainCurrency, fxCache));
    }
    return Array.from({ length: 7 }, (_, i) => {
      const date = shift(bounds.start, i);
      return {
        date,
        amount: byDay.get(date) || 0,
        axisLabel: label(date, { weekday: 'short' }),
      };
    });
  }

  // Month view: 7-day buckets (4–5 bars) so chart pills remain clean and readable.
  const buckets = [];
  let cursor = bounds.start;
  while (cursor <= bounds.end) {
    const candidateEnd = shift(cursor, 6);
    const bucketEnd = candidateEnd > bounds.end ? bounds.end : candidateEnd;
    const startDay = Number(cursor.slice(-2));
    const endDay = Number(bucketEnd.slice(-2));
    let amount = 0;
    for (const e of entries) {
      if (!isSpendEntry(e)) continue;
      if (e.date >= cursor && e.date <= bucketEnd) {
        amount += getEntryMainMinor(e, mainCurrency, fxCache);
      }
    }
    buckets.push({
      date: cursor,
      endDate: bucketEnd,
      amount,
      axisLabel: startDay === endDay ? `${startDay}` : `${startDay}–${endDay}`,
    });
    cursor = shift(bucketEnd, 1);
  }
  return buckets;
}

export function computeInsights({
  entries = [],
  recurringRules = [],
  today,
  view = 'week',
  offset = 0,
  currency = 'INR',
  fxCache = null,
  templates = INSIGHT_COPY_TEMPLATES,
  topLimit = 5,
  changesLimit = 5,
}) {
  const mainCurrency = String(currency || 'INR').toUpperCase();
  const bounds = getInsightPeriodBounds(today, view, offset);
  const fmt = (minor) => formatCurrencyAmount(minor, mainCurrency);

  const currentSpendEntries = [];
  const prevSpendEntries = [];
  let inMinor = 0;
  let prevInMinor = 0;

  // 8-week trailing window strictly before the selected period's start.
  const eightWeekStart = shift(bounds.start, -56);
  const eightWeekEnd = shift(bounds.start, -1);
  let eightWeekTotalMinor = 0;
  const activeWeekBuckets = new Set();

  for (const e of entries) {
    if (!e || !e.date) continue;
    if (isIncomeEntry(e)) {
      const amt = getEntryMainMinor(e, mainCurrency, fxCache);
      if (e.date >= bounds.start && e.date <= bounds.end) inMinor += amt;
      else if (e.date >= bounds.prevStart && e.date <= bounds.prevEnd) prevInMinor += amt;
      continue;
    }
    if (!isSpendEntry(e)) continue;

    if (e.date >= bounds.start && e.date <= bounds.end) {
      currentSpendEntries.push(e);
    } else if (e.date >= bounds.prevStart && e.date <= bounds.prevEnd) {
      prevSpendEntries.push(e);
    }

    if (e.date >= eightWeekStart && e.date <= eightWeekEnd) {
      const amt = getEntryMainMinor(e, mainCurrency, fxCache);
      eightWeekTotalMinor += amt;
      if (amt > 0) {
        const diffDays = daysBetweenInclusive(eightWeekStart, e.date) - 1;
        activeWeekBuckets.add(Math.floor(diffDays / 7));
      }
    }
  }

  const spentMinor = currentSpendEntries.reduce(
    (sum, e) => sum + getEntryMainMinor(e, mainCurrency, fxCache),
    0,
  );
  const prevSpentMinor = prevSpendEntries.reduce(
    (sum, e) => sum + getEntryMainMinor(e, mainCurrency, fxCache),
    0,
  );
  const deltaMinor = spentMinor - prevSpentMinor;
  const deltaPct = pctDiff(spentMinor, prevSpentMinor);

  const avgWeeklyMinor = Math.round(eightWeekTotalMinor / 8);
  const baselineMinor =
    bounds.view === 'month'
      ? Math.round((eightWeekTotalMinor * bounds.days) / 56)
      : avgWeeklyMinor;
  const vsBaselinePct = baselineMinor > 0 ? pctDiff(spentMinor, baselineMinor) : null;

  const periodTitle =
    bounds.view === 'month'
      ? formatInsightTemplate(templates.monthTitle, { month: bounds.label })
      : bounds.offset === 0
        ? templates.weekTitle
        : formatInsightTemplate(templates.weekPastTitle, { range: bounds.rangeLabel });

  let headline;
  if (spentMinor === 0) {
    headline = templates.headlineNoSpend;
  } else if (baselineMinor <= 0) {
    headline = formatInsightTemplate(templates.headlineNoHistory, { spent: fmt(spentMinor) });
  } else if (vsBaselinePct === 0) {
    headline = formatInsightTemplate(templates.headlineSameAsAvg, { avg: fmt(baselineMinor) });
  } else if (vsBaselinePct < 0) {
    headline = formatInsightTemplate(templates.headlineBelowAvg, {
      spent: fmt(spentMinor),
      pct: Math.abs(vsBaselinePct),
      avg: fmt(baselineMinor),
    });
  } else {
    headline = formatInsightTemplate(templates.headlineAboveAvg, {
      spent: fmt(spentMinor),
      pct: Math.abs(vsBaselinePct),
      avg: fmt(baselineMinor),
    });
  }

  const deltaMessage =
    deltaMinor < 0
      ? formatInsightTemplate(templates.deltaLess, { amount: fmt(Math.abs(deltaMinor)), unit: bounds.unit })
      : deltaMinor > 0
        ? formatInsightTemplate(templates.deltaMore, { amount: fmt(Math.abs(deltaMinor)), unit: bounds.unit })
        : formatInsightTemplate(templates.deltaSame, { unit: bounds.unit });

  // Category aggregation & comparison
  const currCatMap = aggregateByKey(
    currentSpendEntries,
    (e) => String(e.category || 'Other').trim().toLowerCase(),
    (e) => String(e.category || 'Other').trim() || 'Other',
    mainCurrency,
    fxCache,
  );
  const prevCatMap = aggregateByKey(
    prevSpendEntries,
    (e) => String(e.category || 'Other').trim().toLowerCase(),
    (e) => String(e.category || 'Other').trim() || 'Other',
    mainCurrency,
    fxCache,
  );

  const topCategories = [...currCatMap.values()]
    .map((row) => {
      const prevMinor = prevCatMap.get(row.key)?.amountMinor || 0;
      const changePct = pctDiff(row.amountMinor, prevMinor);
      return {
        name: row.name,
        amountMinor: row.amountMinor,
        count: row.count,
        sharePct: spentMinor > 0 ? Math.round((row.amountMinor / spentMinor) * 100) : 0,
        prevMinor,
        deltaMinor: row.amountMinor - prevMinor,
        changePct,
      };
    })
    .sort((a, b) => b.amountMinor - a.amountMinor || a.name.localeCompare(b.name))
    .slice(0, topLimit);

  // Merchant aggregation & comparison
  const currMerchMap = aggregateByKey(
    currentSpendEntries,
    (e) => merchantDisplayName(e).toLowerCase(),
    merchantDisplayName,
    mainCurrency,
    fxCache,
  );
  const prevMerchMap = aggregateByKey(
    prevSpendEntries,
    (e) => merchantDisplayName(e).toLowerCase(),
    merchantDisplayName,
    mainCurrency,
    fxCache,
  );

  const topMerchants = [...currMerchMap.values()]
    .map((row) => {
      const prevMinor = prevMerchMap.get(row.key)?.amountMinor || 0;
      const changePct = pctDiff(row.amountMinor, prevMinor);
      return {
        name: row.name,
        category: row.category,
        amountMinor: row.amountMinor,
        count: row.count,
        sharePct: spentMinor > 0 ? Math.round((row.amountMinor / spentMinor) * 100) : 0,
        prevMinor,
        deltaMinor: row.amountMinor - prevMinor,
        changePct,
      };
    })
    .sort((a, b) => b.amountMinor - a.amountMinor || a.name.localeCompare(b.name))
    .slice(0, topLimit);

  // Biggest changes across categories + merchants
  const changeItems = [];
  const pushChanges = (kind, currMap, prevMap) => {
    const allKeys = new Set([...currMap.keys(), ...prevMap.keys()]);
    for (const key of allKeys) {
      const curr = currMap.get(key);
      const prev = prevMap.get(key);
      const currentMinor = curr?.amountMinor || 0;
      const prevMinor = prev?.amountMinor || 0;
      const diff = currentMinor - prevMinor;
      if (diff === 0) continue;
      const name = curr?.name || prev?.name || 'Other';
      const changePct = pctDiff(currentMinor, prevMinor);
      const message =
        prevMinor === 0
          ? formatInsightTemplate(templates.changeNew, {
              name,
              unit: bounds.unit,
              amount: fmt(currentMinor),
            })
          : formatInsightTemplate(diff > 0 ? templates.changeUp : templates.changeDown, {
              name,
              amount: fmt(Math.abs(diff)),
              pct: formatPct(changePct),
              unit: bounds.unit,
            });
      changeItems.push({
        kind,
        name,
        currentMinor,
        prevMinor,
        deltaMinor: diff,
        changePct,
        direction: diff > 0 ? 'up' : 'down',
        message,
      });
    }
  };
  pushChanges('category', currCatMap, prevCatMap);
  pushChanges('merchant', currMerchMap, prevMerchMap);

  const biggestChanges = changeItems
    .sort((a, b) => {
      const mag = Math.abs(b.deltaMinor) - Math.abs(a.deltaMinor);
      if (mag !== 0) return mag;
      // Prefer categories when deltas tie exactly.
      if (a.kind !== b.kind) return a.kind === 'category' ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .slice(0, changesLimit);

  // Subscriptions summary (reuses Phase 7 domain helper)
  const rawSubs = computeSubscriptionsSummary(recurringRules, today, mainCurrency, entries);
  const subsHeadlineBase =
    rawSubs.count === 0
      ? templates.subsEmpty
      : formatInsightTemplate(templates.subsHeadline, {
          count: rawSubs.count,
          plural: rawSubs.count === 1 ? '' : 's',
          monthly: fmt(rawSubs.monthlyMinor),
          yearly: fmt(rawSubs.yearlyMinor),
        });
  const subsHeadline = rawSubs.nextCharge
    ? subsHeadlineBase +
      formatInsightTemplate(templates.subsNext, {
        name: rawSubs.nextCharge.name,
        date: label(rawSubs.nextCharge.date),
      })
    : subsHeadlineBase;

  return {
    bounds,
    currency: mainCurrency,
    periodTitle,
    headline,
    deltaMessage,
    spentMinor,
    prevSpentMinor,
    deltaMinor,
    deltaPct,
    inMinor,
    prevInMinor,
    netMinor: inMinor - spentMinor,
    eightWeekTotalMinor,
    avgWeeklyMinor,
    baselineMinor,
    activeWeeksCount: activeWeekBuckets.size,
    vsBaselinePct,
    bars: buildBarSeries(entries, bounds, mainCurrency, fxCache),
    topCategories,
    topMerchants,
    biggestChanges,
    subscriptions: {
      ...rawSubs,
      headline: subsHeadline,
    },
  };
}
