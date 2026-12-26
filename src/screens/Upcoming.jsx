import { useEffect, useRef, useState } from 'react';
import { useBook } from '../store';
import { categories, label, paise, validDate } from '../money';
import { formatAmount } from '../domain/entryDraft';
import {
  RECURRING_FREQUENCIES,
  computeSubscriptionsSummary,
  frequencyLabel,
  getTomorrowReminders,
  getUpcomingCharges,
} from '../domain/recurring';
import { getUpcomingInstallments } from '../domain/obligations';
import { useRouter } from '../router';
import {
  Page,
  T,
  Tap,
  Button,
  Sheet,
  Field,
  Segments,
  Icon,
  FloatingGlows,
  card,
  center,
  between,
  row,
  circle,
  ink,
  muted,
  blue,
  green,
  red,
  bg,
} from '../ui';

const RULE_CATEGORY_OPTIONS = [...new Set([...categories, 'Bills', 'Rent', 'Utilities', 'Phone & Internet', 'Entertainment'])];

export default function Upcoming() {
  const {
    profile: p,
    today,
    addRecurringRule,
    updateRecurringRule,
    deleteRecurringRule,
  } = useBook();
  const { push } = useRouter();
  const [editing, setEditing] = useState(null);
  const notifiedRef = useRef(new Set());

  const mainCurrency = (p.currency || 'INR').toUpperCase();
  const recurringRules = p.recurringRules || [];
  const allScheduled = [...(p.bills || []), ...recurringRules];

  const summary = computeSubscriptionsSummary(recurringRules, today, mainCurrency, p.entries || []);
  const reminders = getTomorrowReminders(allScheduled, today, mainCurrency);
  const { items: recurringItems } = getUpcomingCharges(allScheduled, today, 3, p.entries || []);
  const installmentItems = getUpcomingInstallments(
    p.installmentPlans || [],
    p.installmentPayments || [],
    today,
    3,
  );
  const mergedItems = [...recurringItems, ...installmentItems].sort(
    (a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name),
  );
  const groupMap = new Map();
  for (const item of mergedItems) {
    if (!groupMap.has(item.monthKey)) {
      groupMap.set(item.monthKey, {
        monthKey: item.monthKey,
        title: label(item.date, { month: 'long', year: 'numeric' }),
        items: [],
      });
    }
    groupMap.get(item.monthKey).items.push(item);
  }
  const groups = [...groupMap.values()];

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;
    for (const r of reminders) {
      if (notifiedRef.current.has(r.key)) continue;
      notifiedRef.current.add(r.key);
      try {
        new window.Notification('Upcoming charge', { body: r.message });
      } catch {
        // Ignore browser notification errors.
      }
    }
  }, [reminders]);

  const accounts = (p.accounts || [])
    .filter((a) => typeof a === 'string' || !a.archived)
    .map((a) => (typeof a === 'string' ? a : a.name))
    .filter(Boolean);

  function saveRule(rule) {
    if (rule.id && recurringRules.some((r) => r.id === rule.id)) {
      updateRecurringRule(rule.id, rule);
    } else {
      addRecurringRule(rule);
    }
    setEditing(null);
  }

  function removeRule(id) {
    deleteRecurringRule(id);
    setEditing(null);
  }

  return (
    <Page
      title="Upcoming"
      detail
      gap={10}
      action={
        <Tap
          label="Add recurring rule"
          onPress={() =>
            setEditing({
              type: 'expense',
              income: false,
              frequency: 'monthly',
              intervalCount: 1,
              date: today,
              currency: mainCurrency,
              account: accounts[0] || 'Savings account',
              category: 'Bills',
              lastDayOfMonth: false,
              dayOfMonth: Number.parseInt(today.slice(8, 10), 10) || 1,
              active: true,
            })
          }
          style={circle(44)}
        >
          <Icon name="Add" />
        </Tap>
      }
    >
      {reminders.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {reminders.map((r) => (
            <div
              key={r.key}
              style={{
                ...row,
                gap: 10,
                backgroundColor: r.income ? '#e4f3e9' : '#fcf1dc',
                borderRadius: 20,
                padding: '12px 14px',
              }}
            >
              <Icon name="Bell" size={16} color={r.income ? green : '#8b5400'} />
              <T size={13} font="Medium" color={r.income ? green : '#8b5400'} style={{ flex: 1 }}>
                {r.message}
              </T>
            </div>
          ))}
        </div>
      )}

      <div
        style={{
          position: 'relative',
          background: 'linear-gradient(180deg, #1e46a9 0%, #4266ca 56%, #94b5ee 100%)',
          borderRadius: 28,
          padding: 20,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <FloatingGlows prefix="upcoming" radius={28} />
        <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <T size={12} color="#e5eeff">
            Subscriptions summary
          </T>
          <T font="News" size={20} color="white" style={{ lineHeight: '26px' }}>
            {summary.headline}
          </T>
        </div>
        <div
          style={{
            ...card,
            position: 'relative',
            zIndex: 1,
            borderRadius: 22,
            padding: 14,
            ...between,
            gap: 8,
          }}
        >
          {[
            ['Active', String(summary.count), ink],
            ['Monthly', formatAmount(summary.monthlyMinor, mainCurrency), ink],
            ['Yearly', formatAmount(summary.yearlyMinor, mainCurrency), ink],
          ].map(([k, v, c], i) => (
            <div
              key={k}
              style={{
                flex: 1,
                minWidth: 0,
                paddingLeft: i ? 10 : 0,
                borderLeft: i ? '1px solid #eee' : 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <T size={11} color={muted}>
                {k}
              </T>
              <T
                font="Semi"
                size={15}
                color={c}
                numberOfLines={1}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {v}
              </T>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ ...between, paddingLeft: 4, paddingRight: 4 }}>
          <T font="Semi" size={16}>
            Subscriptions & paychecks
          </T>
          <T size={12} color={muted}>
            {recurringRules.length} rules
          </T>
        </div>

        {recurringRules.length === 0 ? (
          <div style={{ ...card, ...center, flexDirection: 'column', gap: 10, padding: 20 }}>
            <T color={muted} style={{ textAlign: 'center' }}>
              No recurring rules yet. Add subscriptions, bills, or paychecks to log them automatically.
            </T>
            <Button
              onPress={() =>
                setEditing({
                  type: 'expense',
                  income: false,
                  frequency: 'monthly',
                  intervalCount: 1,
                  date: today,
                  currency: mainCurrency,
                  account: accounts[0] || 'Savings account',
                  category: 'Bills',
                  lastDayOfMonth: false,
                  dayOfMonth: Number.parseInt(today.slice(8, 10), 10) || 1,
                  active: true,
                })
              }
            >
              Add recurring rule
            </Button>
          </div>
        ) : (
          <div style={{ ...card, padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {recurringRules.map((rule, idx) => {
              const isIncome = rule.type === 'income' || !!rule.income;
              const isPaused = rule.active === false || rule.active === 0;
              return (
                <Tap
                  key={rule.id}
                  onPress={() => setEditing({ ...rule, income: isIncome, active: !isPaused })}
                  style={{
                    ...between,
                    width: '100%',
                    padding: '12px 10px',
                    borderRadius: 16,
                    borderTop: idx > 0 ? '1px solid #f0f0ee' : 'none',
                    gap: 10,
                    opacity: isPaused ? 0.58 : 1,
                  }}
                >
                  <div style={{ ...row, gap: 10, flex: 1, minWidth: 0 }}>
                    <div
                      style={circle(
                        38,
                        isIncome ? '#e4f3e9' : '#eff1fd',
                      )}
                    >
                      <Icon
                        name={isIncome ? 'Income' : 'Bills'}
                        size={16}
                        color={isIncome ? green : blue}
                      />
                    </div>
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <T font="Medium" numberOfLines={1}>
                        {rule.name}
                      </T>
                      <T size={11} color={muted} numberOfLines={1}>
                        {frequencyLabel(rule)}
                        {isPaused ? ' · Paused' : ''}
                        {rule.endDate ? ` · Ends ${label(rule.endDate)}` : ''}
                      </T>
                    </div>
                  </div>
                  <T
                    font="Semi"
                    size={14}
                    color={isIncome ? green : red}
                    style={{ fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}
                  >
                    {isIncome ? '+' : '−'}
                    {formatAmount(rule.amount, rule.currency || mainCurrency)}
                  </T>
                </Tap>
              );
            })}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ ...between, paddingLeft: 4, paddingRight: 4 }}>
          <T font="Semi" size={16}>
            Upcoming charges
          </T>
          <T size={12} color={muted}>
            Next 3 months
          </T>
        </div>

        {groups.length === 0 ? (
          <div style={{ ...card, ...center, padding: 20 }}>
            <T color={muted}>No upcoming charges scheduled.</T>
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.monthKey} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ ...between, paddingLeft: 6, paddingRight: 6, marginTop: 4 }}>
                <T size={12} font="Semi" color={muted}>
                  {group.title}
                </T>
                <T size={11} color={muted}>
                  {group.items.length} item{group.items.length === 1 ? '' : 's'}
                </T>
              </div>
              <div style={{ ...card, padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
                {group.items.map((item, idx) => (
                  <Tap
                    key={item.key}
                    onPress={item.kind === 'installment' ? () => push('/debts') : undefined}
                    disabled={item.kind !== 'installment'}
                    style={{
                      ...between,
                      width: '100%',
                      padding: '11px 10px',
                      borderTop: idx > 0 ? '1px solid #f0f0ee' : 'none',
                      gap: 10,
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <T font="Medium" numberOfLines={1}>
                        {item.name}
                      </T>
                      <T size={11} color={item.overdue ? red : muted} numberOfLines={1}>
                        {label(item.date)} ·{' '}
                        {item.kind === 'installment'
                          ? `EMI · ${formatAmount(item.remainingMinor, item.currency || mainCurrency)} left`
                          : frequencyLabel(item)}
                      </T>
                    </div>
                    <T
                      font="Semi"
                      size={14}
                      color={item.income ? green : red}
                      style={{ fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}
                    >
                      {item.income ? '+' : '−'}
                      {formatAmount(item.amount, item.currency || mainCurrency)}
                    </T>
                  </Tap>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      {editing && (
        <RuleFormSheet
          rule={editing}
          accounts={accounts}
          mainCurrency={mainCurrency}
          onSave={saveRule}
          onDelete={editing.id ? () => removeRule(editing.id) : null}
          onClose={() => setEditing(null)}
        />
      )}
    </Page>
  );
}

function RuleFormSheet({ rule, accounts, mainCurrency, onSave, onDelete, onClose }) {
  const [kind, setKind] = useState(rule.income ? 'Income' : 'Expense');
  const [name, setName] = useState(rule.name || '');
  const [amount, setAmount] = useState(rule.amount ? String(rule.amount / 100) : '');
  const [frequency, setFrequency] = useState(rule.frequency || 'monthly');
  const [intervalCount, setIntervalCount] = useState(String(rule.intervalCount || 2));
  const [monthlyMode, setMonthlyMode] = useState(rule.lastDayOfMonth ? 'Last day' : 'Specific day');
  const [dayOfMonth, setDayOfMonth] = useState(
    String(rule.dayOfMonth || Number.parseInt((rule.date || '').slice(8, 10), 10) || 1),
  );
  const [date, setDate] = useState(rule.date || '');
  const [endDate, setEndDate] = useState(rule.endDate || '');
  const [account, setAccount] = useState(rule.account || accounts[0] || 'Savings account');
  const [category, setCategory] = useState(rule.category && rule.category !== 'Income' ? rule.category : 'Bills');
  const [status, setStatus] = useState(rule.active === false ? 'Paused' : 'Active');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const amountMinor = paise(amount);
  const isIncome = kind === 'Income';
  const parsedInterval = Math.max(1, Number.parseInt(intervalCount, 10) || 1);
  const parsedDay = Math.min(31, Math.max(1, Number.parseInt(dayOfMonth, 10) || 1));
  const validEnd = !endDate.trim() || (validDate(endDate.trim()) && endDate.trim() >= date);
  const canSave = !!name.trim() && amountMinor > 0 && validDate(date) && validEnd;

  return (
    <Sheet title={rule.id ? 'Edit recurring rule' : 'New recurring rule'} onClose={onClose}>
      <Segments options={['Expense', 'Income']} value={kind} onChange={setKind} />
      <Field title="Name" placeholder={isIncome ? 'e.g. Salary' : 'e.g. Netflix'} value={name} onChangeText={setName} />
      <Field
        title={`Amount (${rule.currency || mainCurrency})`}
        placeholder="499"
        value={amount}
        onChangeText={setAmount}
        inputMode="decimal"
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <T size={13} color={muted}>
          Repeat frequency
        </T>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {RECURRING_FREQUENCIES.map((opt) => {
            const active = frequency === opt.value;
            return (
              <Tap
                key={opt.value}
                onPress={() => setFrequency(opt.value)}
                style={{
                  padding: '8px 12px',
                  borderRadius: 16,
                  backgroundColor: active ? ink : bg,
                }}
              >
                <T size={12} font="Medium" color={active ? 'white' : ink}>
                  {opt.label}
                </T>
              </Tap>
            );
          })}
        </div>
      </div>

      {frequency === 'every_n_weeks' && (
        <Field
          title="Every how many weeks?"
          value={intervalCount}
          onChangeText={setIntervalCount}
          inputMode="numeric"
        />
      )}

      {frequency === 'monthly' && (
        <>
          <Segments
            options={['Specific day', 'Last day']}
            value={monthlyMode}
            onChange={setMonthlyMode}
          />
          {monthlyMode === 'Specific day' && (
            <Field
              title="Day of month (1–31)"
              value={dayOfMonth}
              onChangeText={setDayOfMonth}
              inputMode="numeric"
            />
          )}
        </>
      )}

      <Field title="Start date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
      <Field
        title="End date (optional, YYYY-MM-DD)"
        placeholder="Leave blank for no end date"
        value={endDate}
        onChangeText={setEndDate}
      />

      {accounts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <T size={13} color={muted}>
            Account
          </T>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {accounts.map((acc) => {
              const active = account === acc;
              return (
                <Tap
                  key={acc}
                  onPress={() => setAccount(acc)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: 16,
                    backgroundColor: active ? '#eff1fd' : bg,
                  }}
                >
                  <T size={12} font="Medium" color={active ? blue : ink}>
                    {acc}
                  </T>
                </Tap>
              );
            })}
          </div>
        </div>
      )}

      {!isIncome && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <T size={13} color={muted}>
            Category
          </T>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {RULE_CATEGORY_OPTIONS.map((cat) => {
              const active = category === cat;
              return (
                <Tap
                  key={cat}
                  onPress={() => setCategory(cat)}
                  style={{
                    padding: '7px 11px',
                    borderRadius: 16,
                    backgroundColor: active ? '#eff1fd' : bg,
                  }}
                >
                  <T size={12} font="Medium" color={active ? blue : ink}>
                    {cat}
                  </T>
                </Tap>
              );
            })}
          </div>
        </div>
      )}

      {rule.id && (
        <Segments options={['Active', 'Paused']} value={status} onChange={setStatus} />
      )}

      <Button
        disabled={!canSave}
        onPress={() =>
          onSave({
            ...(rule.id ? { id: rule.id } : {}),
            name: name.trim(),
            type: isIncome ? 'income' : 'expense',
            income: isIncome,
            amount: amountMinor,
            currency: (rule.currency || mainCurrency).toUpperCase(),
            frequency,
            intervalCount: frequency === 'every_n_weeks' ? parsedInterval : 1,
            date,
            endDate: endDate.trim() || null,
            account,
            category: isIncome ? 'Income' : category,
            lastDayOfMonth: frequency === 'monthly' && monthlyMode === 'Last day',
            dayOfMonth:
              frequency === 'monthly' && monthlyMode === 'Specific day' ? parsedDay : null,
            active: status === 'Active',
          })
        }
      >
        Save recurring rule
      </Button>

      {onDelete && (
        <Button
          light
          onPress={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
        >
          {confirmDelete ? 'Confirm removal' : 'Remove rule'}
        </Button>
      )}
    </Sheet>
  );
}
