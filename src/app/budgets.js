import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../store';
import {
  T,
  Page,
  Tap,
  Icon,
  Sheet,
  Field,
  Button,
  card,
  center,
  between,
  row,
  muted,
  red,
  circle,
} from '../ui';
import { money, paise, categories, colors, sum } from '../money';
import { Ticks, SpendingRing } from '../charts';

export default function Budgets() {
  const { profile, summary: s, update } = useBook();
  const [limits, setLimits] = useState(null);
  const edit = () => setLimits(profile.limits.map((v) => String(v / 100)));
  const amounts = limits?.map(paise);
  return (
    <Page
      title="Budgets"
      action={
        <Tap label="Edit budgets" onPress={edit} style={circle(44)}>
          <Icon name="Add" />
        </Tap>
      }
    >
      <View style={[card, center, { height: 224 }]}>
        <SpendingRing used={s.used} budget={s.budget} />
      </View>
      <View style={[card, { paddingHorizontal: 18, paddingVertical: 14, gap: 12 }]}>
        {categories.map((name, i) => {
          const left = profile.limits[i] - s.used[i];
          return (
            <Tap key={name} style={{ gap: 5 }} onPress={edit}>
              <View style={between}>
                <View style={[row, { gap: 8 }]}>
                  <View style={circle(8, colors[i])} />
                  <T size={13} font="Semi">
                    {name}
                  </T>
                </View>
                <T size={13} color={muted}>
                  {money(s.used[i])} of {money(profile.limits[i])}
                </T>
              </View>
              <Ticks value={s.used[i] / Math.max(1, profile.limits[i])} color={colors[i]} />
              <T
                size={11}
                color={left < 0 ? red : muted}
                style={
                  left < 0
                    ? {
                        backgroundColor: '#fce2e8',
                        paddingHorizontal: 8,
                        borderRadius: 8,
                        alignSelf: 'flex-start',
                      }
                    : null
                }
              >
                {money(Math.abs(left))}
                {left < 0 ? ' over' : ' left'}
              </T>
            </Tap>
          );
        })}
      </View>
      {limits && (
        <Sheet title="Monthly budgets" onClose={() => setLimits(null)}>
          {categories.map((name, i) => (
            <Field
              key={name}
              title={name + ' (₹)'}
              value={limits[i]}
              keyboardType="decimal-pad"
              onChangeText={(v) => setLimits(limits.map((old, j) => (i === j ? v : old)))}
            />
          ))}
          <T font="Semi">Total budget · {money(sum(amounts))}</T>
          <Button
            disabled={amounts.includes(null) || !sum(amounts)}
            onPress={() => {
              update({ limits: amounts });
              setLimits(null);
            }}
          >
            Save budgets
          </Button>
        </Sheet>
      )}
    </Page>
  );
}
