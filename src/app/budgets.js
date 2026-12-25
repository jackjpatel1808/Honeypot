import { useState } from 'react';
import { View, Pressable, Platform } from 'react-native';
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
  const [active, setActive] = useState(null);
  const pointer = Platform.OS === 'web' ? { cursor: 'pointer' } : null;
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
        <SpendingRing
          used={s.used}
          budget={s.budget}
          names={categories}
          activeIndex={active}
          onActiveChange={setActive}
        />
      </View>
      <View style={[card, { paddingHorizontal: 10, paddingVertical: 10, gap: 4 }]}>
        {categories.map((name, i) => {
          const left = profile.limits[i] - s.used[i];
          const isActive = active === i;
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              onHoverIn={() => setActive(i)}
              onHoverOut={() => setActive((prev) => (prev === i ? null : prev))}
              onPressIn={() => setActive(i)}
              onPressOut={() => setActive((prev) => (prev === i ? null : prev))}
              onPress={edit}
              style={[
                {
                  gap: 5,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderRadius: 16,
                  backgroundColor: isActive ? '#f4f5f7' : 'transparent',
                  opacity: active === null || isActive ? 1 : 0.48,
                },
                pointer,
              ]}
            >
              <View style={between}>
                <View style={[row, { gap: 8 }]}>
                  <View style={circle(isActive ? 10 : 8, colors[i])} />
                  <T size={13} font="Semi">
                    {name}
                  </T>
                </View>
                <T size={13} color={isActive ? '#111214' : muted} font={isActive ? 'Medium' : 'Geist'}>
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
            </Pressable>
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
