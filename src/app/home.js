import { useState } from 'react';
import { View, Pressable, Platform, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useBook } from '../store';
import {
  T,
  Page,
  Tap,
  Icon,
  Sheet,
  Button,
  FloatingGlows,
  Transaction,
  card,
  center,
  between,
  row,
  circle,
  muted,
  blue,
} from '../ui';
import { money, label, dayOf, monthOf, shift, byDate } from '../money';

export default function Home() {
  const { profile: p, summary: s, select, update } = useBook();
  const [menu, setMenu] = useState('');
  const [hoveredDay, setHoveredDay] = useState(null);
  const [pinnedDay, setPinnedDay] = useState(null);
  const [chartWidth, setChartWidth] = useState(300);
  const { width } = useWindowDimensions();
  const compact = width < 360;
  const narrow = width < 390;
  const cardRadius = compact ? 24 : 30;
  const innerRadius = compact ? 18 : 24;
  const heroSize = compact ? 40 : narrow ? 46 : 54;
  const statSize = compact ? 14 : narrow ? 16 : 17;
  const barGap = compact ? 2 : 3;
  const activeDay = hoveredDay ?? pinnedDay;
  const pointer = Platform.OS === 'web' ? { cursor: 'pointer' } : null;
  const entry = p.entries.slice().sort(byDate)[0];
  const hour = p.demo ? 19 : new Date().getHours();
  const period = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const scan = () => router.push('/entry?scan=1');
  const goal = () => router.push('/goal');
  const suggest = s.suggestion > 0 && p.dismissed !== monthOf(s.today);
  const days = Array.from({ length: dayOf(s.end) }, (_, i) => shift(s.end, i + 1 - dayOf(s.end)));
  const values = days.map(
    (d) => s.dailySpend.get(d) || s.upcoming.find((b) => b.date === d && !b.income)?.amount || 0,
  );
  const maximum = Math.max(...values, 1);
  function move() {
    update({
      dismissed: monthOf(s.today),
      goal: { ...p.goal, moves: [...p.goal.moves, { date: s.today, amount: s.suggestion,currency:p.currency }] },
    });
    goal();
  }
  const title = (
    <Tap label="Account" onPress={() => setMenu('Account')} style={[row, { gap: 10, flex: 1 }]}>
      <LinearGradient
        colors={['#a9cbff', '#4774d3', '#d8a5a1']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={circle(44)}
      >
        <T color="white">{p.name[0].toUpperCase()}</T>
      </LinearGradient>
      <View style={{ flex: 1 }}>
        <T size={11} color={muted}>
          Good {period}
        </T>
        <T numberOfLines={1} font="Title" size={20}>
          {p.name}
        </T>
      </View>
    </Tap>
  );
  return (
    <Page
      title={title}
      action={
        <View style={[row, { gap: 8 }]}>
          <Tap label="Scan receipt" onPress={scan} style={circle(44)}>
            <Icon name="Scan" />
          </Tap>
          <Tap label="Upcoming bills" onPress={() => router.push('/forecast')} style={circle(44)}>
            <Icon name="Bell" />
          </Tap>
        </View>
      }
    >
      <LinearGradient
        colors={['#1e46a9', '#4266ca', '#94b5ee']}
        style={{
          borderRadius: cardRadius,
          padding: compact ? 6 : 8,
          paddingTop: compact ? 16 : 22,
          overflow: 'hidden',
        }}
      >
        <FloatingGlows prefix="home" radius={cardRadius} />
        <Tap
          onPress={() => router.push('/forecast')}
          style={[center, { marginBottom: compact ? 12 : 16, paddingHorizontal: compact ? 10 : 16, gap: 2 }]}
        >
          <T color="#e5eeff" size={compact ? 13 : 14}>
            Safe to spend
          </T>
          <T
            font="Medium"
            color="white"
            size={heroSize}
            minimumFontScale={0.55}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{
              width: '100%',
              textAlign: 'center',
              lineHeight: Math.round(heroSize * 1.18),
              letterSpacing: -1.2,
              fontVariant: ['tabular-nums'],
            }}
          >
            {money(s.safe)}
          </T>
          <T color="white" size={compact ? 11 : 12} numberOfLines={1} adjustsFontSizeToFit>
            until {label(s.end)} · {s.days} days
          </T>
        </Tap>
        <View
          style={[
            card,
            { padding: compact ? 12 : 15, borderRadius: innerRadius, gap: compact ? 10 : 12 },
          ]}
        >
          <View style={[between, { alignItems: 'stretch' }]}>
            {[
              ['Balance', s.balance, () => setMenu('Account')],
              ['Bills due', s.due, () => router.push('/forecast')],
              ['Saved', s.saved, goal],
            ].map(([name, value, fn], i) => (
              <Tap
                key={name}
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingVertical: 2,
                  paddingLeft: i === 0 ? 0 : compact ? 6 : 10,
                  paddingRight: i === 2 ? 0 : compact ? 6 : 10,
                  alignItems: ['flex-start', 'center', 'flex-end'][i],
                  justifyContent: 'center',
                  borderColor: '#eee',
                  borderLeftWidth: i ? 1 : 0,
                }}
                onPress={fn}
              >
                <T size={compact ? 11 : 12} color="#30538f" numberOfLines={1}>
                  {name}
                </T>
                <T
                  numberOfLines={1}
                  minimumFontScale={0.68}
                  adjustsFontSizeToFit
                  font="Semi"
                  size={statSize}
                  style={{ maxWidth: '100%', fontVariant: ['tabular-nums'] }}
                >
                  {money(value)}
                </T>
              </Tap>
            ))}
          </View>
          <View
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              if (w > 0) setChartWidth(w);
            }}
            style={{ position: 'relative' }}
          >
            {activeDay !== null && (() => {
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
                <View
                  pointerEvents="none"
                  style={[
                    center,
                    {
                      position: 'absolute',
                      top: -6,
                      left,
                      height: 22,
                      paddingHorizontal: 9,
                      borderRadius: 11,
                      backgroundColor: '#111214',
                      zIndex: 4,
                    },
                  ]}
                >
                  <T size={10} font="Semi" color="white" numberOfLines={1}>
                    {tipText}
                  </T>
                </View>
              );
            })()}
            <View
              style={[
                row,
                { height: compact ? 64 : 70, paddingTop: 22, alignItems: 'flex-end', gap: barGap },
              ]}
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
                  <Pressable
                    key={date}
                    accessibilityRole="button"
                    accessibilityLabel={label(date) + ' ' + money(values[i])}
                    onHoverIn={() => setHoveredDay(i)}
                    onHoverOut={() => setHoveredDay((prev) => (prev === i ? null : prev))}
                    onPressIn={() => setHoveredDay(i)}
                    onPressOut={() => setHoveredDay((prev) => (prev === i ? null : prev))}
                    onPress={() => setPinnedDay((prev) => (prev === i ? null : i))}
                    style={[
                      {
                        flex: 1,
                        minWidth: 0,
                        height: '100%',
                        justifyContent: 'flex-end',
                      },
                      pointer,
                    ]}
                  >
                    <View
                      style={{
                        width: '100%',
                        height: barH,
                        borderRadius: compact ? 2 : 3,
                        backgroundColor: fill,
                        opacity: activeDay === null || isActive ? 1 : 0.42,
                      }}
                    />
                  </Pressable>
                );
              })}
            </View>
            <Tap
              onPress={() => router.push('/insights')}
              label="Monthly spending chart"
              style={[between, { marginTop: 6, gap: 8 }]}
            >
              <T size={10} color={muted} numberOfLines={1} style={{ flexShrink: 1 }}>
                {label(days[0])}
              </T>
              <T size={10} color="#965423" numberOfLines={1} style={{ flexShrink: 1 }}>
                Bills due
              </T>
              <T size={10} color={muted} numberOfLines={1} style={{ flexShrink: 1 }}>
                {label(s.end)}
              </T>
            </Tap>
          </View>
        </View>
      </LinearGradient>
      <View style={[row, { gap: 8 }]}>
        {[
          ['Expense', 'Expense', () => router.push('/entry')],
          ['Receipt', 'Scan bill', scan],
          ['Forecast', 'Forecast', () => router.push('/forecast')],
          ['Goal', 'Goals', goal],
        ].map(([icon, name, fn]) => (
          <Tap
            key={name}
            style={[center, { height: 78, flex: 1, backgroundColor: 'white', borderRadius: 22, gap: 8 }]}
            onPress={fn}
          >
            <Icon name={icon} />
            <T size={12} font="Medium">
              {name}
            </T>
          </Tap>
        ))}
      </View>
      {p.dismissed !== monthOf(s.today) && (
        <View style={[card, { gap: 11, paddingBottom: 24 }]}>
          <View
            style={[
              row,
              {
                backgroundColor: '#eff1fd',
                borderRadius: 16,
                paddingVertical: 5,
                paddingHorizontal: 10,
                gap: 6,
                alignSelf: 'flex-start',
              },
            ]}
          >
            <Icon name="Spark" size={12} color={blue} />
            <T color="#264780" size={11} font="Medium">
              Suggestion
            </T>
          </View>
          <T font="News" size={20} style={{ lineHeight: 26 }}>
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
          <View style={[row, { gap: 8 }]}>
            <Button
              style={{ flex: 1.35, height: 44 }}
              onPress={suggest ? move : p.goal ? () => router.push('/budgets') : goal}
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
          </View>
        </View>
      )}
      {entry ? (
        <Transaction entry={entry} latest />
      ) : (
        <Button onPress={() => router.push('/entry')}>Add your first entry</Button>
      )}
      {!!menu && (
        <Sheet title={menu} onClose={() => setMenu('')}>
          <T font="Semi">
            {p.name}
            {p.demo ? ' · Demo · 24 Dec 2026' : ''}
          </T>
          <T color={muted}>Opening balance · {money(p.opening)}</T>
          <T>Current balance · {money(s.balance)}</T>
          <T color={muted}>Records and savings transfers stay on this device.</T>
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
