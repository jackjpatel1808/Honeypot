import { dateKey, dateOf, label, shift, validDate } from '../money.js';

function daysInMonth(year, month) {
  return new Date(year, month + 1, 0, 12, 0, 0).getDate();
}

function addMonthsClamped(startDate, offsetMonths) {
  const base = dateOf(startDate);
  const rawMonth = base.getMonth() + offsetMonths;
  const year = base.getFullYear() + Math.floor(rawMonth / 12);
  const month = ((rawMonth % 12) + 12) % 12;
  const day = Math.min(daysInMonth(year, month), base.getDate());
  return dateKey(new Date(year, month, day, 12, 0, 0));
}

export function computePeopleBalances(people = [], debts = []) {
  const byPerson = new Map();
  for (const person of people) {
    if (!person?.id) continue;
    byPerson.set(person.id, {
      id: person.id,
      name: person.name,
      note: person.note || '',
      iOweMinor: 0,
      owesMeMinor: 0,
      netMinor: 0,
      openCount: 0,
      settledCount: 0,
      openDebts: [],
      settledDebts: [],
    });
  }

  for (const debt of debts) {
    if (!debt?.personId) continue;
    if (!byPerson.has(debt.personId)) {
      byPerson.set(debt.personId, {
        id: debt.personId,
        name: debt.personName || 'Unknown',
        note: '',
        iOweMinor: 0,
        owesMeMinor: 0,
        netMinor: 0,
        openCount: 0,
        settledCount: 0,
        openDebts: [],
        settledDebts: [],
      });
    }
    const row = byPerson.get(debt.personId);
    const amount = Number.isSafeInteger(debt.amount) ? debt.amount : 0;
    if (debt.settledAt) {
      row.settledCount += 1;
      row.settledDebts.push(debt);
    } else {
      row.openCount += 1;
      row.openDebts.push(debt);
      if (debt.direction === 'owe') {
        row.iOweMinor += amount;
        row.netMinor -= amount;
      } else {
        row.owesMeMinor += amount;
        row.netMinor += amount;
      }
    }
  }

  const list = [...byPerson.values()].sort(
    (a, b) => Math.abs(b.netMinor) - Math.abs(a.netMinor) || a.name.localeCompare(b.name),
  );

  let totalIOweMinor = 0;
  let totalOwesMeMinor = 0;
  for (const row of list) {
    totalIOweMinor += row.iOweMinor;
    totalOwesMeMinor += row.owesMeMinor;
  }

  return {
    people: list,
    totalIOweMinor,
    totalOwesMeMinor,
    netMinor: totalOwesMeMinor - totalIOweMinor,
  };
}

export function buildSplitDebtForEntry(entry, people = [], debts = [], makeId) {
  const split = entry?.splitInfo;
  const personName = (split?.personName || '').trim();
  const otherShare = split?.otherShareMinor;
  if (!personName || !Number.isSafeInteger(otherShare) || otherShare <= 0) {
    return null;
  }
  if (debts.some((d) => d.entryId === entry.id)) {
    return null;
  }

  const existingPerson = people.find(
    (p) => (p.name || '').trim().toLowerCase() === personName.toLowerCase(),
  );
  const newPerson = existingPerson
    ? null
    : { id: makeId(), name: personName, note: '' };
  const person = existingPerson || newPerson;

  const debt = {
    id: makeId(),
    personId: person.id,
    personName: person.name,
    entryId: entry.id,
    currency: (entry.currency || 'INR').toUpperCase(),
    amount: otherShare,
    direction: 'owed',
    dueDate: entry.date,
    settledAt: null,
    note: entry.merchant || entry.note || 'Split expense',
  };

  return { person: newPerson, debt };
}

export function settleDebtRecord(debt, settledAtMs = Date.now()) {
  if (!debt || debt.settledAt) return debt;
  return { ...debt, settledAt: settledAtMs };
}

export function generateInstallmentSchedule({
  planId,
  totalMinor,
  paymentCount,
  startDate,
  currency = 'INR',
  makeId,
}) {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) {
    throw new Error('Installment total must be a positive integer in minor units');
  }
  const count = Math.max(1, Math.floor(paymentCount));
  if (!validDate(startDate)) {
    throw new Error('Installment start date must be YYYY-MM-DD');
  }

  const base = Math.floor(totalMinor / count);
  const remainder = totalMinor - base * count;
  const safeCurrency = (currency || 'INR').toUpperCase();

  return Array.from({ length: count }, (_, idx) => ({
    id: makeId(),
    planId,
    entryId: null,
    date: addMonthsClamped(startDate, idx),
    // First payment absorbs remainder minor units so schedule sums exactly to totalMinor.
    amount: idx === 0 ? base + remainder : base,
    currency: safeCurrency,
    paidAt: null,
  }));
}

