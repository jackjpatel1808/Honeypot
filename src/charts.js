import { useState } from 'react';
import { View, StyleSheet, Pressable, Platform } from 'react-native';
import Svg, { Circle, Path, Line, Defs, LinearGradient, Stop, Pattern, Rect } from 'react-native-svg';
import { T, center, row, ink, muted, blue, red, green } from './ui';
import { label, money, colors, sum, categories as defaultCategories } from './money';

const pointer = Platform.OS === 'web' ? { cursor: 'pointer' } : null;

export function Ring({ fraction, size = 54, color = 'white', track = '#ffffff55', stroke = 5 }) {
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  return (
    <View style={[center, { width: size, height: size }]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={track} fill="none" strokeWidth={stroke} />
        {fraction > 0 && (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={color}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={[length * Math.min(1, fraction), length]}
            transform={'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'}
          />
        )}
      </Svg>
      <T font="Semi" size={size * 0.22} color={color === 'white' ? 'white' : ink}>
        {Math.round(fraction * 100)}%
      </T>
    </View>
  );
}
export function Stripe({ id, orange = false }) {
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Defs>
        <Pattern id={id} patternUnits="userSpaceOnUse" width="5.657" height="5.657">
          <Rect width="5.657" height="5.657" fill={orange ? '#f8bd92' : '#7db1da'} />
          <Path
            d="M-3 3L3 -3M-3 8.657L8.657 -3M2.657 8.657L8.657 2.657"
            stroke={orange ? '#ee7a35' : '#1f74b8'}
            strokeWidth="2"
          />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill={'url(#' + id + ')'} />
    </Svg>
  );
}
export function Bars({ week, small = false, initialSelected }) {
  const fallback = initialSelected ?? Math.min(week.length - 1, small ? 4 : week.length - 1);
  const [pinned, setPinned] = useState(fallback);
  const [hovered, setHovered] = useState(null);
  const active = hovered ?? pinned;
  const max = Math.max(1, ...week.map((d) => d.amount));
  const barArea = small ? 90 : 120;
  const pillHeight = small ? 18 : 22;
  const labelHeight = small ? 0 : 22;
  const topPad = pillHeight + 6;
  return (
    <View
      style={[
        row,
        {
          gap: small ? 6 : 8,
          height: topPad + barArea + labelHeight,
          paddingTop: topPad,
          alignItems: 'flex-end',
        },
      ]}
    >
      {week.map(({ date, amount }, i) => {
        const isActive = active === i;
        const barHeight = Math.max(3, Math.round((amount / max) * barArea));
        const edge =
          i === 0
            ? { left: 0 }
            : i === week.length - 1
              ? { right: 0 }
              : { alignSelf: 'center' };
        return (
          <Pressable
            key={date}
            accessibilityRole="button"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={label(date) + ' ' + money(amount)}
            onHoverIn={() => setHovered(i)}
            onHoverOut={() => setHovered((prev) => (prev === i ? null : prev))}
            onPressIn={() => setHovered(i)}
            onPressOut={() => setHovered((prev) => (prev === i ? null : prev))}
            onPress={() => setPinned(i)}
            style={[
              {
                flex: 1,
                minWidth: 0,
                height: '100%',
                alignItems: 'center',
                justifyContent: 'flex-end',
                gap: 6,
              },
              pointer,
            ]}
          >
            <View
              style={{
                width: '100%',
                height: barHeight,
                alignItems: 'center',
                overflow: 'visible',
              }}
            >
              {isActive && (
                <View
                  pointerEvents="none"
                  style={[
                    center,
                    edge,
                    {
                      position: 'absolute',
                      bottom: barHeight + 6,
                      borderRadius: 11,
                      backgroundColor: ink,
                      height: pillHeight,
                      paddingHorizontal: 7,
                      minWidth: 46,
                      zIndex: 4,
                    },
                  ]}
                >
                  <T size={10} font="Semi" numberOfLines={1} color="white">
                    {money(amount)}
                  </T>
                </View>
              )}
              <View
                style={{
                  width: '100%',
                  height: barHeight,
                  borderRadius: small ? 10 : 13,
                  overflow: 'hidden',
                  opacity: isActive ? 1 : 0.62,
                  backgroundColor: [
                    '#cfe1ef',
                    '#a9cce4',
                    '#e1e9ef',
                    '#e1e9ef',
                    '#cfe1ef',
                    '#cfe1ef',
                    '#a9cce4',
                  ][i % 7],
                }}
              >
                {isActive && <Stripe id={small ? 'intro' : 'selected'} />}
              </View>
            </View>
            {!small && (
              <T
                color={isActive ? ink : muted}
                font={isActive ? 'Semi' : 'Geist'}
                size={12}
                numberOfLines={1}
                style={{ lineHeight: 16 }}
              >
                {label(date, { weekday: 'short' })}
              </T>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
export function BudgetGauge({ percent, budget, spent }) {
  const [active, setActive] = useState(false);
  const stops = Math.round(Math.min(100, percent) * 0.28);
  const actualSpent = spent ?? Math.round((budget * percent) / 100);
  const left = budget - actualSpent;
  const hoverHandlers =
    Platform.OS === 'web'
      ? {
          onMouseEnter: () => setActive(true),
          onMouseLeave: () => setActive(false),
        }
      : {};
  return (
    <View
      onTouchStart={() => setActive(true)}
      onTouchEnd={() => setActive(false)}
      onTouchCancel={() => setActive(false)}
      {...hoverHandlers}
      style={[{ alignSelf: 'center', width: 260, height: 132 }, pointer]}
    >
      <Svg width={260} height={132} pointerEvents="none">
        <Defs>
          <LinearGradient id="budget" x1="0%" x2="100%" y1="0%" y2="0%">
            <Stop offset="0" stopColor={active ? '#9f4005' : '#b4500f'} />
            <Stop offset="1" stopColor={active ? '#f98f32' : '#f6a45c'} />
          </LinearGradient>
        </Defs>
        {Array.from({ length: 28 }, (_, i) => {
          const a = Math.PI * (1 - i / 27);
          const lit = i < stops;
          return (
            <Line
              key={i}
              x1={130 + 85 * Math.cos(a)}
              x2={130 + (active && lit ? 119 : 115) * Math.cos(a)}
              y1={124 - 85 * Math.sin(a)}
              y2={124 - (active && lit ? 119 : 115) * Math.sin(a)}
              strokeWidth={active && lit ? 7 : 6}
              stroke={lit ? 'url(#budget)' : '#ecedef'}
            />
          );
        })}
      </Svg>
      <View pointerEvents="none" style={[center, { position: 'absolute', bottom: 0, width: '100%' }]}>
        <T font="Semi" size={active ? 26 : 32} numberOfLines={1} adjustsFontSizeToFit style={{ lineHeight: 36 }}>
          {active ? money(Math.abs(left)) : percent + '%'}
        </T>
        <T color={active ? (left < 0 ? red : green) : muted} font={active ? 'Medium' : 'Geist'} size={12} style={{ lineHeight: 16 }}>
          {active ? (left < 0 ? 'over budget' : 'left of ' + money(budget)) : 'of ' + money(budget)}
        </T>
      </View>
    </View>
  );
}
function sliceAt(x, y, used) {
  const spent = sum(used);
  if (!spent) return null;
  const dx = x - 98;
  const dy = y - 98;
  const dist = Math.hypot(dx, dy);
  if (dist < 46 || dist > 98) return null;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  let rel = (angle + 80) % 360;
  if (rel < 0) rel += 360;
  const visible = used.filter(Boolean).length;
  const circ = 2 * Math.PI * 76;
  const room = Math.max(0, circ - visible * 26);
  const gapDeg = (26 * 180) / (Math.PI * 76);
  const pxToDeg = 180 / (Math.PI * 76);
  let cursor = 0;
  for (let i = 0; i < used.length; i++) {
    const amount = used[i];
    if (!amount) continue;
    const lenDeg = (room * amount * pxToDeg) / spent;
    const end = cursor + lenDeg + gapDeg;
    if (rel >= cursor && rel < end) return i;
    cursor = end;
  }
  return null;
}
export function SpendingRing({
  used,
  budget,
  names = defaultCategories,
  activeIndex,
  onActiveChange,
}) {
  const [localActive, setLocalActive] = useState(null);
  const active = activeIndex !== undefined ? activeIndex : localActive;
  const setActive = (next) => {
    if (onActiveChange) onActiveChange(next);
    else setLocalActive(next);
  };
  const spent = sum(used);
  const visible = used.filter(Boolean).length;
  const room = Math.max(0, 2 * Math.PI * 76 - visible * 26);
  const pickPoint = (event) => {
    const e = event.nativeEvent;
    const x = e.offsetX ?? e.locationX ?? 0;
    const y = e.offsetY ?? e.locationY ?? 0;
    return sliceAt(x, y, used);
  };
  const webHandlers =
    Platform.OS === 'web'
      ? {
          onMouseMove: (event) => setActive(pickPoint(event)),
          onMouseLeave: () => setActive(null),
        }
      : {};
  const selectedAmount = active !== null && active >= 0 ? used[active] : null;
  const selectedName = active !== null && active >= 0 ? names[active] : null;
  const selectedShare = selectedAmount && spent ? Math.round((selectedAmount / spent) * 100) : 0;
  return (
    <View
      style={[center, { height: 196, width: 196 }, pointer]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        selectedName
          ? selectedName + ' ' + money(selectedAmount) + ', ' + selectedShare + '% of spent'
          : money(spent) + ' of ' + money(budget)
      }
      onStartShouldSetResponder={(event) => pickPoint(event) !== null}
      onMoveShouldSetResponder={(event) => pickPoint(event) !== null}
      onResponderGrant={(event) => setActive(pickPoint(event))}
      onResponderMove={(event) => setActive(pickPoint(event))}
      onResponderRelease={() => setActive(null)}
      onResponderTerminate={() => setActive(null)}
      {...webHandlers}
    >
      <Svg width={196} height={196} pointerEvents="none">
        <Circle
          cx={98}
          cy={98}
          r={57}
          stroke="#dddfe3"
          strokeWidth={7}
          fill="none"
          strokeDasharray={[1.5, 4.5]}
        />
        {!spent && <Circle cx={98} cy={98} r={76} stroke="#ecedef" strokeWidth={22} fill="none" />}
        {used.map((amount, i) => {
          if (!amount) return null;
          const preceding = used.slice(0, i).filter(Boolean);
          const arc = (room * sum(preceding)) / spent + 26 * preceding.length;
          const start = -80 + (arc * 180) / (Math.PI * 76);
          const length = (room * amount) / spent;
          const isActive = active === i;
          return (
            <Circle
              key={i}
              cx={98}
              cy={98}
              r={76}
              fill="none"
              stroke={colors[i % colors.length]}
              strokeLinecap="round"
              strokeWidth={isActive ? 26 : 22}
              opacity={active === null || isActive ? 1 : 0.35}
              strokeDasharray={[length, 500]}
              transform={'rotate(' + start + ' 98 98)'}
            />
          );
        })}
      </Svg>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, center, { paddingHorizontal: 36, gap: 2 }]}>
        {selectedName ? (
          <>
            <View style={[row, { gap: 5 }]}>
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: colors[active % colors.length],
                }}
              />
              <T size={12} font="Medium" color={muted} numberOfLines={1}>
                {selectedName}
              </T>
            </View>
            <T size={22} font="Semi" numberOfLines={1} adjustsFontSizeToFit>
              {money(selectedAmount)}
            </T>
            <T size={11} color={muted}>
              {selectedShare}% of spent
            </T>
          </>
        ) : (
          <>
            <T size={24} font="Semi" numberOfLines={1} adjustsFontSizeToFit>
              {money(spent)}
            </T>
            <T size={12} color={muted}>
              of {money(budget)}
            </T>
          </>
        )}
      </View>
    </View>
  );
}
export function Ticks({ value, color = blue, count = 55, height = 12 }) {
  return (
    <View style={[row, { height, gap: 3 }]}>
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={{ flex: 1, height, backgroundColor: i < Math.round(value * count) ? color : '#e3e6e9' }}
        />
      ))}
    </View>
  );
}
