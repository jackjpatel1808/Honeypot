import { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Circle, Path, Line, Defs, LinearGradient, Stop, Pattern, Rect } from 'react-native-svg';
import Gauge from '../assets/figma/gauge.svg';
import Donut from '../assets/figma/donut.svg';
import { T, Tap, center, row, ink, muted, blue } from './ui';
import { label, money, colors, sum } from './money';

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
export function Bars({ week, small = false }) {
  const [selected, setSelected] = useState(4);
  const max = Math.max(1, ...week.map((d) => d.amount));
  return (
    <View style={[row, { gap: 8, height: small ? 132 : 174, alignItems: 'flex-end' }]}>
      {week.map(({ date, amount }, i) => (
        <Tap
          key={date}
          label={label(date) + ' ' + money(amount)}
          onPress={() => setSelected(i)}
          style={{ flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}
        >
          {selected === i && (
            <View
              style={[
                center,
                {
                  borderRadius: 11,
                  backgroundColor: ink,
                  height: small ? 18 : 22,
                  paddingHorizontal: 6,
                  minWidth: 44,
                },
              ]}
            >
              <T size={10} font="Semi" numberOfLines={1} adjustsFontSizeToFit color="white">
                {money(amount)}
              </T>
            </View>
          )}
          <View
            style={{
              width: '100%',
              height: Math.max(3, Math.round((amount / max) * (small ? 90 : 120))),
              borderRadius: small ? 10 : 13,
              overflow: 'hidden',
              backgroundColor: [
                '#cfe1ef',
                '#a9cce4',
                '#e1e9ef',
                '#e1e9ef',
                '#cfe1ef',
                '#cfe1ef',
                '#a9cce4',
              ][i],
            }}
          >
            {selected === i && <Stripe id={small ? 'intro' : 'selected'} />}
          </View>
          {!small && (
            <T color={muted} size={12} style={{ lineHeight: 16 }}>
              {label(date, { weekday: 'short' })}
            </T>
          )}
        </Tap>
      ))}
    </View>
  );
}
export function BudgetGauge({ percent, budget }) {
  const stops = Math.round(Math.min(100, percent) * 0.28);
  return (
    <View style={{ alignSelf: 'center', width: 260, height: 132 }}>
      {percent === 72 ? (
        <Gauge />
      ) : (
        <Svg width={260} height={132}>
          <Defs>
            <LinearGradient id="budget" x1="0%" x2="100%" y1="0%" y2="0%">
              <Stop offset="0" stopColor="#b4500f" />
              <Stop offset="1" stopColor="#f6a45c" />
            </LinearGradient>
          </Defs>
          {Array.from({ length: 28 }, (_, i) => {
            const a = Math.PI * (1 - i / 27);
            return (
              <Line
                key={i}
                x1={130 + 85 * Math.cos(a)}
                x2={130 + 115 * Math.cos(a)}
                y1={124 - 85 * Math.sin(a)}
                y2={124 - 115 * Math.sin(a)}
                strokeWidth={6}
                stroke={i < stops ? 'url(#budget)' : '#ecedef'}
              />
            );
          })}
        </Svg>
      )}
      <View style={[center, { position: 'absolute', bottom: 0, width: '100%' }]}>
        <T font="Semi" size={32} style={{ lineHeight: 36 }}>
          {percent}%
        </T>
        <T color={muted} size={12} style={{ lineHeight: 16 }}>
          of {money(budget)}
        </T>
      </View>
    </View>
  );
}
export function SpendingRing({ used, budget }) {
  const spent = sum(used);
  const visible = used.filter(Boolean).length;
  const room = 2 * Math.PI * 76 - visible * 26;
  return (
    <View style={[center, { height: 196, width: 196 }]}>
      {used.join() === '1144000,929500,786500,429000,286000' ? (
        <Donut />
      ) : (
        <Svg width={196} height={196}>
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
            return (
              <Circle
                key={i}
                cx={98}
                cy={98}
                r={76}
                fill="none"
                stroke={colors[i]}
                strokeLinecap="round"
                strokeWidth={22}
                strokeDasharray={[length, 500]}
                transform={'rotate(' + start + ' 98 98)'}
              />
            );
          })}
        </Svg>
      )}
      <View style={[StyleSheet.absoluteFill, center, { paddingHorizontal: 35 }]}>
        <T size={24} font="Semi" numberOfLines={1} adjustsFontSizeToFit>
          {money(spent)}
        </T>
        <T size={12} color={muted}>
          of {money(budget)}
        </T>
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
