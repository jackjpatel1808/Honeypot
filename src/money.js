export const categories = ['Food', 'Bills', 'Shopping', 'Travel', 'Other'];
export const colors = ['#2457c5', '#2f9e73', '#ee7a35', '#8b6be0', '#e3b23c'];
export const sum = (values) => values.reduce((a, b) => a + b, 0);
const formatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
export const money = (value) => (value < 0 ? '−' : '') + '₹' + formatter.format(Math.abs(value) / 100);

// Store money as integer paise, including when a bill has fractional rupees.
export function paise(input) {
  const value = String(input).trim();
  if (!/^\d{1,10}(\.\d{0,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export const dateKey = (date) =>
  [
    date.getFullYear(),
    ...[date.getMonth() + 1, date.getDate()].map((v) => String(v).padStart(2, '0')),
  ].join('-');
export const dateOf = (key) => new Date(key + 'T12:00:00');
export function validDate(key) {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) && dateKey(dateOf(key)) === key;
}
export function shift(key, days = 0, months = 0) {
  const date = dateOf(key);
  if (months) date.setMonth(date.getMonth() + months, 1);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}
export const label = (key, format = { day: 'numeric', month: 'short' }) =>
  dateOf(key).toLocaleDateString('en-GB', format);
export const monthName = (key) => label(key, { month: 'long', year: 'numeric' });
export const monthOf = (key) => key.slice(0, 7);
export const dayOf = (key) => Number(key.slice(-2));
export const lastDay = (key) => shift(key, -1, 1);
export const byDate = (a, b) =>
  b.date.localeCompare(a.date) || (b.createdAt ?? 0) - (a.createdAt ?? 0) || b.time - a.time;
export const total = (rows) => sum(rows.map((row) => row.amount));
export function splitBudget(limit) {
  const parts = [28, 24, 14, 12].map((percent) => Math.floor((limit * percent) / 100));
  return [...parts, limit - sum(parts)];
}
export function createProfile(name, opening, budget) {
  return { name, currency: 'INR', opening, limits: splitBudget(budget), entries: [], bills: [], goal: null };
}
export function demo() {
  const rows = [
    [24, 'Food', 420, 'Dinner at Saffron'],
    [24, 'Travel', 268, 'Cab to office'],
    [23, 'Shopping', 1260, 'Groceries'],
    [22, 'Bills', 2140, 'Electricity bill'],
    [22, 'Income', 15000, 'Freelance payment'],
    [23, 'Food', 180, 'Coffee'],
    [21, 'Travel', 940, 'Train tickets'],
    [20, 'Shopping', 1760, 'Gifts'],
    [19, 'Food', 2480, 'Weekend dinner'],
    [18, 'Food', 1320, 'Lunch'],
    [17, 'Food', 3000, 'Family dinner'],
    [15, 'Travel', 3082, 'Train tickets'],
    [13, 'Bills', 2946, 'Utilities'],
    [11, 'Other', 2860, 'Repairs'],
    [9, 'Food', 4040, 'Meals'],
    [5, 'Bills', 4209, 'Utilities'],
    [3, 'Shopping', 4845, 'Clothing'],
  ];
  return {
    ...createProfile('Jainish', 14700000, 5000000),
    demo: true,
    entries: rows.map(([day, category, amount, note], i) => ({
      id: String(i),
      date: '2026-12-' + String(day).padStart(2, '0'),
      time: 800 - i,
      category,
      amount: amount * 100, currency:'INR',
      note,
      account: 'Savings account',
    })),
    bills: [
      ['Internet', 999, '2026-12-27'],
      ['Phone', 399, '2026-12-29'],
      ['Water', 650, '2026-12-30'],
      ['Salary', 105000, '2027-01-01'],
    ].map(([name, amount, date], i) => ({
      id: String(i),
      name,
      amount: amount * 100, currency:'INR',
      date,
      income: i === 3,
    })),
    goal: {
      name: 'Goa trip', currency:'INR',
      start: '2026-06-01',
      target: 6000000,
      monthly: 600000,
      auto: true,
      next: '2027-01-02',
      moves: [6000, 6000, 6000, 5500, 7000, 5500, 6000].map((amount, i) => ({
        date: '2026-' + String(i + 6).padStart(2, '0') + '-02',
        amount: amount * 100, currency:'INR',
        planned: true,
      })),
    },
  };
}
export function stats(profile, today) {
  const { entries, goal, limits, opening, bills } = profile;
  const month = monthOf(today);
  const expenses = entries.filter((e) => e.category !== 'Income');
  const current = expenses.filter((e) => monthOf(e.date) === month);
  const spent = total(current);
  const used = categories.map((c) => total(current.filter((e) => e.category === c)));
  const budget = sum(limits);
  const moves = goal?.moves || [];
  const saved = total(moves);
  const balance =
    opening + total(entries.filter((e) => e.category === 'Income')) - total(expenses) - saved;
  const transfers = total(moves.filter((m) => monthOf(m.date) === month && !m.planned));
  const remaining = budget - spent - transfers;
  const safe = Math.min(balance, remaining);
  const end = lastDay(today);
  const days = dayOf(end) - dayOf(today);
  const daily = Math.round(spent / dayOf(today));
  const upcoming = bills.slice().sort((a, b) => a.date.localeCompare(b.date));
  const due = total(upcoming.filter((b) => !b.income && b.date <= end));
  const dailySpend = new Map();
  for (const e of expenses) dailySpend.set(e.date, (dailySpend.get(e.date) || 0) + e.amount);
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = shift(today, i - 6);
    return { date, amount: dailySpend.get(date) || 0 };
  });
  const previous = sum(week.map(({ date }) => dailySpend.get(shift(date, -7)) || 0));
  const percent = budget ? Math.round((spent / budget) * 100) : 0;
  const suggestion = goal ? Math.max(0, Math.min(200000, goal.target - saved, safe - due)) : 0;
  return {
    today,
    week,
    previous,
    used,
    spent,
    budget,
    balance,
    saved,
    safe,
    remaining,
    percent,
    upcoming,
    due,
    end,
    days,
    daily,
    dailySpend,
    suggestion,
  };
}
export function autoSave(profile, today) {
  const goal = profile.goal;
  if (!goal?.auto || goal.next > today) return profile;
  const moves = goal.moves.slice();
  let next = goal.next;
  let available = stats(profile, today).balance;
  let left = goal.target - total(moves);
  while (next <= today && left > 0) {
    const amount = Math.min(left, goal.monthly);
    if (available < amount) break;
    moves.push({ date: next, amount, currency:goal.currency??profile.currency, planned: true });
    left -= amount;
    available -= amount;
    next = shift(next, 1, 1);
  }
  return moves.length === goal.moves.length ? profile : { ...profile, goal: { ...goal, moves, next } };
}
export function billTotal(lines) {
  const text = lines.join('\n');
  const totals = [
    ...text.matchAll(
      /\b(grand total|amount due|total payable|net amount|total|balance due)\b[\s:₹.=-]*(?:inr|rs\.?)?\s*₹?\s*([\d,]+(?:\.\d{1,2})?)/gi,
    ),
  ];
  const match = totals.find((m) => m[1].toLowerCase() !== 'total') || totals.at(-1);
  return match ? paise(match[2].replaceAll(',', '')) : null;
}
