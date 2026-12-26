import { dateKey, dateOf, label, shift } from '../money.js';
import { formatAmount } from './entryDraft.js';
import { isAdjustmentEntry } from './ledger.js';

export const DEFAULT_BUDGET_CONFIG = {
  overallLimitMinor: 0, // 0 => use sum of category limits
  period: 'monthly', // 'weekly' | 'monthly' | 'custom'
  startDay: 1, // 1..28 when period === 'custom'
  carryOver: false,
  seenAlerts: {},
};

function clampDay(year, month, day) {
  const maxDay = new Date(year, month + 1, 0, 12, 0, 0).getDate();
  return Math.min(Math.max(1, day), maxDay);
}

export function getBudgetPeriod(today, config = {}) {
  const period = config.period || 'monthly';
  const d = dateOf(today);

  if (period === 'weekly') {
    const dow = d.getDay();
    const start = shift(today, dow === 0 ? -6 : 1 - dow);
    const end = shift(start, 6);
    const prevStart = shift(start, -7);
    const prevEnd = shift(start, -1);
    const totalDays = 7;
    const elapsedDays = Math.max(1, Math.round((dateOf(today) - dateOf(start)) / 86400000) + 1);
    const futureDays = Math.max(0, Math.round((dateOf(end) - dateOf(today)) / 86400000));
    const daysRemaining = Math.max(1, futureDays + 1);
    return { period, key: `w:${start}`, start, end, prevStart, prevEnd, totalDays, elapsedDays, futureDays, daysRemaining };
  }

  if (period === 'custom') {
    const startDay = Math.min(28, Math.max(1, Number.parseInt(config.startDay, 10) || 1));
    const year = d.getFullYear();
    const month = d.getMonth();
    let startDate;
    if (d.getDate() >= startDay) {
      startDate = new Date(year, month, clampDay(year, month, startDay), 12, 0, 0);
    } else {
      startDate = new Date(year, month - 1, clampDay(year, month - 1, startDay), 12, 0, 0);
    }
    const nextStart = new Date(
      startDate.getFullYear(),
      startDate.getMonth() + 1,
      clampDay(startDate.getFullYear(), startDate.getMonth() + 1, startDay),
      12,
      0,
      0,
    );
    const endDate = new Date(nextStart.getTime() - 86400000);
    const prevStartDate = new Date(
      startDate.getFullYear(),
      startDate.getMonth() - 1,
      clampDay(startDate.getFullYear(), startDate.getMonth() - 1, startDay),
      12,
      0,
      0,
    );
    const prevEndDate = new Date(startDate.getTime() - 86400000);

    const start = dateKey(startDate);
    const end = dateKey(endDate);
    const prevStart = dateKey(prevStartDate);
    const prevEnd = dateKey(prevEndDate);
    const totalDays = Math.round((endDate - startDate) / 86400000) + 1;
    const elapsedDays = Math.max(1, Math.round((d - startDate) / 86400000) + 1);
    const futureDays = Math.max(0, Math.round((endDate - d) / 86400000));
    const daysRemaining = Math.max(1, futureDays + 1);
    return { period, key: `c:${start}`, start, end, prevStart, prevEnd, totalDays, elapsedDays, futureDays, daysRemaining };
  }

  // Monthly (calendar month)
  const startDate = new Date(d.getFullYear(), d.getMonth(), 1, 12, 0, 0);
  const endDate = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12, 0, 0);
  const prevStartDate = new Date(d.getFullYear(), d.getMonth() - 1, 1, 12, 0, 0);
  const prevEndDate = new Date(d.getFullYear(), d.getMonth(), 0, 12, 0, 0);
  const start = dateKey(startDate);
  const end = dateKey(endDate);
  const prevStart = dateKey(prevStartDate);
  const prevEnd = dateKey(prevEndDate);
  const totalDays = endDate.getDate();
  const elapsedDays = Math.max(1, d.getDate());
  const futureDays = Math.max(0, totalDays - elapsedDays);
  const daysRemaining = Math.max(1, futureDays + 1);
  return {
    period: 'monthly',
    key: `m:${start.slice(0, 7)}`,
    start,
    end,
    prevStart,
    prevEnd,
    totalDays,
    elapsedDays,
    futureDays,
    daysRemaining,
  };
}

