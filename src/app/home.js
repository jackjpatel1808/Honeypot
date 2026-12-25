import { useState } from 'react';
import { View } from 'react-native';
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
  Glow,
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
      goal: { ...p.goal, moves: [...p.goal.moves, { date: s.today, amount: s.suggestion }] },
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
        style={{ borderRadius: 30, padding: 8, paddingTop: 20, overflow: 'hidden' }}
      >
        <Glow id="light" color="#86acf3" x="98%" y="1%" r="50%" opacity={0.62} />
        <Tap onPress={() => router.push('/forecast')} style={[center, { marginBottom: 16 }]}>
          <T color="#e5eeff">Safe to spend</T>
          <T
            font="Medium"
            color="white"
            size={54}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ lineHeight: 66, letterSpacing: -1.3 }}
          >
            {money(s.safe)}
          </T>
          <T color="white" size={12}>
            until {label(s.end)} · {s.days} days
          </T>
        </Tap>
        <View style={[card, { padding: 15, borderRadius: 24, gap: 12 }]}>
          <View style={between}>
            {[
              ['Balance', s.balance, () => setMenu('Account')],
              ['Bills due', s.due, () => router.push('/forecast')],
              ['Saved', s.saved, goal],
            ].map(([name, value, fn], i) => (
              <Tap
                key={name}
                style={{
                  flex: 1,
                  alignItems: ['flex-start', 'center', 'flex-end'][i],
                  borderColor: '#eee',
                  borderLeftWidth: i ? 1 : 0,
                }}
                onPress={fn}
              >
                <T size={12} color="#30538f">
                  {name}
                </T>
                <T numberOfLines={1} adjustsFontSizeToFit font="Semi" size={17}>
                  {money(value)}
                </T>
              </Tap>
            ))}
          </View>
          <Tap onPress={() => router.push('/insights')} label="Monthly spending chart">
            <View style={[row, { height: 48, alignItems: 'flex-end', gap: 3 }]}>
              {days.map((date, i) => {
                const due = s.upcoming.some((b) => b.date === date && !b.income);
                return (
                  <View
                    key={date}
                    style={{
                      flex: 1,
                      height: values[i] ? 12 + 36 * Math.sqrt(values[i] / maximum) : 14,
                      borderRadius: 3,
                      backgroundColor:
                        date === s.today
                          ? blue
                          : due
                            ? '#ef9a62'
                            : date > s.today
                              ? '#e9ebef'
                              : '#bbceef',
                    }}
                  />
                );
              })}
            </View>
            <View style={[between, { marginTop: 6 }]}>
              <T size={10} color={muted}>
                {label(days[0])}
              </T>
              <T size={10} color="#965423">
                Bills due
              </T>
              <T size={10} color={muted}>
                {label(s.end)}
              </T>
            </View>
          </Tap>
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
            Switch account
          </Button>
        </Sheet>
      )}
    </Page>
  );
}