export function computeInstallmentSummary(plan, payments = []) {
  const mine = payments
    .filter((p) => p.planId === plan.id)
    .sort((a, b) => a.date.localeCompare(b.date));
  const totalMinor = Number.isSafeInteger(plan.totalMinor)
    ? plan.totalMinor
    : mine.reduce((sum, p) => sum + (p.amount || 0), 0);
  const paidPayments = mine.filter((p) => !!p.paidAt);
  const unpaidPayments = mine.filter((p) => !p.paidAt);
  const paidMinor = paidPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const remainingMinor = Math.max(0, totalMinor - paidMinor);
  const nextPayment = unpaidPayments[0] || null;
  const progress = totalMinor > 0 ? Math.min(1, paidMinor / totalMinor) : 0;

  return {
    totalMinor,
    paidMinor,
    remainingMinor,
    paidCount: paidPayments.length,
    totalCount: mine.length || plan.paymentCount || 0,
    remainingCount: unpaidPayments.length,
    nextPayment,
    payments: mine,
    progress,
    status: remainingMinor === 0 && mine.length > 0 ? 'Paid off' : 'Active',
  };
}

export function getUpcomingInstallments(plans = [], payments = [], today, monthsAhead = 3) {
  const d = dateOf(today);
  const horizon = dateKey(new Date(d.getFullYear(), d.getMonth() + monthsAhead, d.getDate(), 12, 0, 0));
  const items = [];

  for (const plan of plans) {
    const summary = computeInstallmentSummary(plan, payments);
    const ordered = summary.payments;
    ordered.forEach((pay, idx) => {
      if (pay.paidAt) return;
      if (pay.date > horizon) return;
      items.push({
        key: `emi:${pay.id}`,
        kind: 'installment',
        planId: plan.id,
        paymentId: pay.id,
        name: `${plan.name} (${idx + 1}/${summary.totalCount})`,
        date: pay.date,
        monthKey: pay.date.slice(0, 7),
        amount: pay.amount,
        currency: (pay.currency || plan.currency || 'INR').toUpperCase(),
        income: false,
        remainingMinor: summary.remainingMinor,
        overdue: pay.date < today,
      });
    });
  }

  items.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  return items;
}

export function computeGoalProjection(goal, today) {
  if (!goal) return null;
  const moves = goal.moves || [];
  const savedMinor = moves.reduce((sum, m) => sum + (m.amount || 0), 0);
  const targetMinor = Math.max(0, goal.target || 0);
  const leftMinor = Math.max(0, targetMinor - savedMinor);
  const progress = targetMinor > 0 ? Math.min(1, Math.max(0, savedMinor / targetMinor)) : 0;
  const hasDeadline = validDate(goal.deadline);

  if (leftMinor === 0) {
    return {
      savedMinor,
      targetMinor,
      leftMinor: 0,
      progress: 1,
      hasDeadline,
      daysLeft: hasDeadline ? Math.max(0, Math.round((dateOf(goal.deadline) - dateOf(today)) / 86400000)) : null,
      neededPerWeekMinor: 0,
      neededPerMonthMinor: 0,
      status: 'Reached',
      onTrack: true,
      estimatedFinish: 'Goal reached',
    };
  }

  if (hasDeadline) {
    const rawDays = Math.round((dateOf(goal.deadline) - dateOf(today)) / 86400000);
    const daysLeft = Math.max(0, rawDays);
    const weeksLeft = Math.max(1, Math.ceil(daysLeft / 7));
    const monthsLeft = Math.max(1, Math.ceil(daysLeft / 30.4375));
    const neededPerWeekMinor = Math.ceil(leftMinor / weeksLeft);
    const neededPerMonthMinor = Math.ceil(leftMinor / monthsLeft);
    const onTrack = daysLeft > 0 && (goal.monthly || 0) >= neededPerMonthMinor;
    const status = daysLeft === 0 ? 'Overdue' : onTrack ? 'On track' : 'Behind';

    return {
      savedMinor,
      targetMinor,
      leftMinor,
      progress,
      hasDeadline: true,
      daysLeft,
      neededPerWeekMinor,
      neededPerMonthMinor,
      status,
      onTrack,
      estimatedFinish:
        daysLeft === 0
          ? `Past ${label(goal.deadline, { day: 'numeric', month: 'short', year: 'numeric' })}`
          : label(goal.deadline, { day: 'numeric', month: 'short', year: 'numeric' }),
    };
  }

  const monthlyMinor = Math.max(0, goal.monthly || 0);
  const monthsNeeded = monthlyMinor > 0 ? Math.ceil(leftMinor / monthlyMinor) : null;
  const finish =
    monthsNeeded === null
      ? 'Set a monthly amount'
      : monthsNeeded > 1200
        ? 'Over 100 years'
        : label(shift(today, 0, monthsNeeded), { month: 'short', year: 'numeric' });

  return {
    savedMinor,
    targetMinor,
    leftMinor,
    progress,
    hasDeadline: false,
    daysLeft: null,
    neededPerWeekMinor: monthlyMinor > 0 ? Math.round((monthlyMinor * 12) / 52) : 0,
    neededPerMonthMinor: monthlyMinor,
    status: monthlyMinor > 0 ? 'On track' : 'Behind',
    onTrack: monthlyMinor > 0,
    estimatedFinish: finish,
  };
}