export function isBigRecurringEntry(entry, limitMinor = 0) {
  if (!entry) return false;
  const text = `${entry.category || ''} ${entry.note || ''} ${entry.merchant || ''}`;
  if (/\b(rent|mortgage|emi|lease)\b/i.test(text)) return true;
  if (entry.recurringRuleId && limitMinor > 0 && entry.amount >= Math.round(limitMinor * 0.25)) {
    return true;
  }
  return false;
}

function expenseMinor(entry) {
  const amt = Number.isSafeInteger(entry.amount) ? entry.amount : 0;
  const fee = Number.isSafeInteger(entry.feeMinor) ? entry.feeMinor : 0;
  return amt + fee;
}

function isSpendEntry(entry) {
  if (!entry || entry.transferId || isAdjustmentEntry(entry)) return false;
  return entry.category !== 'Income' && entry.type !== 'income';
}

export function buildBudgetStatusText({
  leftMinor,
  aDayMinor,
  projectedEndMinor,
  runOutDate,
  end,
  currency = 'INR',
}) {
  if (leftMinor < 0) {
    if (runOutDate && runOutDate <= end) {
      const daysEarly = Math.max(0, Math.round((dateOf(end) - dateOf(runOutDate)) / 86400000));
      if (daysEarly > 0) {
        return `Ran out ${label(runOutDate)}, ${daysEarly} ${daysEarly === 1 ? 'day' : 'days'} early.`;
      }
      return `Ran out ${label(runOutDate)}, ${formatAmount(Math.abs(leftMinor), currency)} over.`;
    }
    return `Over budget by ${formatAmount(Math.abs(leftMinor), currency)}.`;
  }
  if (projectedEndMinor < 0) {
    return `Still solvent, but on this pace the period ends ${formatAmount(
      Math.abs(projectedEndMinor),
      currency,
    )} short.`;
  }
  return `${formatAmount(aDayMinor, currency)}/day left.`;
}

