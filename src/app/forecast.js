import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { View, Pressable, Platform } from 'react-native';
import Svg, { Path, Line, Circle, Rect } from 'react-native-svg';
import { useBook } from '../store';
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
  ink,
  green,
  red,
  blue,
  bg,
} from '../ui';
import { money, paise, validDate, dateOf, shift, dayOf, label } from '../money';

function ForecastChart({ s, projected }) {
  const [width, setWidth] = useState(334);
  const [hovered, setHovered] = useState(null);
  const [pinned, setPinned] = useState(null);
  const pointer = Platform.OS === 'web' ? { cursor: 'pointer' } : null;
  const first = shift(s.today, 1 - dayOf(s.today));
  const totalDays = dayOf(s.end);
  const todayIdx = dayOf(s.today) - 1;
  const max = Math.max(s.budget, s.remaining + s.spent, 1);
  const floor = Math.min(0, projected);
  const padX = 8;
  const plotW = Math.max(100, width - padX * 2);
  const y = (v) => 16 + (130 * (max - v)) / (max - floor);
  const x = (i) => padX + (plotW * i) / Math.max(1, totalDays - 1);
  let left = s.remaining + s.spent;
  const actual = [];
  for (let i = 0; i < dayOf(s.today); i++) {
    left -= s.dailySpend.get(shift(first, i)) || 0;
    actual.push({ i, date: shift(first, i), value: left, cx: x(i), cy: y(left), isProjected: false });
  }
  const endVal = projected;
  const lastActual = actual.at(-1);
  const series = [...actual];
  for (let i = todayIdx + 1; i < totalDays; i++) {
    const frac = (i - todayIdx) / Math.max(1, totalDays - 1 - todayIdx);
    const val = Math.round(lastActual.value + (endVal - lastActual.value) * frac);
    series.push({ i, date: shift(first, i), value: val, cx: x(i), cy: y(val), isProjected: true });
  }
  const activeIdx = hovered ?? pinned;
  const activePt = activeIdx !== null ? series[activeIdx] : null;
  const [tx, ty] = [lastActual.cx, lastActual.cy];
  const endX = x(totalDays - 1);
  const endY = y(endVal);
  const resetZoneX = Math.max(0, width - 66);
  const pillText = activePt
    ? label(activePt.date) + ' · ' + money(activePt.value)
    : 'Low ' + money(projected);
  const pillW = Math.min(width, Math.max(90, pillText.length * 6.5 + 18));
  const pillAnchor = activePt ? activePt.cx : endX - 24;
  const pillLeft = Math.max(0, Math.min(width - pillW, pillAnchor - pillW / 2));
  const pillTop = activePt
    ? Math.max(2, activePt.cy - 34)
    : Math.max(38, Math.min(126, endY + 10));
  return (
    <View
      style={{ marginTop: 12, position: 'relative' }}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0) setWidth(w);
      }}
    >
      <View style={{ height: 164, position: 'relative' }}>
        <Svg width={width} height={164}>
          {[16, 81, 146].map((n) => (
            <Line key={n} x1={0} x2={width} y1={n} y2={n} stroke="#ecedef" />
          ))}
          <Rect x={resetZoneX} y={0} width={58} height={158} rx={14} fill="#fcede4" />
          <Path
            d={'M' + padX + ' 16 L' + actual.map((p) => p.cx + ' ' + p.cy).join(' L')}
            fill="none"
            stroke={blue}
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <Path
            d={'M' + tx + ' ' + ty + ' L' + endX + ' ' + endY}
            stroke={blue}
            opacity={0.1}
            strokeWidth={20}
            strokeLinecap="round"
          />
          <Path
            d={'M' + tx + ' ' + ty + ' L' + endX + ' ' + endY}
            stroke={blue}
            fill="none"
            strokeDasharray="1 7"
            strokeLinecap="round"
            strokeWidth={3}
          />
          {activePt && (
            <Line
              x1={activePt.cx}
              x2={activePt.cx}
              y1={12}
              y2={150}
              stroke="#11121433"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}
          <Circle cx={tx} cy={ty} r={6} fill="white" stroke={blue} strokeWidth={3} />
          <Circle cx={endX} cy={endY} r={6} fill="#ee7a35" stroke="white" strokeWidth={3} />
          {activePt && (
            <Circle
              cx={activePt.cx}
              cy={activePt.cy}
              r={7}
              fill={activePt.isProjected ? '#ee7a35' : blue}
              stroke="white"
              strokeWidth={3}
            />
          )}
        </Svg>
        <View style={[row, { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }]}>
          {series.map((pt) => (
            <Pressable
              key={pt.date}
              accessibilityRole="button"
              accessibilityLabel={label(pt.date) + ' ' + money(pt.value)}
              onHoverIn={() => setHovered(pt.i)}
              onHoverOut={() => setHovered((prev) => (prev === pt.i ? null : prev))}
              onPressIn={() => setHovered(pt.i)}
              onPressOut={() => setHovered((prev) => (prev === pt.i ? null : prev))}
              onPress={() => setPinned((prev) => (prev === pt.i ? null : pt.i))}
              style={[{ flex: 1, height: '100%' }, pointer]}
            />
          ))}
        </View>
        {!activePt && (
          <T
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 4,
              right: 12,
              paddingHorizontal: 10,
              paddingVertical: 3,
              borderRadius: 16,
              backgroundColor: bg,
            }}
            size={11}
            font="Medium"
          >
            Reset
          </T>
        )}
        <T
          pointerEvents="none"
          color="white"
          font="Medium"
          size={11}
          numberOfLines={1}
          style={{
            position: 'absolute',
            left: pillLeft,
            top: pillTop,
            backgroundColor: ink,
            borderRadius: 16,
            paddingVertical: 4,
            paddingHorizontal: 9,
          }}
        >
          {pillText}
        </T>
      </View>
      <View style={[between, { marginTop: 4 }]}>
        <T size={11} color={muted}>
          {label(first)}
        </T>
        <T
          style={{ position: 'absolute', left: Math.max(17, Math.min(70, (tx / width) * 100 - 5)) + '%' }}
          size={11}
          color={muted}
        >
          Today
        </T>
        <T size={11} color="#b4500f">
          {label(s.end)}
        </T>
      </View>
    </View>
  );
}
export default function Forecast() {
  const { profile: p, summary: s, update } = useBook();
  const [edit, setEdit] = useState(null);
  const estimate = s.remaining - Math.max(s.due, s.daily * s.days);
  const projected =
    Math.abs(estimate) >= 100000 && s.days > 0 ? Math.round(estimate / 10000) * 10000 : estimate;
  const onTrack = projected >= 0;
  const month = label(s.today, { month: 'long' });
  function commit(bill, pay = false) {
    const bills = p.bills.filter((b) => b.id !== edit.id);
    const patch = { bills: bill ? [...bills, bill] : bills };
    if (pay) {
      const now = new Date();
      patch.entries = [
        {
          id: randomUUID(),timestamp: now.getTime(),currency:edit.currency??p.currency,source:'typed',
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
      <View style={[card, { borderRadius: 28, paddingTop: 24, minHeight: 308 }]}>
        <View style={between}>
          <View style={{ flex: 1 }}>
            <T size={13} color={muted}>
              Budget left
            </T>
            <T size={24} numberOfLines={1} adjustsFontSizeToFit font="Semi">
              {money(s.remaining)} → {money(projected)}
            </T>
          </View>
          <View
            style={[
              row,
              {
                alignSelf: 'flex-start',
                gap: 6,
                borderRadius: 20,
                backgroundColor: onTrack ? '#e4f3e9' : '#fce5ea',
                paddingHorizontal: 12,
                height: 30,
              },
            ]}
          >
            <View style={circle(8, onTrack ? '#2f9e73' : red)} />
            <T size={12} color={onTrack ? green : red} font="Medium">
              {onTrack ? 'On track' : 'At risk'}
            </T>
          </View>
        </View>
        <ForecastChart s={s} projected={projected} />
      </View>
      <T font="News" size={21} style={{ paddingVertical: 8, paddingHorizontal: 8, lineHeight: 28 }}>
        At your usual {money(Math.round(s.daily / 100) * 100)} a day, you’ll finish {month}{' '}
        {projected > 0
          ? 'with money to spare.'
          : projected === 0
            ? 'right on budget.'
            : money(-projected) + ' over budget.'}
      </T>
      <View style={[between, { paddingHorizontal: 6 }]}>
        <T font="Semi" size={15}>
          Coming up
        </T>
        <Tap label="Add scheduled payment" onPress={() => setEdit({ date: s.today })} style={circle(34)}>
          <Icon name="Add" />
        </Tap>
      </View>
      {s.upcoming.map((b) => {
        const n = Math.round((dateOf(b.date) - dateOf(s.today)) / 86400000);
        return (
          <Tap
            key={b.id}
            style={[
              between,
              { backgroundColor: 'white', minHeight: 58, borderRadius: 20, paddingHorizontal: 14 },
            ]}
            onPress={() => setEdit(b)}
          >
            <View style={{ flex: 1 }}>
              <T font="Medium" numberOfLines={1}>
                {b.name}
              </T>
              <T size={12} color={muted}>
                {label(b.date)} · {money(b.amount)}
              </T>
            </View>
            <T
              size={12}
              font="Medium"
              color={b.income ? green : n < 0 ? red : n <= 3 ? '#8b5400' : muted}
              style={{
                backgroundColor: b.income ? '#e4f3e9' : n <= 3 ? '#fcf1dc' : bg,
                borderRadius: 18,
                paddingVertical: 5,
                paddingHorizontal: 10,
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
      <Field title="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <Field title="Due date (YYYY-MM-DD)" value={date} onChangeText={setDate} />
      <Button
        disabled={!name.trim() || !paise(amount) || !validDate(date)}
        onPress={() =>
          save({
            name: name.trim(),
            amount: paise(amount),
            date,
            income: type === 'Income',
            id: item.id || randomUUID(),currency:item.currency??'INR',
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
