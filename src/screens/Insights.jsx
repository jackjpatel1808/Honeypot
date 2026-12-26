import { useMemo, useState } from 'react';
import { useBook } from '../store';
import { useRouter } from '../router';
import {
  T,
  Page,
  Tap,
  Segments,
  Icon,
  Badge,
  card,
  center,
  between,
  row,
  circle,
  bg,
  ink,
  muted,
  green,
  red,
  blue,
} from '../ui';
import { Bars, BudgetGauge, Stripe } from '../charts';
import { formatCurrencyAmount } from '../domain/currency';
import { INSIGHT_COPY_TEMPLATES, computeInsights } from '../domain/insights';

export default function Insights() {
  const { profile, summary: s, fxCache } = useBook();
  const { push, replace } = useRouter();
  const [view, setView] = useState('Week');
  const [offset, setOffset] = useState(0);

  const mainCurrency = String(profile?.currency || 'INR').toUpperCase();
  const fmt = (minor) => formatCurrencyAmount(minor, mainCurrency);
  const viewKey = view === 'Month' ? 'month' : 'week';

  const data = useMemo(
    () =>
      computeInsights({
        entries: profile?.entries || [],
        recurringRules: profile?.recurringRules || [],
        today: s.today,
        view: viewKey,
        offset,
        currency: mainCurrency,
        fxCache,
        templates: INSIGHT_COPY_TEMPLATES,
      }),
    [profile?.entries, profile?.recurringRules, s.today, viewKey, offset, mainCurrency, fxCache],
  );

  const onTrack = s.spent <= s.budget;
  const maxCategoryAmount = Math.max(1, ...data.topCategories.map((c) => c.amountMinor));

  function handleViewChange(next) {
    setView(next);
    setOffset(0);
  }

  return (
    <Page
      title="Insights"
      action={
        <div style={{ width: 152 }}>
          <Segments options={['Week', 'Month']} value={view} onChange={handleViewChange} />
        </div>
      }
    >
      {/* Period selector */}
      <div
        style={{
          ...between,
          paddingLeft: 4,
          paddingRight: 4,
          height: 40,
        }}
      >
        <Tap
          label={viewKey === 'week' ? 'Previous week' : 'Previous month'}
          style={circle(36, 'white')}
          onPress={() => setOffset((n) => n - 1)}
        >
          <Icon name="Back" size={18} />
        </Tap>
        <Tap
          label="Jump to current period"
          onPress={() => setOffset(0)}
          style={{
            ...center,
            height: 36,
            borderRadius: 18,
            paddingLeft: 14,
            paddingRight: 14,
            backgroundColor: 'white',
            gap: 6,
          }}
        >
          <T size={13} font="Semi">
            {data.bounds.rangeLabel}
          </T>
          {offset !== 0 && (
            <T size={11} color={blue} font="Medium">
              Today
            </T>
          )}
        </Tap>
        <Tap
          label={viewKey === 'week' ? 'Next week' : 'Next month'}
          style={{ ...circle(36, 'white'), opacity: offset >= 0 ? 0.35 : 1 }}
          disabled={offset >= 0}
          onPress={() => setOffset((n) => Math.min(0, n + 1))}
        >
          <Icon name="Next" size={18} />
        </Tap>
      </div>

      {/* Main spend & 8-week average card */}
      <div
        style={{
          ...card,
          paddingLeft: 18,
          paddingRight: 18,
          paddingTop: 14,
          paddingBottom: 16,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Tap style={{ ...between, width: '100%', height: 40 }} onPress={() => push('/history')}>
          <T font="Medium">{data.periodTitle}</T>
          <div style={{ ...center, marginRight: -12, width: 40 }}>
            <Icon name="Next" />
          </div>
        </Tap>
        <T font="Medium" size={36} style={{ lineHeight: '44px', letterSpacing: -0.72 }}>
          {fmt(data.spentMinor)}
        </T>
        <div
          style={{
            marginTop: 6,
            marginBottom: 8,
            padding: '10px 12px',
            borderRadius: 14,
            backgroundColor: bg,
          }}
        >
          <T size={13} font="Medium" color={ink} style={{ lineHeight: '19px' }}>
            {data.headline}
          </T>
        </div>
        <div style={{ ...row, gap: 6, marginBottom: 10 }}>
          {data.deltaMinor < 0 ? (
            <Icon name="Down" />
          ) : data.deltaMinor > 0 ? (
            <Icon name="Forecast" color={red} size={16} />
          ) : null}
          <T
            color={data.deltaMinor > 0 ? red : data.deltaMinor < 0 ? green : muted}
            size={13}
            style={{ lineHeight: '18px', flex: 1 }}
          >
            {data.deltaMessage}
          </T>
        </div>
        <Bars
          key={`${viewKey}-${offset}`}
          week={data.bars}
          currency={mainCurrency}
          initialSelected={(() => {
            const todayIdx = data.bars.findIndex(
              (b) => (b.endDate ? s.today >= b.date && s.today <= b.endDate : b.date === s.today),
            );
            if (todayIdx >= 0) return todayIdx;
            let bestIdx = 0;
            for (let i = 1; i < data.bars.length; i++) {
              if (data.bars[i].amount > data.bars[bestIdx].amount) bestIdx = i;
            }
            return bestIdx;
          })()}
        />
      </div>

      {/* Budget gauge (reused) */}
      <Tap
        style={{
          ...card,
          width: '100%',
          height: 190,
          paddingTop: 14,
          paddingBottom: 14,
          paddingLeft: 18,
          paddingRight: 18,
          gap: 8,
        }}
        onPress={() => replace('/budgets')}
      >
        <div style={{ ...between, width: '100%' }}>
          <T font="Medium">Budget used</T>
          <div
            style={{
              ...center,
              height: 26,
              borderRadius: 13,
              paddingLeft: 12,
              paddingRight: 12,
              backgroundColor: onTrack ? '#e4f3e9' : '#fce5ea',
            }}
          >
            <T color={onTrack ? '#146b37' : red} font="Medium" size={12}>
              {onTrack ? 'On track' : 'Over budget'}
            </T>
          </div>
        </div>
        <BudgetGauge percent={s.percent} budget={s.budget} spent={s.spent} currency={mainCurrency} />
      </Tap>

      {/* Top categories */}
      <div
        style={{
          ...card,
          paddingLeft: 18,
          paddingRight: 18,
          paddingTop: 16,
          paddingBottom: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ ...between, width: '100%' }}>
          <T font="Medium">Top categories</T>
          <T size={12} color={muted}>
            {data.topCategories.length} active
          </T>
        </div>
        {data.topCategories.length === 0 ? (
          <T size={13} color={muted}>
            {INSIGHT_COPY_TEMPLATES.emptyCategories}
          </T>
        ) : (
          data.topCategories.map((cat, i) => (
            <Tap
              key={cat.name}
              onPress={() => push({ pathname: '/history', params: { search: cat.name } })}
              style={{ width: '100%', gap: 6 }}
            >
              <div style={{ ...between, width: '100%' }}>
                <div style={{ ...row, gap: 6, minWidth: 0 }}>
                  <T size={13} font="Medium" color={ink} numberOfLines={1}>
                    {cat.name}
                  </T>
                  <T size={12} color={muted}>
                    {cat.sharePct}% · {cat.count}
                  </T>
                </div>
                <T size={13} font="Semi">
                  {fmt(cat.amountMinor)}
                </T>
              </div>
              <div style={{ width: '100%', height: 10, backgroundColor: '#f1f2f4', borderRadius: 5 }}>
                <div
                  style={{
                    position: 'relative',
                    height: 10,
                    overflow: 'hidden',
                    borderRadius: 5,
                    width: `${Math.max(4, Math.min(100, (100 * cat.amountMinor) / maxCategoryAmount))}%`,
                  }}
                >
                  <Stripe id={`insight-cat-${cat.name.replace(/\s+/g, '-')}`} orange={i % 2 === 1} />
                </div>
              </div>
            </Tap>
          ))
        )}
      </div>

      {/* Top merchants */}
      <div
        style={{
          ...card,
          paddingLeft: 18,
          paddingRight: 18,
          paddingTop: 16,
          paddingBottom: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ ...between, width: '100%' }}>
          <T font="Medium">Top merchants</T>
          <T size={12} color={muted}>
            {data.topMerchants.length} shown
          </T>
        </div>
        {data.topMerchants.length === 0 ? (
          <T size={13} color={muted}>
            {INSIGHT_COPY_TEMPLATES.emptyMerchants}
          </T>
        ) : (
          data.topMerchants.map((merchant) => (
            <Tap
              key={merchant.name}
              onPress={() => push({ pathname: '/history', params: { search: merchant.name } })}
              style={{ ...between, width: '100%', paddingTop: 4, paddingBottom: 4 }}
            >
              <div style={{ ...row, gap: 10, flex: 1, minWidth: 0 }}>
                <Badge name={merchant.category} size={34} />
                <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <T size={14} font="Medium" numberOfLines={1}>
                    {merchant.name}
                  </T>
                  <T size={12} color={muted}>
                    {merchant.count} {merchant.count === 1 ? 'entry' : 'entries'} · {merchant.sharePct}%
                  </T>
                </div>
              </div>
              <T size={14} font="Semi">
                {fmt(merchant.amountMinor)}
              </T>
            </Tap>
          ))
        )}
      </div>

      {/* Biggest changes */}
      <div
        style={{
          ...card,
          paddingLeft: 18,
          paddingRight: 18,
          paddingTop: 16,
          paddingBottom: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ ...between, width: '100%' }}>
          <T font="Medium">Biggest changes</T>
          <T size={12} color={muted}>
            vs prev {data.bounds.unit}
          </T>
        </div>
        {data.biggestChanges.length === 0 ? (
          <T size={13} color={muted}>
            {INSIGHT_COPY_TEMPLATES.emptyChanges.replace('{unit}', data.bounds.unit)}
          </T>
        ) : (
          data.biggestChanges.map((item) => {
            const isUp = item.direction === 'up';
            return (
              <Tap
                key={`${item.kind}-${item.name}`}
                onPress={() => push({ pathname: '/history', params: { search: item.name } })}
                style={{ ...between, width: '100%', paddingTop: 4, paddingBottom: 4, gap: 10 }}
              >
                <div style={{ ...row, gap: 10, flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      ...circle(30, isUp ? '#fce5ea' : '#e4f3e9'),
                    }}
                  >
                    <Icon name={isUp ? 'Forecast' : 'Down'} color={isUp ? red : green} size={14} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <T size={13} font="Medium" numberOfLines={1}>
                      {item.name}
                    </T>
                    <T size={11} color={muted} numberOfLines={1}>
                      {item.kind === 'category' ? 'Category' : 'Merchant'} ·{' '}
                      {item.prevMinor === 0
                        ? `new this ${data.bounds.unit}`
                        : `was ${fmt(item.prevMinor)}`}
                    </T>
                  </div>
                </div>
                <T size={13} font="Semi" color={isUp ? red : green}>
                  {isUp ? '+' : '−'}
                  {fmt(Math.abs(item.deltaMinor))}
                </T>
              </Tap>
            );
          })
        )}
      </div>

      {/* Subscriptions summary (reuses Phase 7 domain summary & /upcoming) */}
      <Tap
        onPress={() => push('/upcoming')}
        style={{
          ...card,
          width: '100%',
          paddingLeft: 18,
          paddingRight: 18,
          paddingTop: 16,
          paddingBottom: 16,
          gap: 10,
        }}
      >
        <div style={{ ...between, width: '100%' }}>
          <T font="Medium">Subscriptions</T>
          <div style={{ ...center, marginRight: -12, width: 36, height: 24 }}>
            <Icon name="Next" />
          </div>
        </div>
        <T size={13} color={ink} style={{ lineHeight: '19px' }}>
          {data.subscriptions.headline}
        </T>
        <div style={{ ...row, gap: 10, width: '100%' }}>
          <div
            style={{
              flex: 1,
              backgroundColor: bg,
              borderRadius: 14,
              padding: '10px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <T size={11} color={muted}>
              Active
            </T>
            <T size={15} font="Semi">
              {data.subscriptions.count}
            </T>
          </div>
          <div
            style={{
              flex: 1,
              backgroundColor: bg,
              borderRadius: 14,
              padding: '10px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <T size={11} color={muted}>
              Monthly
            </T>
            <T size={15} font="Semi">
              {fmt(data.subscriptions.monthlyMinor)}
            </T>
          </div>
          <div
            style={{
              flex: 1,
              backgroundColor: bg,
              borderRadius: 14,
              padding: '10px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <T size={11} color={muted}>
              Yearly
            </T>
            <T size={15} font="Semi">
              {fmt(data.subscriptions.yearlyMinor)}
            </T>
          </div>
        </div>
      </Tap>
    </Page>
  );
}
