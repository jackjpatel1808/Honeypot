import { useState } from 'react';
import { useBook } from '../store';
import { useRouter } from '../router';
import { randomUUID } from '../uuid';
import {
  T,
  Page,
  Tap,
  Field,
  Sheet,
  Segments,
  Button,
  Icon,
  card,
  row,
  between,
  circle,
  muted,
  green,
  red,
  bg,
} from '../ui';
import { money, paise, validDate, dateOf, label, categories } from '../money';
import { BudgetLineChart } from '../charts';
import { DEFAULT_BUDGET_CONFIG, computeBudgetForecast } from '../domain/budgets';

export default function Forecast() {
  const { profile: p, summary: s, update } = useBook();
  const { push } = useRouter();
  const [edit, setEdit] = useState(null);
  const mainCurrency = (p.currency || 'INR').toUpperCase();
  const forecast = computeBudgetForecast({
    entries: p.entries || [],
    bills: p.bills || [],
    categoryNames: categories,
    categoryLimits: p.limits || [],
    today: s.today,
    config: { ...DEFAULT_BUDGET_CONFIG, ...(p.budgetConfig || {}) },
    currency: mainCurrency,
  });
  const projected = forecast.projectedEndMinor;
  const onTrack = forecast.onTrack;

  function commit(bill, pay = false) {
    const bills = p.bills.filter((b) => b.id !== edit.id);
    const patch = { bills: bill ? [...bills, bill] : bills };
    if (pay) {
      const now = new Date();
      patch.entries = [
        {
          id: randomUUID(),
          timestamp: now.getTime(),
          currency: edit.currency ?? p.currency,
          source: 'typed',
          createdAt: now.getTime(),
          time: now.getHours() * 60 + now.getMinutes(),
          note: edit.name,
          date: s.today,
          category: edit.income ? 'Income' : 'Bills',
          amount: edit.amount,
          account: 'Savings account',
        },
        ...p.entries,
      ];
    }
    update(patch);
    setEdit(null);
  }

  return (
    <Page title="Forecast" gap={8} detail>
      <div
        style={{
          ...card,
          borderRadius: 28,
          paddingTop: 24,
          minHeight: 308,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={between}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <T size={13} color={muted}>
              Budget left
            </T>
            <T size={24} numberOfLines={1} font="Semi">
              {money(forecast.leftMinor)} → {money(projected)}
            </T>
          </div>
          <div
            style={{
              ...row,
              alignSelf: 'flex-start',
              gap: 6,
              borderRadius: 20,
              backgroundColor: onTrack ? '#e4f3e9' : '#fce5ea',
              paddingLeft: 12,
              paddingRight: 12,
              height: 30,
              flexShrink: 0,
            }}
          >
            <span style={circle(8, onTrack ? '#2f9e73' : red)} />
            <T size={12} color={onTrack ? green : red} font="Medium">
              {onTrack ? 'On track' : 'At risk'}
            </T>
          </div>
        </div>
        <BudgetLineChart forecast={forecast} currency={mainCurrency} />
      </div>

      <T font="News" size={21} style={{ padding: '8px 8px', lineHeight: '28px' }}>
        {forecast.statusText}
      </T>

      <div style={{ ...between, paddingLeft: 6, paddingRight: 6 }}>
        <T font="Semi" size={15}>
          Coming up
        </T>
        <Tap label="Add scheduled payment" onPress={() => setEdit({ date: s.today })} style={circle(34)}>
          <Icon name="Add" />
        </Tap>
      </div>

      {s.upcoming.map((b) => {
        const n = Math.round((dateOf(b.date) - dateOf(s.today)) / 86400000);
        return (
          <Tap
            key={b.id}
            style={{
              ...between,
              width: '100%',
              backgroundColor: 'white',
              minHeight: 58,
              borderRadius: 20,
              paddingLeft: 14,
              paddingRight: 14,
              gap: 12,
            }}
            onPress={() => setEdit(b)}
          >
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
              <T font="Medium" numberOfLines={1}>
                {b.name}
              </T>
              <T size={12} color={muted}>
                {label(b.date)} · {money(b.amount)}
              </T>
            </div>
            <T
              size={12}
              font="Medium"
              color={b.income ? green : n < 0 ? red : n <= 3 ? '#8b5400' : muted}
              style={{
                backgroundColor: b.income ? '#e4f3e9' : n <= 3 ? '#fcf1dc' : bg,
                borderRadius: 18,
                padding: '5px 10px',
                flexShrink: 0,
              }}
            >
              {n < 0 ? 'Overdue' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : 'In ' + n + ' days'}
            </T>
          </Tap>
        );
      })}

      {!s.upcoming.length && (
        <Button light onPress={() => setEdit({ date: s.today })}>
          Schedule a bill or income
        </Button>
      )}

      <Button light style={{ backgroundColor: 'white' }} onPress={() => push('/upcoming')}>
        Subscriptions & recurring
      </Button>

      {edit && <BillForm item={edit} save={commit} close={() => setEdit(null)} />}
    </Page>
  );
}

function BillForm({ item, save, close }) {
  const [name, setName] = useState(item.name || '');
  const [date, setDate] = useState(item.date);
  const [amount, setAmount] = useState(item.amount ? String(item.amount / 100) : '');
  const [type, setType] = useState(item.income ? 'Income' : 'Bill');
  const [confirm, setConfirm] = useState(false);

  return (
    <Sheet title={item.id ? 'Scheduled payment' : 'New payment'} onClose={close}>
      <Segments value={type} onChange={setType} options={['Bill', 'Income']} />
      <Field title="Name" value={name} onChangeText={setName} />
      <Field title="Amount (₹)" value={amount} onChangeText={setAmount} inputMode="decimal" />
      <Field title="Due date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
      <Button
        disabled={!name.trim() || !paise(amount) || !validDate(date)}
        onPress={() =>
          save({
            name: name.trim(),
            amount: paise(amount),
            date,
            income: type === 'Income',
            id: item.id || randomUUID(),
            currency: item.currency ?? 'INR',
          })
        }
      >
        Save payment
      </Button>
      {item.id && (
        <>
          <Button light onPress={() => save(null, true)}>
            {item.income ? 'Record income' : 'Mark paid'} · {money(item.amount)}
          </Button>
          <Button light onPress={() => (confirm ? save(null) : setConfirm(true))}>
            {confirm ? 'Confirm removal' : 'Remove payment'}
          </Button>
        </>
      )}
    </Sheet>
  );
}