export function computeBudgetForecast({
  entries = [],
  bills = [],
  categoryNames = [],
  categoryLimits = [],
  today,
  config = DEFAULT_BUDGET_CONFIG,
  currency = 'INR',
}) {
  const merged = { ...DEFAULT_BUDGET_CONFIG, ...config };
  const period = getBudgetPeriod(today, merged);
  const categorySum = categoryLimits.reduce((sum, n) => sum + (Number.isSafeInteger(n) ? n : 0), 0);
  const baseLimitMinor = merged.overallLimitMinor > 0 ? merged.overallLimitMinor : categorySum;

  const dailyActual = new Map();
  let spentMinor = 0;
  let variableSpentMinor = 0;
  let prevSpentMinor = 0;

  for (const e of entries) {
    if (!isSpendEntry(e)) continue;
    const amt = expenseMinor(e);
    if (e.date >= period.start && e.date <= today) {
      spentMinor += amt;
      dailyActual.set(e.date, (dailyActual.get(e.date) || 0) + amt);
      if (!isBigRecurringEntry(e, baseLimitMinor)) {
        variableSpentMinor += amt;
      }
    } else if (e.date >= period.prevStart && e.date <= period.prevEnd) {
      prevSpentMinor += amt;
    }
  }

  const carryOverMinor =
    merged.carryOver && prevSpentMinor > 0 ? baseLimitMinor - prevSpentMinor : 0;
  const effectiveLimitMinor = baseLimitMinor + carryOverMinor;
  const leftMinor = effectiveLimitMinor - spentMinor;
  const aDayMinor = leftMinor > 0 ? Math.floor(leftMinor / period.daysRemaining) : 0;
  const usedPct = effectiveLimitMinor > 0 ? Math.round((spentMinor / effectiveLimitMinor) * 100) : 0;
  const dailyPaceMinor = Math.round(variableSpentMinor / period.elapsedDays);

  // Known upcoming charges strictly after today through period end.
  const upcomingByDay = new Map();
  let upcomingTotalMinor = 0;
  for (const b of bills) {
    if (b.income) continue;
    if (b.date > today && b.date <= period.end) {
      const amt = Number.isSafeInteger(b.amount) ? b.amount : 0;
      upcomingByDay.set(b.date, (upcomingByDay.get(b.date) || 0) + amt);
      upcomingTotalMinor += amt;
    }
  }

  // Build actual & projected daily series (remaining budget each day).
  const series = [];
  let running = effectiveLimitMinor;
  let runOutDate = null;

  for (let i = 0; i < period.totalDays; i++) {
    const date = shift(period.start, i);
    const isProjected = date > today;
    if (!isProjected) {
      running -= dailyActual.get(date) || 0;
    } else {
      running -= dailyPaceMinor + (upcomingByDay.get(date) || 0);
    }
    if (runOutDate === null && running < 0) {
      runOutDate = date;
    }
    series.push({
      i,
      date,
      value: running,
      isProjected,
    });
  }

  const projectedEndMinor = running;
  const statusText = buildBudgetStatusText({
    leftMinor,
    aDayMinor,
    projectedEndMinor,
    runOutDate,
    end: period.end,
    currency,
  });

  // Per-category breakdown sorted by risk (overspent first, then projected overrun, then % used).
  const categories = categoryNames.map((name, idx) => {
    const base = Number.isSafeInteger(categoryLimits[idx]) ? categoryLimits[idx] : 0;
    let catSpent = 0;
    let catPrev = 0;
    let catVariable = 0;
    for (const e of entries) {
      if (!isSpendEntry(e) || e.category !== name) continue;
      const amt = expenseMinor(e);
      if (e.date >= period.start && e.date <= today) {
        catSpent += amt;
        if (!isBigRecurringEntry(e, base)) catVariable += amt;
      } else if (e.date >= period.prevStart && e.date <= period.prevEnd) {
        catPrev += amt;
      }
    }
    const catCarry = merged.carryOver && catPrev > 0 ? base - catPrev : 0;
    const catEffective = base + catCarry;
    const catLeft = catEffective - catSpent;
    const catPct = catEffective > 0 ? Math.round((catSpent / catEffective) * 100) : catSpent > 0 ? 100 : 0;
    const catPace = Math.round(catVariable / period.elapsedDays);
    const catProjectedLeft = catLeft - catPace * period.futureDays;

    const riskTier = catLeft < 0 ? 3 : catProjectedLeft < 0 ? 2 : catPct >= 80 ? 1 : 0;
    return {
      index: idx,
      name,
      baseLimitMinor: base,
      carryOverMinor: catCarry,
      limitMinor: catEffective,
      spentMinor: catSpent,
      leftMinor: catLeft,
      usedPct: catPct,
      projectedLeftMinor: catProjectedLeft,
      riskTier,
    };
  });

  const categoriesByRisk = [...categories].sort(
    (a, b) =>
      b.riskTier - a.riskTier ||
      b.usedPct - a.usedPct ||
      a.leftMinor - b.leftMinor,
  );

  return {
    period,
    baseLimitMinor,
    carryOverMinor,
    limitMinor: effectiveLimitMinor,
    spentMinor,
    variableSpentMinor,
    leftMinor,
    aDayMinor,
    usedPct,
    dailyPaceMinor,
    upcomingTotalMinor,
    projectedEndMinor,
    runOutDate,
    statusText,
    onTrack: leftMinor >= 0 && projectedEndMinor >= 0,
    series,
    categories,
    categoriesByRisk,
  };
}

export function evaluateBudgetAlerts(forecast, seenAlerts = {}, currency = 'INR') {
  const alerts = [];
  const keyBase = forecast.period.key;

  if (forecast.limitMinor > 0 && forecast.usedPct >= 80 && forecast.usedPct < 100) {
    const key = `${keyBase}:80`;
    if (!seenAlerts[key]) {
      alerts.push({
        key,
        level: 'warning',
        title: '80% budget used',
        message: `You have used ${forecast.usedPct}% of your budget (${formatAmount(
          forecast.leftMinor,
          currency,
        )} left).`,
      });
    }
  }

  if (forecast.limitMinor > 0 && forecast.usedPct >= 100) {
    const key = `${keyBase}:100`;
    if (!seenAlerts[key]) {
      alerts.push({
        key,
        level: 'danger',
        title: '100% budget reached',
        message:
          forecast.leftMinor < 0
            ? `You are ${formatAmount(Math.abs(forecast.leftMinor), currency)} over budget.`
            : 'You have reached your budget limit for this period.',
      });
    }
  }

  if (forecast.limitMinor > 0 && forecast.projectedEndMinor < 0) {
    const key = `${keyBase}:negative`;
    if (!seenAlerts[key]) {
      alerts.push({
        key,
        level: 'danger',
        title: 'Forecast went negative',
        message: forecast.statusText,
      });
    }
  }

  return alerts;
}
