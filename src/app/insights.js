import { View } from 'react-native';
import { router } from 'expo-router';
import { useBook } from '../store';
import { T, Page, Tap, Icon, card, center, between, row, muted, green, red } from '../ui';
import { money, total, monthName, categories } from '../money';
import { Bars, BudgetGauge, Stripe } from '../charts';

export default function Insights() {
  const { profile, summary: s } = useBook();
  const spent = total(s.week);
  const delta = spent - s.previous;
  const onTrack = s.spent <= s.budget;
  return (
    <Page
      title="Insights"
      action={
        <View
          style={[
            center,
            { height: 40, backgroundColor: 'white', paddingHorizontal: 16, borderRadius: 20 },
          ]}
        >
          <T size={13} font="Medium">
            {monthName(s.today)}
          </T>
        </View>
      }
    >
      <View style={[card, { paddingHorizontal: 18, paddingVertical: 14, marginTop: 2, minHeight: 326 }]}>
        <Tap style={[between, { height: 44 }]} onPress={() => router.push('/history')}>
          <T font="Medium">Spent in the last 7 days</T>
          <View style={[center, { marginRight: -14, width: 44 }]}>
            <Icon name="Next" />
          </View>
        </Tap>
        <T font="Medium" size={36} style={{ lineHeight: 44, letterSpacing: -0.72 }}>
          {money(spent)}
        </T>
        <View style={[row, { gap: 6, marginBottom: 12 }]}>
          {delta < 0 ? (
            <Icon name="Down" />
          ) : delta > 0 ? (
            <Icon name="Forecast" color={red} size={16} />
          ) : null}
          <T color={delta > 0 ? red : green} size={13} style={{ lineHeight: 18, flex: 1 }}>
            {delta
              ? money(Math.abs(delta)) + (delta < 0 ? ' less' : ' more') + ' than the week before'
              : 'Same as the week before'}
          </T>
        </View>
        <Bars week={s.week} />
      </View>
      <Tap
        style={[card, { height: 190, paddingVertical: 14, paddingHorizontal: 18, gap: 8 }]}
        onPress={() => router.replace('/budgets')}
      >
        <View style={between}>
          <T font="Medium">Budget used</T>
          <View
            style={[
              center,
              {
                height: 26,
                borderRadius: 13,
                paddingHorizontal: 12,
                backgroundColor: onTrack ? '#e4f3e9' : '#fce5ea',
              },
            ]}
          >
            <T color={onTrack ? '#146b37' : red} font="Medium" size={12}>
              {onTrack ? 'On track' : 'Over budget'}
            </T>
          </View>
        </View>
        <BudgetGauge percent={s.percent} budget={s.budget} spent={s.spent} />
      </Tap>
      <View style={[card, { paddingHorizontal: 18, paddingVertical: 14, gap: 10 }]}>
        {categories.slice(0, 2).map((name, i) => (
          <Tap
            key={name}
            onPress={() => router.push({ pathname: '/history', params: { search: name } })}
            style={{ gap: 6 }}
          >
            <View style={between}>
              <T size={13} color={muted} style={{ lineHeight: 18 }}>
                {name}
              </T>
              <T size={13} font="Semi">
                {money(s.used[i])}
              </T>
            </View>
            <View style={{ height: 12, backgroundColor: '#f1f2f4', borderRadius: 6 }}>
              <View
                style={{
                  height: 12,
                  overflow: 'hidden',
                  borderRadius: 6,
                  width: Math.min(100, (100 * s.used[i]) / Math.max(1, profile.limits[i])) + '%',
                }}
              >
                <Stripe id={name} orange={!!i} />
              </View>
            </View>
          </Tap>
        ))}
      </View>
    </Page>
  );
}
