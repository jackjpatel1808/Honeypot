import { useEffect, useRef, useState } from 'react';
import { useBook } from '../store';
import { useRouter } from '../router';
import {
  CurrencyPickerSheet,
  T,
  Page,
  Tap,
  Icon,
  Sheet,
  Button,
  Segments,
  Field,
  FloatingGlows,
  DayGroupedLog,
  LogFilterSheet,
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
} from '../ui';
import { money, label, dayOf, monthOf, shift } from '../money';
import { formatAmount } from '../domain/entryDraft';
import {
  computeHomeCards,
  computePeriodSummary,
  countActiveFilters,
  filterLogEntries,
  formatPctChange,
} from '../domain/ledgerView';
import { getUpcomingCharges } from '../domain/recurring';
import { maskAmountText } from '../domain/settings';

export default function Home() {
  const {
    profile: p,
    summary: s,
    select,
    update,
    deleteEntryWithUndo,
    fxCache,
    fxStatus,
    refreshFxRates,
    setMainCurrency,
    settings,
    lockNow,
  } = useBook();
  const hideAmounts = settings?.hideAmounts === true;
  const fmtMoney = (v) => maskAmountText(money(v), hideAmounts);
  const fmtAmt = (v, curr) => maskAmountText(formatAmount(v, curr), hideAmounts);
  const { push } = useRouter();
  const [menu, setMenu] = useState('');
  const [periodView, setPeriodView] = useState('Week');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState({ account: '', category: '', tag: '', minMinor: null, maxMinor: null });
  const [hoveredDay, setHoveredDay] = useState(null);
  const [pinnedDay, setPinnedDay] = useState(null);
  const [chartWidth, setChartWidth] = useState(300);
  const [width, setWidth] = useState(() => window.innerWidth);
  const chartRef = useRef(null);

  useEffect(() => {
    const onResize = () => {
      setWidth(window.innerWidth);
      if (chartRef.current) setChartWidth(chartRef.current.clientWidth);
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const compact = width < 360;
  const narrow = width < 390;
  const cardRadius = compact ? 24 : 30;
  const innerRadius = compact ? 18 : 24;
  const heroSize = compact ? 40 : narrow ? 46 : 54;
  const statSize = compact ? 14 : narrow ? 16 : 17;
  const barGap = compact ? 2 : 3;
  const activeDay = hoveredDay ?? pinnedDay;

  const mainCurrency = (p.currency || 'INR').toUpperCase();
  const periodSummary = computePeriodSummary(
    p.entries,
    s.today,
    periodView === 'Month' ? 'month' : 'week',
    mainCurrency,
  );
  const upcoming7dBills = getUpcomingCharges(
    [...(p.bills || []), ...(p.recurringRules || [])],
    s.today,
    1,
    p.entries || [],
  ).items.map((item) => ({
    id: item.key,
    name: item.name,
    date: item.date,
    amount: item.amount,
    currency: item.currency,
    income: item.income,
  }));
  const homeCards = computeHomeCards({
    accounts: p.accounts || [],
    entries: p.entries || [],
    transfers: p.transfers || [],
    bills: upcoming7dBills,
    debts: p.debts || [],
    today: s.today,
    mainCurrency,
  });
  const activeFilterCount = countActiveFilters(filters);
  const weekCutoff = shift(s.today, -6);
  const filteredLog = filterLogEntries(p.entries || [], {
    ...filters,
    query,
    fromDate: weekCutoff,
    toDate: s.today,
  });
  const accountOptions = [
    ...new Set((p.accounts || []).map((a) => (typeof a === 'string' ? a : a.name)).filter(Boolean)),
  ];
  const categoryOptions = [
    ...new Set((p.entries || []).map((e) => e.category).filter(Boolean)),
  ];
  const tagOptions = [
    ...new Set([...(p.tags || []), ...(p.entries || []).flatMap((e) => e.tags || [])]),
  ];
  const hour = p.demo ? 19 : new Date().getHours();
  const period = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const scan = () => push('/entry?scan=1');
  const goal = () => push('/goal');
  const suggest = s.suggestion > 0 && p.dismissed !== monthOf(s.today);
  const days = Array.from({ length: dayOf(s.end) }, (_, i) => shift(s.end, i + 1 - dayOf(s.end)));
  const values = days.map(
    (d) => s.dailySpend.get(d) || s.upcoming.find((b) => b.date === d && !b.income)?.amount || 0,
  );
  const maximum = Math.max(...values, 1);

  function move() {
    update({
      dismissed: monthOf(s.today),
      goal: {
        ...p.goal,
        moves: [...p.goal.moves, { date: s.today, amount: s.suggestion, currency: p.currency }],
      },
    });
    goal();
  }

  const title = (
    <Tap label="Account" onPress={() => setMenu('Account')} style={{ ...row, gap: 10, flex: 1, minWidth: 0 }}>
      <div
        style={{
          ...circle(44),
          background: 'linear-gradient(135deg, #a9cbff, #4774d3, #d8a5a1)',
        }}
      >
        <T color="white" font="Medium">
          {p.name[0].toUpperCase()}
        </T>
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <T size={11} color={muted}>
          Good {period}
        </T>
        <T numberOfLines={1} font="Title" size={20} style={{ maxWidth: '100%' }}>
          {p.name}
        </T>
      </div>
    </Tap>
  );

  return (
    <Page
      title={title}
      action={
        <div style={{ ...row, gap: 8 }}>
          <Tap label="Scan receipt" onPress={scan} style={circle(44)}>
            <Icon name="Scan" />
          </Tap>
          <Tap label="Upcoming bills" onPress={() => push('/upcoming')} style={circle(44)}>
            <Icon name="Bell" />
          </Tap>
        </div>
      }
    >
      <div
        style={{
          position: 'relative',
          background: 'linear-gradient(180deg, #1e46a9 0%, #4266ca 52%, #94b5ee 100%)',
          borderRadius: cardRadius,
          padding: compact ? 6 : 8,
          paddingTop: compact ? 16 : 22,
          overflow: 'hidden',
        }}
      >
        <FloatingGlows prefix="home" radius={cardRadius} />
        <Tap
          onPress={() => push('/forecast')}
          style={{
            ...center,
            position: 'relative',
            zIndex: 1,
            width: '100%',
            marginBottom: compact ? 12 : 16,
            paddingLeft: compact ? 10 : 16,
            paddingRight: compact ? 10 : 16,
            gap: 2,
          }}
        >
          <T color="#e5eeff" size={compact ? 13 : 14}>
            Safe to spend
          </T>
          <T
            font="Medium"
            color="white"
            size={heroSize}
            numberOfLines={1}
            style={{
              width: '100%',
              textAlign: 'center',
              lineHeight: `${Math.round(heroSize * 1.18)}px`,
              letterSpacing: -1.2,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {fmtMoney(s.safe)}
          </T>
          <T color="white" size={compact ? 11 : 12} numberOfLines={1}>
            until {label(s.end)} · {s.days} days
          </T>
        </Tap>

        <div
          style={{
            ...card,
            position: 'relative',
            zIndex: 1,
            padding: compact ? 12 : 15,
            borderRadius: innerRadius,
            display: 'flex',
            flexDirection: 'column',
            gap: compact ? 10 : 12,
          }}
        >
          <div style={{ ...between, alignItems: 'stretch' }}>
            {[
              ['Balance', s.balance, () => push('/balances')],
              ['Bills due', s.due, () => push('/forecast')],
              ['Saved', s.saved, goal],
            ].map(([name, value, fn], i) => (
              <Tap
                key={name}
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingTop: 2,
                  paddingBottom: 2,
                  paddingLeft: i === 0 ? 0 : compact ? 6 : 10,
                  paddingRight: i === 2 ? 0 : compact ? 6 : 10,
                  alignItems: ['flex-start', 'center', 'flex-end'][i],
                  justifyContent: 'center',
                  borderLeft: i ? '1px solid #eee' : 'none',
                }}
                onPress={fn}
              >
                <T size={compact ? 11 : 12} color="#30538f" numberOfLines={1}>
                  {name}
                </T>
                <T
                  numberOfLines={1}
                  font="Semi"
                  size={statSize}
                  style={{ maxWidth: '100%', fontVariantNumeric: 'tabular-nums' }}
                >
                  {fmtMoney(value)}
                </T>
              </Tap>
            ))}
          </div>

          <div ref={chartRef} style={{ position: 'relative' }}>
            {activeDay !== null &&
              (() => {
                const date = days[activeDay];
                const spentAmt = s.dailySpend.get(date) || 0;
                const bill = s.upcoming.find((b) => b.date === date && !b.income);
                const tipText =
                  label(date) +
                  ' · ' +
                  (spentAmt ? money(spentAmt) : bill ? 'Bill ' + money(bill.amount) : 'No spend');
                const estWidth = Math.min(chartWidth, Math.max(96, tipText.length * 6.4 + 18));
                const centerX = ((activeDay + 0.5) / days.length) * chartWidth;
                const left = Math.max(0, Math.min(chartWidth - estWidth, centerX - estWidth / 2));
                return (
                  <div
                    style={{
                      ...center,
                      position: 'absolute',
                      top: -6,
                      left,
                      height: 22,
                      paddingLeft: 9,
                      paddingRight: 9,
                      borderRadius: 11,
                      backgroundColor: '#111214',
                      zIndex: 4,
                      pointerEvents: 'none',
                    }}
                  >
                    <T size={10} font="Semi" color="white" numberOfLines={1}>
                      {tipText}
                    </T>
                  </div>
                );
              })()}

            <div
              style={{
                ...row,
                height: compact ? 64 : 70,
                paddingTop: 22,
                alignItems: 'flex-end',
                gap: barGap,
              }}
            >
              {days.map((date, i) => {
                const due = s.upcoming.some((b) => b.date === date && !b.income);
                const isActive = activeDay === i;
                const barH = values[i]
                  ? (compact ? 10 : 12) + (compact ? 32 : 36) * Math.sqrt(values[i] / maximum)
                  : compact
                    ? 12
                    : 14;
                const fill =
                  date === s.today
                    ? blue
                    : due
                      ? isActive
                        ? '#e56f24'
                        : '#ef9a62'
                      : date > s.today
                        ? isActive
                          ? '#cbd1dc'
                          : '#e9ebef'
                        : isActive
                          ? '#4266ca'
                          : '#bbceef';
                return (
                  <button
                    key={date}
                    type="button"
                    aria-label={`${label(date)} ${money(values[i])}`}
                    onMouseEnter={() => setHoveredDay(i)}
                    onMouseLeave={() => setHoveredDay((prev) => (prev === i ? null : prev))}
                    onClick={() => setPinnedDay((prev) => (prev === i ? null : i))}
                    className="hp-tap"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'flex-end',
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        height: barH,
                        borderRadius: compact ? 2 : 3,
                        backgroundColor: fill,
                        opacity: activeDay === null || isActive ? 1 : 0.42,
                        transition: 'opacity 140ms ease, background-color 140ms ease',
                      }}
                    />
                  </button>
                );
              })}
            </div>

            <Tap
              onPress={() => push('/insights')}
              label="Monthly spending chart"
              style={{ ...between, width: '100%', marginTop: 6, gap: 8 }}
            >
              <T size={10} color={muted} numberOfLines={1}>
                {label(days[0])}
              </T>
              <T size={10} color="#965423" numberOfLines={1}>
                Bills due
              </T>
              <T size={10} color={muted} numberOfLines={1}>
                {label(s.end)}
              </T>
            </Tap>
          </div>
        </div>
      </div>

      <div style={{ ...row, gap: 8 }}>
        {[
          ['Expense', 'Expense', () => push('/entry')],
          ['Receipt', 'Scan bill', scan],
          ['Forecast', 'Forecast', () => push('/forecast')],
          ['Goal', 'Goals', goal],
        ].map(([icon, name, fn]) => (
          <Tap
            key={name}
            style={{ ...center, height: 78, flex: 1, backgroundColor: 'white', borderRadius: 22, gap: 8 }}
            onPress={fn}
          >
            <Icon name={icon} />
            <T size={12} font="Medium">
              {name}
            </T>
          </Tap>
        ))}
      </div>

      {p.dismissed !== monthOf(s.today) && (
        <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 11, paddingBottom: 24 }}>
          <div
            style={{
              ...row,
              backgroundColor: '#eff1fd',
              borderRadius: 16,
              padding: '5px 10px',
              gap: 6,
              alignSelf: 'flex-start',
            }}
          >
            <Icon name="Spark" size={12} color={blue} />
            <T color="#264780" size={11} font="Medium">
              Suggestion
            </T>
          </div>
          <T font="News" size={20} style={{ lineHeight: '26px' }}>
            {suggest
              ? 'Move ' +
                money(s.suggestion) +
                ' to your ' +
                p.goal.name +
                '? You’d still have ' +
                money(Math.floor((s.safe - s.suggestion) / Math.max(1, s.days) / 100) * 100) +
                ' a day.'
              : p.goal
                ? 'Check your spending plan for the rest of the month.'
                : 'Set a savings goal and track your progress each month.'}
          </T>
          <div style={{ ...row, gap: 8 }}>
            <Button
              style={{ flex: 1.35, height: 44 }}
              onPress={suggest ? move : p.goal ? () => push('/budgets') : goal}
            >
              {suggest ? 'Move ' + money(s.suggestion) : p.goal ? 'View budgets' : 'Set a goal'}
            </Button>
            <Button
              style={{ flex: 1, height: 44 }}
              light
              onPress={() => update({ dismissed: monthOf(s.today) })}
            >
              Not now
            </Button>
          </div>
        </div>
      )}

      <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={between}>
          <T font="Semi" size={14}>
            {periodView === 'Week' ? 'This week' : 'This month'}
          </T>
          <div style={{ width: 148 }}>
            <Segments options={['Week', 'Month']} value={periodView} onChange={setPeriodView} />
          </div>
        </div>
        <div style={{ ...between, alignItems: 'stretch', gap: 8 }}>
          {[
            ['Net', periodSummary.netMinor, periodSummary.netChangePct, periodSummary.netMinor >= 0 ? green : red],
            ['In', periodSummary.inMinor, periodSummary.inChangePct, green],
            ['Out', periodSummary.outMinor, periodSummary.outChangePct, red],
          ].map(([labelText, value, pct, valColor], i) => (
            <div
              key={labelText}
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
                {labelText}
              </T>
              <T
                font="Semi"
                size={15}
                color={valColor}
                numberOfLines={1}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {labelText === 'Net' && value < 0 && !hideAmounts ? '−' : ''}
                {fmtAmt(Math.abs(value), mainCurrency)}
              </T>
              <T size={10} color={muted}>
                {formatPctChange(pct)} vs prev
              </T>
            </div>
          ))}
        </div>
      </div>

      {settings?.showWidgetsOnHome !== false && (
      <div style={{ ...row, gap: 8 }}>
        {[
          [
            'Accounts',
            fmtAmt(homeCards.accounts.totalMinor, mainCurrency),
            `${homeCards.accounts.count} active`,
            () => push('/balances'),
            ink,
          ],
          [
            'Upcoming',
            fmtAmt(homeCards.upcoming.totalMinor, mainCurrency),
            `${homeCards.upcoming.count} in 7d`,
            () => push('/upcoming'),
            homeCards.upcoming.count > 0 ? '#965423' : ink,
          ],
          [
            'Debts',
            fmtAmt(homeCards.debts.totalMinor, mainCurrency),
            homeCards.debts.count ? `${homeCards.debts.count} you owe` : 'All clear',
            () => push('/debts'),
            homeCards.debts.totalMinor > 0 ? red : ink,
          ],
        ].map(([titleText, amtText, subText, onPress, color]) => (
          <Tap
            key={titleText}
            onPress={onPress}
            style={{
              flex: 1,
              minWidth: 0,
              backgroundColor: 'white',
              borderRadius: 20,
              padding: '12px 11px',
              gap: 2,
              alignItems: 'flex-start',
            }}
          >
            <T size={11} color={muted} numberOfLines={1}>
              {titleText}
            </T>
            <T
              font="Semi"
              size={14}
              color={color}
              numberOfLines={1}
              style={{ maxWidth: '100%', fontVariantNumeric: 'tabular-nums' }}
            >
              {amtText}
            </T>
            <T size={10} color={muted} numberOfLines={1}>
              {subText}
            </T>
          </Tap>
        ))}
      </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
        <div style={{ ...between, paddingLeft: 4, paddingRight: 4, gap: 8 }}>
          <T font="Semi" size={16}>
            Log
          </T>
          <div style={{ ...row, gap: 6 }}>
            <Tap
              label="Search log"
              onPress={() => {
                setSearchOpen((v) => !v);
                if (searchOpen) setQuery('');
              }}
              style={{
                ...row,
                gap: 5,
                height: 32,
                paddingLeft: 10,
                paddingRight: 11,
                borderRadius: 16,
                backgroundColor: searchOpen || query ? '#eff1fd' : 'white',
              }}
            >
              <Icon name="Search" size={13} color={searchOpen || query ? blue : muted} />
              <T size={11} font="Medium" color={searchOpen || query ? blue : ink}>
                Search
              </T>
            </Tap>
            <Tap
              label="Filter log"
              onPress={() => setMenu('Filter')}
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
          </div>
        </div>

        {(searchOpen || !!query) && (
          <Field
            autoFocus={searchOpen}
            placeholder="Search merchant, note, category or tag"
            value={query}
            onChangeText={setQuery}
          />
        )}

        {p.entries.length === 0 ? (
          <Button onPress={() => push('/entry')}>Add your first entry</Button>
        ) : (
          <>
            <DayGroupedLog
              entries={filteredLog}
              mainCurrency={mainCurrency}
              onDelete={deleteEntryWithUndo}
              emptyText="No entries in the last 7 days."
            />
            <Button
              light
              style={{ backgroundColor: 'white' }}
              onPress={() =>
                push(query.trim() ? { pathname: '/history', params: { search: query.trim() } } : '/history')
              }
            >
              More
            </Button>
          </>
        )}
      </div>

      {menu === 'Filter' && (
        <Sheet title="Filter log" onClose={() => setMenu('')}>
          <LogFilterSheet
            filters={filters}
            accounts={accountOptions}
            categories={categoryOptions}
            tags={tagOptions}
            onApply={(next) => {
              setFilters(next);
              setMenu('');
            }}
            onClear={() => {
              setFilters({ account: '', category: '', tag: '', minMinor: null, maxMinor: null });
              setMenu('');
            }}
          />
        </Sheet>
      )}

      {menu === 'MainCurrency' && (
        <Sheet title="Main currency" onClose={() => setMenu('Account')}>
          <CurrencyPickerSheet
            value={mainCurrency}
            onSelect={(code) => {
              setMainCurrency(code);
              setMenu('Account');
            }}
          />
        </Sheet>
      )}

      {menu === 'Account' && (
        <Sheet title={menu} onClose={() => setMenu('')}>
          <T font="Semi">
            {p.name}
            {p.demo ? ' · Demo · 24 Dec 2026' : ''}
          </T>
          <T color={muted}>Opening balance · {money(p.opening)}</T>
          <T>Current balance · {money(s.balance)}</T>
          <T color={muted}>
            Main currency: {mainCurrency}
            {fxCache?.latestDate ? ` · Rates cached ${fxCache.latestDate}` : ''}
            {fxStatus === 'offline' ? ' (offline · estimated)' : ''}
          </T>
          <T color={muted}>Records and savings transfers stay on this browser.</T>
          <div style={{ ...row, gap: 8 }}>
            <Button light style={{ flex: 1 }} onPress={() => setMenu('MainCurrency')}>
              Currency ({mainCurrency})
            </Button>
            <Button
              light
              style={{ flex: 1 }}
              onPress={() => refreshFxRates(mainCurrency, true)}
            >
              {fxStatus === 'fetching' ? 'Refreshing…' : 'Refresh rates'}
            </Button>
          </div>
          <Button
            light
            onPress={() => {
              setMenu('');
              push('/balances');
            }}
          >
            Manage accounts & categories
          </Button>
          <Button
            light
            onPress={() => {
              setMenu('');
              push('/data');
            }}
          >
            Import & export data
          </Button>
          <Button
            light
            onPress={() => {
              setMenu('');
              push('/settings');
            }}
          >
            Settings, widgets & security
          </Button>
          {settings?.lock?.enabled && (
            <Button
              light
              onPress={() => {
                setMenu('');
                lockNow();
              }}
            >
              Lock app now
            </Button>
          )}
          <Button
            onPress={() => {
              setMenu('');
              select(null);
            }}
          >
            Switch ledger
          </Button>
        </Sheet>
      )}
    </Page>
  );
}
