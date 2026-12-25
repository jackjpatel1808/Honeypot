import { useEffect, useState } from 'react';
import { useBook } from '../store';
import {
  T,
  Page,
  Tap,
  Icon,
  Sheet,
  Field,
  Segments,
  Button,
  card,
  center,
  between,
  row,
  ink,
  muted,
  green,
  red,
  circle,
} from '../ui';
import { paise, categories, colors, sum } from '../money';
import { formatAmount, currencySymbol } from '../domain/entryDraft';
import {
  DEFAULT_BUDGET_CONFIG,
  computeBudgetForecast,
  evaluateBudgetAlerts,
} from '../domain/budgets';
import { Ticks, SpendingRing, BudgetLineChart } from '../charts';

export default function Budgets() {
  const { profile, today, update, updateBudgetConfig, dismissBudgetAlert } = useBook();
  const [editOpen, setEditOpen] = useState(false);
  const [active, setActive] = useState(null);

  const mainCurrency = (profile.currency || 'INR').toUpperCase();
  const config = { ...DEFAULT_BUDGET_CONFIG, ...(profile.budgetConfig || {}) };
  const forecast = computeBudgetForecast({
    entries: profile.entries || [],
    bills: profile.bills || [],
    categoryNames: categories,
    categoryLimits: profile.limits || [],
    today,
    config,
    currency: mainCurrency,
  });

  const alerts = evaluateBudgetAlerts(forecast, config.seenAlerts || {}, mainCurrency);

  // Trigger native browser notification only if the user already granted permission.
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      window.Notification.permission !== 'granted'
    ) {
      return;
    }
    for (const alert of alerts) {
      try {
        new window.Notification(alert.title, { body: alert.message });
      } catch {
        // Ignore browser notification restrictions inside sandboxed frames.
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alerts.map((a) => a.key).join('|')]);

  const usedForRing = forecast.categories.map((c) => c.spentMinor);
  const fmt = (minor) => formatAmount(minor, mainCurrency);
  const periodLabel =
    config.period === 'weekly'
      ? 'Weekly'
      : config.period === 'custom'
        ? `From day ${config.startDay}`
        : 'Monthly';

  return (
    <Page
      title="Budgets"
      action={
        <Tap label="Edit budgets" onPress={() => setEditOpen(true)} style={circle(44)}>
          <Icon name="Add" />
        </Tap>
      }
    >
      {alerts.map((alert) => (
        <div
          key={alert.key}
          style={{
            ...between,
            gap: 10,
            backgroundColor: alert.level === 'danger' ? '#fce5ea' : '#fcf1dc',
            borderRadius: 20,
            padding: '12px 14px',
          }}
        >
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <T size={12} font="Semi" color={alert.level === 'danger' ? red : '#8b5400'}>
              {alert.title}
            </T>
            <T size={12} color={ink}>
              {alert.message}
            </T>
          </div>
          <Tap
            label="Dismiss alert"
            onPress={() => dismissBudgetAlert(alert.key)}
            style={circle(28, 'white')}
          >
            <T size={14} color={muted}>
              ×
            </T>
          </Tap>
        </div>
      ))}

      <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={between}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <T size={12} color={muted}>
              {periodLabel} · {forecast.leftMinor < 0 ? 'Over by' : 'Left'}
            </T>
            <T
              size={30}
              font="Semi"
              color={forecast.leftMinor < 0 ? red : ink}
              numberOfLines={1}
              style={{ fontVariantNumeric: 'tabular-nums', lineHeight: '36px' }}
            >
              {fmt(Math.abs(forecast.leftMinor))}
            </T>
          </div>
          <div
            style={{
              ...row,
              alignSelf: 'flex-start',
              gap: 6,
              borderRadius: 20,
              backgroundColor: forecast.onTrack ? '#e4f3e9' : '#fce5ea',
              paddingLeft: 12,
              paddingRight: 12,
              height: 30,
              flexShrink: 0,
            }}
          >
            <span style={circle(8, forecast.onTrack ? '#2f9e73' : red)} />
            <T size={12} color={forecast.onTrack ? green : red} font="Medium">
              {forecast.leftMinor < 0 ? 'Over' : forecast.onTrack ? 'On track' : 'At risk'}
            </T>
          </div>
        </div>

        <T font="News" size={18} style={{ lineHeight: '24px' }}>
          {forecast.statusText}
        </T>

        <div style={{ ...between, alignItems: 'stretch', gap: 8 }}>
          {[
            ['Limit', fmt(forecast.limitMinor)],
            ['Spent', fmt(forecast.spentMinor)],
            ['A day', fmt(forecast.aDayMinor)],
            ['Days left', `${forecast.period.daysRemaining}d`],
          ].map(([k, v], i) => (
            <div
              key={k}
              style={{
                flex: 1,
                minWidth: 0,
                paddingLeft: i ? 8 : 0,
                borderLeft: i ? '1px solid #eee' : 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <T size={11} color={muted} numberOfLines={1}>
                {k}
              </T>
              <T
                size={13}
                font="Semi"
                numberOfLines={1}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {v}
              </T>
            </div>
          ))}
        </div>

        {config.carryOver && forecast.carryOverMinor !== 0 && (
          <T size={11} color={forecast.carryOverMinor > 0 ? green : red}>
            Includes {forecast.carryOverMinor > 0 ? '+' : '−'}
            {fmt(Math.abs(forecast.carryOverMinor))} carry-over from previous period.
          </T>
        )}

        <BudgetLineChart forecast={forecast} currency={mainCurrency} showReset={false} />
      </div>

      <div style={{ ...card, ...center, height: 224 }}>
        <SpendingRing
          used={usedForRing}
          budget={forecast.limitMinor}
          names={categories}
          activeIndex={active}
          onActiveChange={setActive}
        />
      </div>

      <div
        style={{
          ...card,
          paddingLeft: 10,
          paddingRight: 10,
          paddingTop: 10,
          paddingBottom: 10,
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        <div style={{ ...between, padding: '4px 10px 6px' }}>
          <T size={13} font="Semi">
            Categories by risk
          </T>
          <T size={11} color={muted}>
            {forecast.usedPct}% used
          </T>
        </div>
        {forecast.categoriesByRisk.map((cat) => {
          const i = cat.index;
          const isActive = active === i;
          return (
            <button
              key={cat.name}
              type="button"
              aria-pressed={isActive}
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive((prev) => (prev === i ? null : prev))}
              onClick={() => setEditOpen(true)}
              className="hp-tap"
              style={{
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
                padding: '8px 10px',
                borderRadius: 16,
                backgroundColor: isActive ? '#f4f5f7' : 'transparent',
                opacity: active === null || isActive ? 1 : 0.48,
              }}
            >
              <div style={{ ...between, width: '100%' }}>
                <div style={{ ...row, gap: 8 }}>
                  <span style={circle(isActive ? 10 : 8, colors[i])} />
                  <T size={13} font="Semi">
                    {cat.name}
                  </T>
                </div>
                <T size={13} color={isActive ? ink : muted} font={isActive ? 'Medium' : 'Geist'}>
                  {fmt(cat.spentMinor)} of {fmt(cat.limitMinor)}
                </T>
              </div>
              <Ticks value={cat.spentMinor / Math.max(1, cat.limitMinor)} color={colors[i]} />
              <div style={{ ...between, width: '100%' }}>
                <T
                  size={11}
                  color={cat.leftMinor < 0 ? red : cat.riskTier === 2 ? '#8b5400' : muted}
                  style={
                    cat.leftMinor < 0
                      ? {
                          backgroundColor: '#fce2e8',
                          paddingLeft: 8,
                          paddingRight: 8,
                          paddingTop: 1,
                          paddingBottom: 1,
                          borderRadius: 8,
                        }
                      : null
                  }
                >
                  {fmt(Math.abs(cat.leftMinor))}
                  {cat.leftMinor < 0 ? ' over' : ' left'}
                </T>
                <T size={11} color={cat.riskTier >= 2 ? red : muted}>
                  {cat.riskTier === 3
                    ? 'Over budget'
                    : cat.riskTier === 2
                      ? 'Projected over'
                      : cat.riskTier === 1
                        ? '80%+ used'
                        : `${cat.usedPct}%`}
                </T>
              </div>
            </button>
          );
        })}
      </div>

      {editOpen && (
        <BudgetSettingsSheet
          currency={mainCurrency}
          limits={profile.limits}
          config={config}
          onClose={() => setEditOpen(false)}
          onSave={(nextLimits, nextConfig) => {
            update({ limits: nextLimits });
            updateBudgetConfig(nextConfig);
            setEditOpen(false);
          }}
        />
      )}
    </Page>
  );
}

function BudgetSettingsSheet({ currency, limits, config, onClose, onSave }) {
  const [draftLimits, setDraftLimits] = useState(limits.map((v) => String(v / 100)));
  const [overallText, setOverallText] = useState(
    config.overallLimitMinor > 0 ? String(config.overallLimitMinor / 100) : '',
  );
  const [period, setPeriod] = useState(config.period || 'monthly');
  const [startDay, setStartDay] = useState(String(config.startDay || 1));
  const [carryOver, setCarryOver] = useState(!!config.carryOver);

  const parsedLimits = draftLimits.map(paise);
  const parsedOverall = overallText.trim() ? paise(overallText.trim()) : 0;
  const parsedStartDay = Math.min(28, Math.max(1, Number.parseInt(startDay, 10) || 1));
  const valid = !parsedLimits.includes(null) && parsedOverall !== null && (sum(parsedLimits) > 0 || parsedOverall > 0);
  const sym = currencySymbol(currency);

  return (
    <Sheet title="Budget settings" onClose={onClose}>
      <T size={12} color={muted}>
        Period
      </T>
      <Segments
        options={['Weekly', 'Monthly', 'Custom']}
        value={period === 'weekly' ? 'Weekly' : period === 'custom' ? 'Custom' : 'Monthly'}
        onChange={(v) => setPeriod(v.toLowerCase())}
      />
      {period === 'custom' && (
        <Field
          title="Start day of month (1–28)"
          inputMode="numeric"
          value={startDay}
          onChangeText={setStartDay}
          maxLength={2}
        />
      )}

      <T size={12} color={muted}>
        Carry over unspent / overspent
      </T>
      <Segments
        options={['Off', 'On']}
        value={carryOver ? 'On' : 'Off'}
        onChange={(v) => setCarryOver(v === 'On')}
      />

      <Field
        title={`Overall limit override (${sym}, optional)`}
        placeholder="Leave blank to sum categories"
        inputMode="decimal"
        value={overallText}
        onChangeText={setOverallText}
      />

      {categories.map((name, i) => (
        <Field
          key={name}
          title={`${name} (${sym})`}
          value={draftLimits[i]}
          inputMode="decimal"
          onChangeText={(v) => setDraftLimits(draftLimits.map((old, j) => (i === j ? v : old)))}
        />
      ))}

      <T font="Semi">
        Total budget ·{' '}
        {formatAmount(
          parsedOverall > 0 ? parsedOverall : sum(parsedLimits.filter((v) => v !== null)),
          currency,
        )}
      </T>

      <Button
        disabled={!valid}
        onPress={() =>
          onSave(parsedLimits, {
            period,
            startDay: parsedStartDay,
            carryOver,
            overallLimitMinor: parsedOverall || 0,
          })
        }
      >
        Save budgets
      </Button>
    </Sheet>
  );
}
