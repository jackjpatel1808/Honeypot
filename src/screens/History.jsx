import { useState } from 'react';
import { useBook } from '../store';
import { useRouter } from '../router';
import { money, label, dayOf, categories } from '../money';
import {
  Page,
  T,
  Tap,
  Icon,
  DayGroupedLog,
  LogFilterSheet,
  Sheet,
  Badge,
  Segments,
  Field,
  card,
  between,
  circle,
  row,
  ink,
  muted,
  blue,
  bg,
} from '../ui';
import { Ticks } from '../charts';
import { countActiveFilters, filterLogEntries } from '../domain/ledgerView';

export default function History() {
  const { params, push } = useRouter();
  const { profile: p, summary: s, deleteEntryWithUndo } = useBook();
  const [filter, setFilter] = useState('All');
  const [query, setQuery] = useState(params.search || '');
  const [open, setOpen] = useState(!!params.search);
  const [filterOpen, setFilterOpen] = useState(false);
  const [extraFilters, setExtraFilters] = useState({
    account: '',
    category: '',
    tag: '',
    minMinor: null,
    maxMinor: null,
  });

  const mainCurrency = (p.currency || 'INR').toUpperCase();
  const activeFilterCount = countActiveFilters(extraFilters);
  const entries = filterLogEntries(p.entries, {
    ...extraFilters,
    query,
    kind: filter,
  });
  const accountOptions = [
    ...new Set((p.accounts || []).map((a) => (typeof a === 'string' ? a : a.name)).filter(Boolean)),
  ];
  const categoryOptions = [...new Set((p.entries || []).map((e) => e.category).filter(Boolean))];
  const tagOptions = [
    ...new Set([...(p.tags || []), ...(p.entries || []).flatMap((e) => e.tags || [])]),
  ];

  const over = s.used.findIndex((value, i) => value > p.limits[i]);
  const bill = s.upcoming.find((b) => !b.income);
  const checks = [];
  if (over >= 0) {
    checks.push([
      categories[over],
      categories[over] + ' is ' + money(s.used[over] - p.limits[over]) + ' over budget',
      '/budgets',
    ]);
  }
  if (bill) {
    checks.push([
      'Bills',
      bill.name + ' bill of ' + money(bill.amount) + ' due ' + label(bill.date),
      '/forecast',
    ]);
  }
  if (s.suggestion) {
    checks.push(['Goal', 'Move ' + money(s.suggestion) + ' to your ' + p.goal.name, '/goal']);
  }
  const progress = Math.round((dayOf(s.today) / dayOf(s.end)) * 100);

  return (
    <Page
      title="History"
      gap={6}
      action={
        <div style={{ ...row, gap: 8 }}>
          <Tap label="Import and export" style={circle(44)} onPress={() => push('/data')}>
            <Icon name="Download" />
          </Tap>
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
        </div>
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
        <div style={{ ...card, padding: 6, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ ...row, padding: 10, gap: 12 }}>
            <div style={circle(44, '#3384be')}>
              <Icon name="Case" color="white" />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <T font="Semi" size={15}>
                {label(s.today, { month: 'long' })} check-in
              </T>
              <T size={12} color={muted}>
                {checks.length} {checks.length === 1 ? 'thing' : 'things'} to review
              </T>
            </div>
            <T size={12} font="Medium" style={{ backgroundColor: bg, padding: 8, borderRadius: 16 }}>
              {s.days} days left
            </T>
          </div>
          <div style={{ ...row, gap: 14, paddingLeft: 10, paddingRight: 10, paddingBottom: 6 }}>
            {[
              ['Month passed', progress, '#3880bc'],
              ['Budget used', s.percent, '#ee7a35'],
            ].map(([name, percent, color]) => (
              <div key={name} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={between}>
                  <T size={12} color={muted}>
                    {name}
                  </T>
                  <T font="Medium" size={12}>
                    {percent}%
                  </T>
                </div>
                <Ticks count={28} height={15} color={color} value={percent / 100} />
              </div>
            ))}
          </div>
          {!!checks.length && (
            <div
              style={{
                backgroundColor: '#f4f5f7',
                borderRadius: 20,
                paddingLeft: 12,
                paddingRight: 12,
                paddingTop: 4,
                paddingBottom: 4,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {checks.map(([icon, text, path]) => (
                <Tap
                  style={{ ...row, width: '100%', gap: 12, minHeight: 44 }}
                  key={text}
                  onPress={() => push(path)}
                >
                  <Badge name={icon} size={28} />
                  <T size={13} style={{ flex: 1 }}>
                    {text}
                  </T>
                </Tap>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ ...between, paddingLeft: 6, marginTop: 4, gap: 8 }}>
        <Tap
          label="Filter history"
          onPress={() => setFilterOpen(true)}
          style={{
            ...row,
            gap: 5,
            height: 32,
            paddingLeft: 10,
            paddingRight: 11,
            borderRadius: 16,
            backgroundColor: activeFilterCount > 0 ? '#eff1fd' : 'white',
          }}
        >
          <Icon name="Case" size={13} color={activeFilterCount > 0 ? blue : muted} />
          <T size={11} font="Medium" color={activeFilterCount > 0 ? blue : ink}>
            {activeFilterCount > 0 ? `Filter (${activeFilterCount})` : 'Filter'}
          </T>
        </Tap>
        <div style={{ minWidth: 204 }}>
          <Segments options={['All', 'Spent', 'Income']} value={filter} onChange={setFilter} />
        </div>
      </div>

      <DayGroupedLog
        entries={entries}
        mainCurrency={mainCurrency}
        onDelete={deleteEntryWithUndo}
      />

      {filterOpen && (
        <Sheet title="Filter history" onClose={() => setFilterOpen(false)}>
          <LogFilterSheet
            filters={extraFilters}
            accounts={accountOptions}
            categories={categoryOptions}
            tags={tagOptions}
            onApply={(next) => {
              setExtraFilters(next);
              setFilterOpen(false);
            }}
            onClear={() => {
              setExtraFilters({ account: '', category: '', tag: '', minMinor: null, maxMinor: null });
              setFilterOpen(false);
            }}
          />
        </Sheet>
      )}
    </Page>
  );
}
