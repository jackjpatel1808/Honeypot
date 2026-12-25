import { useState } from 'react';
import { View, ScrollView, Pressable, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBook } from '../store';
import {
  T,
  Tap,
  Sheet,
  Button,
  Field,
  Glow,
  Icon,
  back,
  center,
  circle,
  row,
  between,
  ink,
  muted,
  bg,
  red,
} from '../ui';
import { money, paise, dayOf, shift, monthName, monthOf, label, total } from '../money';
import { Ring } from '../charts';

export default function Goal() {
  const { profile: p, summary: s, update } = useBook();
  const g = p.goal;
  const [panel, setPanel] = useState('');
  const [hoveredBar, setHoveredBar] = useState(null);
  const [pinnedBar, setPinnedBar] = useState(3);
  const activeBar = hoveredBar ?? pinnedBar;
  const pointer = Platform.OS === 'web' ? { cursor: 'pointer' } : null;
  const insets = useSafeAreaInsets();
  const next = dayOf(s.today) < 2 ? monthOf(s.today) + '-02' : shift(s.today, 1, 1);
  function change(patch) {
    update({ goal: { ...g, ...patch } });
    setPanel('');
  }
  if (!g) return <GoalEdit today={s.today} next={next} save={change} close={back} />;
  const left = Math.max(0, g.target - s.saved);
  const months = Math.ceil(left / g.monthly);
  const finish =
    months > 1200 ? 'Over 100 years' : months ? monthName(shift(s.today, 0, months)) : 'Goal reached';
  const chart = [-3, -2, -1, 0].map((offset) => {
    const date = shift(s.today, 0, offset);
    return { date, value: total(g.moves.filter((m) => monthOf(m.date) === monthOf(date))) };
  });
  const maximum = Math.max(1, ...chart.map((c) => Math.abs(c.value)));
  return (
    <LinearGradient colors={['#98592e', '#8c481d', '#ab622b']} style={{ flex: 1 }}>
      <StatusBar style="light" />
      <Glow id="gold" color="#dc995b" x="9%" y="14%" r="43%" />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          width: '100%',
          maxWidth: 520,
          alignSelf: 'center',
          paddingTop: Math.max(48, insets.top),
        }}
      >
        <View style={[between, { paddingHorizontal: 16 }]}>
          <Tap label="Back" onPress={back} style={circle(44, '#ffffff26')}>
            <Icon name="Arrow" color="white" />
          </Tap>
          <T color="white" font="Medium">
            Savings goal
          </T>
          <Tap
            label="Edit savings goal"
            onPress={() => setPanel('Edit')}
            style={circle(44, '#ffffff26')}
          >
            <Icon name="Other" color="white" />
          </Tap>
        </View>
        <View style={[center, { paddingVertical: 20, gap: 5 }]}>
          <T color="white" size={40} font="News" numberOfLines={1} adjustsFontSizeToFit>
            {g.name}
          </T>
          <T color="#ffeddf" size={16}>
            {money(s.saved)} of {money(g.target)}
          </T>
        </View>
        <View
          style={[
            between,
            { marginHorizontal: 16, backgroundColor: '#371a0944', borderRadius: 26, padding: 18 },
          ]}
        >
          <View>
            <T font="Medium" color="white" size={15}>
              Goal progress
            </T>
            <T color="#ffeddf" size={13}>
              {money(left)} to go
            </T>
          </View>
          <Ring fraction={s.saved / g.target} />
        </View>
        <View style={[row, { gap: 8, margin: 16, marginTop: 10 }]}>
          {[
            ['Minus', 'Withdraw'],
            ['Add', 'Add money'],
            ['Lock', g.locked ? 'Unlock' : 'Lock'],
          ].map(([icon, name]) => (
            <Tap
              key={name}
              onPress={() => (icon === 'Lock' ? change({ locked: !g.locked }) : setPanel(name))}
              disabled={name === 'Withdraw' && (g.locked || !s.saved)}
              style={[
                center,
                { height: 76, gap: 5, flex: 1, borderRadius: 22, backgroundColor: 'white' },
              ]}
            >
              <View style={circle(28, '#f6f2ee')}>
                <Icon name={icon} size={15} />
              </View>
              <T size={13} font="Medium">
                {name}
              </T>
            </Tap>
          ))}
        </View>
        <View
          style={{
            flexGrow: 1,
            backgroundColor: 'white',
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            paddingHorizontal: 20,
            paddingBottom: insets.bottom + 16,
          }}
        >
          <View
            style={{
              width: 40,
              height: 4,
              borderRadius: 4,
              backgroundColor: '#dde0e4',
              alignSelf: 'center',
              marginVertical: 10,
            }}
          />
          <View style={[row, { gap: 12, borderBottomWidth: 1, borderColor: bg, paddingVertical: 12 }]}>
            <View style={circle(40, '#f9eee5')}>
              <Icon name="Flag" color="#98592e" />
            </View>
            <View>
              <T font="Semi">Estimated finish</T>
              <T color={muted} size={12}>
                {finish}
              </T>
            </View>
          </View>
          {[
            ['Start date', label(g.start, { day: 'numeric', month: 'short', year: 'numeric' })],
            ['Monthly amount', money(g.monthly)],
          ].map(([name, value]) => (
            <Tap key={name} onPress={() => setPanel('Edit')} style={[between, { height: 44 }]}>
              <T color={muted} size={13}>
                {name}
              </T>
              <T font="Semi" size={13}>
                {value}
              </T>
            </Tap>
          ))}
          <View
            style={{ backgroundColor: '#f8f4ef', borderRadius: 24, padding: 16, marginTop: 10, gap: 16 }}
          >
            <View style={between}>
              <View>
                <T font="Semi">Auto-save</T>
                <T color={muted} size={12}>
                  On the 2nd of each month
                </T>
              </View>
              <Tap
                label="Auto-save"
                accessibilityRole="switch"
                accessibilityState={{ checked: !!g.auto }}
                onPress={() => change({ auto: !g.auto, next })}
                style={{
                  width: 52,
                  padding: 3,
                  backgroundColor: g.auto ? ink : '#bbb',
                  alignItems: g.auto ? 'flex-end' : 'flex-start',
                  borderRadius: 20,
                }}
              >
                <View style={circle(24)} />
              </Tap>
            </View>
            <View style={[row, { gap: 8, alignItems: 'flex-end' }]}>
              {chart.map(({ date, value }, i) => {
                const isActive = activeBar === i;
                return (
                  <Pressable
                    key={date}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={label(date, { month: 'short' }) + ' ' + money(value)}
                    onHoverIn={() => setHoveredBar(i)}
                    onHoverOut={() => setHoveredBar((prev) => (prev === i ? null : prev))}
                    onPressIn={() => setHoveredBar(i)}
                    onPressOut={() => setHoveredBar((prev) => (prev === i ? null : prev))}
                    onPress={() => setPinnedBar(i)}
                    style={[{ flex: 1, alignItems: 'center', gap: 5 }, pointer]}
                  >
                    <T
                      size={11}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      color={isActive ? ink : muted}
                      font={isActive ? 'Semi' : 'Geist'}
                    >
                      {money(value)}
                    </T>
                    <View
                      style={{
                        height: Math.max(3, (66 * Math.abs(value)) / maximum),
                        width: '100%',
                        borderRadius: 9,
                        opacity: isActive ? 1 : 0.58,
                        backgroundColor: value < 0 ? red : isActive ? '#98592e' : '#e6d6c5',
                      }}
                    />
                    <T size={11} color={isActive ? ink : muted} font={isActive ? 'Semi' : 'Geist'}>
                      {label(date, { month: 'short' })}
                    </T>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </ScrollView>
      {panel === 'Edit' ? (
        <GoalEdit goal={g} next={next} today={s.today} save={change} close={() => setPanel('')} />
      ) : panel ? (
        <Transfer
          title={panel}
          available={panel === 'Withdraw' ? s.saved : s.balance}
          close={() => setPanel('')}
          save={(amount) => change({ moves: [...g.moves, { amount, currency:p.currency, date: s.today }] })}
        />
      ) : null}
    </LinearGradient>
  );
}
function GoalEdit({ goal, today, next, save, close }) {
  const [name, setName] = useState(goal?.name || '');
  const [target, setTarget] = useState(goal ? String(goal.target / 100) : '');
  const [monthly, setMonthly] = useState(goal ? String(goal.monthly / 100) : '');
  return (
    <Sheet title={goal ? 'Edit goal' : 'New savings goal'} onClose={close}>
      <Field title="Goal name" value={name} onChangeText={setName} />
      <Field title="Target (₹)" keyboardType="decimal-pad" value={target} onChangeText={setTarget} />
      <Field
        title="Monthly amount (₹)"
        keyboardType="decimal-pad"
        value={monthly}
        onChangeText={setMonthly}
      />
      <Button
        disabled={!name.trim() || !paise(target) || !paise(monthly)}
        onPress={() =>
          save({
            start: today,currency:'INR',
            next,
            moves: [],
            ...goal,
            name: name.trim(),
            target: paise(target),
            monthly: paise(monthly),
          })
        }
      >
        Save goal
      </Button>
    </Sheet>
  );
}
function Transfer({ title, available, close, save }) {
  const [value, setValue] = useState('');
  const amount = paise(value);
  return (
    <Sheet title={title} onClose={close}>
      <T color={muted}>Available · {money(available)}</T>
      <Field title="Amount (₹)" keyboardType="decimal-pad" value={value} onChangeText={setValue} />
      <Button
        disabled={!amount || amount > available}
        onPress={() => save(title === 'Withdraw' ? -amount : amount)}
      >
        {title}
      </Button>
    </Sheet>
  );
}
