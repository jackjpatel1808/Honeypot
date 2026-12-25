import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useBook } from '../store';
import { money, label, dayOf, byDate, categories } from '../money';
import {
  Page,
  T,
  Tap,
  Icon,
  Transaction,
  Badge,
  Segments,
  Field,
  card,
  between,
  circle,
  row,
  muted,
  bg,
} from '../ui';
import { Ticks } from '../charts';

export default function History() {
  const { search } = useLocalSearchParams();
  const { profile: p, summary: s } = useBook();
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState(search || '');
  const [open, setOpen] = useState(!!search);
  const entries = p.entries
    .filter((e) => {
      const income = e.category === 'Income';
      if ((filter === 'Spent' && income) || (filter === 'Income' && !income)) return false;
      return [
        e.note,
        e.category,
        e.account,
        e.date,
        label(e.date),
        money(e.amount),
        String(e.amount / 100),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase());
    })
    .sort(byDate);
  const over = s.used.findIndex((value, i) => value > p.limits[i]);
  const bill = s.upcoming.find((b) => !b.income);
  const checks = [];
  if (over >= 0)
    checks.push([
      categories[over],
      categories[over] + ' is ' + money(s.used[over] - p.limits[over]) + ' over budget',
      '/budgets',
    ]);
  if (bill)
    checks.push([
      'Bills',
      bill.name + ' bill of ' + money(bill.amount) + ' due ' + label(bill.date),
      '/forecast',
    ]);
  if (s.suggestion)
    checks.push(['Goal', 'Move ' + money(s.suggestion) + ' to your ' + p.goal.name, '/goal']);
  const progress = Math.round((dayOf(s.today) / dayOf(s.end)) * 100);
  return (
    <Page
      title="History"
      gap={6}
      action={
        <Tap
          label="Search history"
          style={circle(44)}
          onPress={() => {
            setOpen(!open);
            setQuery('');
          }}
        >
          <Icon name="Search" />
        </Tap>
      }
    >
      {open ? (
        <Field
          autoFocus
          placeholder="Search name, date, amount or category"
          value={query}
          onChangeText={setQuery}
        />
      ) : (
        <View style={[card, { padding: 6, gap: 10 }]}>
          <View style={[row, { padding: 10, gap: 12 }]}>
            <View style={circle(44, '#3384be')}>
              <Icon name="Case" color="white" />
            </View>
            <View style={{ flex: 1 }}>
              <T font="Semi" size={15}>
                {label(s.today, { month: 'long' })} check-in
              </T>
              <T size={12} color={muted}>
                {checks.length} {checks.length === 1 ? 'thing' : 'things'} to review
              </T>
            </View>
            <T size={12} font="Medium" style={{ backgroundColor: bg, padding: 8, borderRadius: 16 }}>
              {s.days} days left
            </T>
          </View>
          <View style={[row, { gap: 14, paddingHorizontal: 10 }]}>
            {[
              ['Month passed', progress, '#3880bc'],
              ['Budget used', s.percent, '#ee7a35'],
            ].map(([name, percent, color]) => (
              <View key={name} style={{ flex: 1, gap: 6 }}>
                <View style={between}>
                  <T size={12} color={muted}>
                    {name}
                  </T>
                  <T font="Medium" size={12}>
                    {percent}%
                  </T>
                </View>
                <Ticks count={28} height={15} color={color} value={percent / 100} />
              </View>
            ))}
          </View>
          {!!checks.length && (
            <View
              style={{
                backgroundColor: '#f4f5f7',
                borderRadius: 20,
                paddingHorizontal: 12,
                paddingVertical: 4,
              }}
            >
              {checks.map(([icon, text, path]) => (
                <Tap
                  style={[row, { gap: 12, minHeight: 44 }]}
                  key={text}
                  onPress={() => router.push(path)}
                >
                  <Badge name={icon} size={28} />
                  <T size={13} style={{ flex: 1 }}>
                    {text}
                  </T>
                </Tap>
              ))}
            </View>
          )}
        </View>
      )}
      <View style={[between, { paddingLeft: 6, marginTop: 4 }]}>
        <T font="Semi" size={15}>
          Latest
        </T>
        <Segments options={['All', 'Spent', 'Income']} value={filter} onChange={setFilter} />
      </View>
      {entries.map((e) => (
        <Transaction entry={e} key={e.id} />
      ))}
      {!entries.length && (
        <T color={muted} style={{ margin: 16 }}>
          No entries found.
        </T>
      )}
    </Page>
  );
}
