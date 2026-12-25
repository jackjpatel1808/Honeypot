import { useState } from 'react';
import { useBook } from '../store';
import { useRouter } from '../router';
import {
  CurrencyPickerSheet,
  Page,
  T,
  Tap,
  Button,
  Segments,
  Sheet,
  Field,
  Icon,
  card,
  row,
  between,
  center,
  circle,
  bg,
  ink,
  muted,
  blue,
  green,
  red,
} from '../ui';
import { label, money } from '../money';
import { formatAmount } from '../domain/entryDraft';
import {
  WIDGET_CATALOG,
  buildWidgetSnapshots,
  isValidPasscode,
  maskAmountText,
  reorderWidgets,
} from '../domain/settings';

const AUTO_LOCK_OPTIONS = [
  { value: 0, label: 'Manual' },
  { value: 1, label: '1 min' },
  { value: 5, label: '5 min' },
  { value: 15, label: '15 min' },
];

function ToggleSwitch({ checked, onToggle, label: ariaLabel }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onToggle}
      className="hp-tap"
      style={{
        width: 48,
        height: 28,
        borderRadius: 14,
        backgroundColor: checked ? ink : '#dcdcd9',
        padding: 3,
        display: 'flex',
        alignItems: 'center',
        justifyContent: checked ? 'flex-end' : 'flex-start',
        transition: 'background-color 160ms ease',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: 'white',
          boxShadow: '0 1px 4px rgba(17,18,20,0.18)',
        }}
      />
    </button>
  );
}

function PasscodeSheet({ isUpdate, onSave, onClose }) {
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit() {
    setError('');
    if (!isValidPasscode(pin)) {
      setError('Enter a 4-digit or 6-digit numeric passcode.');
      return;
    }
    if (pin !== confirm) {
      setError('Passcodes do not match.');
      return;
    }
    setSaving(true);
    try {
      await onSave(pin);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save passcode.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <T size={13} color={muted}>
        {isUpdate
          ? 'Enter a new 4 or 6 digit passcode. It is hashed with salted PBKDF2 on this browser.'
          : 'Lock Honeypot locally on this browser with a 4 or 6 digit passcode. Nothing leaves your device.'}
      </T>
      <Field
        autoFocus
        title="New passcode (4 or 6 digits)"
        type="password"
        inputMode="numeric"
        maxLength={6}
        placeholder="••••"
        value={pin}
        onChangeText={(val) => setPin(val.replace(/\D/g, '').slice(0, 6))}
      />
      <Field
        title="Confirm passcode"
        type="password"
        inputMode="numeric"
        maxLength={6}
        placeholder="••••"
        value={confirm}
        onChangeText={(val) => setConfirm(val.replace(/\D/g, '').slice(0, 6))}
      />
      {error && (
        <T size={12} color={red}>
          {error}
        </T>
      )}
      <Button disabled={saving || !pin || !confirm} onPress={submit}>
        {saving ? 'Saving…' : isUpdate ? 'Update passcode' : 'Enable app lock'}
      </Button>
    </>
  );
}

export default function Settings() {
  const {
    profile: p,
    summary: s,
    today,
    select,
    fxCache,
    fxStatus,
    refreshFxRates,
    setMainCurrency,
    settings,
    updateSettings,
    enablePasscode,
    disablePasscode,
    lockNow,
    clearLedgerEntries,
  } = useBook();
  const { push } = useRouter();

  const [tab, setTab] = useState('General');
  const [sheet, setSheet] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const mainCurrency = (p.currency || 'INR').toUpperCase();
  const hidden = settings.hideAmounts;
  const snapshots = buildWidgetSnapshots({ profile: p, summary: s, today });
  const widgetMetaById = new Map(WIDGET_CATALOG.map((w) => [w.id, w]));
  const enabledWidgets = settings.widgets.filter((w) => w.enabled);

  function toggleWidget(id) {
    updateSettings((prev) => ({
      ...prev,
      widgets: prev.widgets.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w)),
    }));
  }

  function moveWidget(fromIdx, toIdx) {
    updateSettings((prev) => ({
      ...prev,
      widgets: reorderWidgets(prev.widgets, fromIdx, toIdx),
    }));
  }

  return (
    <Page title="Settings" detail>
      <Segments options={['General', 'Widgets', 'Security']} value={tab} onChange={setTab} />

      {tab === 'General' && (
        <>
          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={between}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <T font="Semi" size={15}>
                  {p.name}
                  {p.demo ? ' · Demo' : ''}
                </T>
                <T size={12} color={muted}>
                  Main currency: {mainCurrency}
                  {fxCache?.latestDate ? ` · Rates ${fxCache.latestDate}` : ''}
                  {fxStatus === 'offline' ? ' (offline)' : ''}
                </T>
              </div>
              <Tap
                label="Switch ledger"
                onPress={() => select(null)}
                style={{
                  height: 34,
                  paddingLeft: 12,
                  paddingRight: 12,
                  borderRadius: 17,
                  backgroundColor: bg,
                  ...center,
                }}
              >
                <T size={12} font="Medium">
                  Switch
                </T>
              </Tap>
            </div>
            <div style={{ ...row, gap: 8 }}>
              <Button light style={{ flex: 1, height: 44 }} onPress={() => setSheet('Currency')}>
                Currency ({mainCurrency})
              </Button>
              <Button
                light
                style={{ flex: 1, height: 44 }}
                onPress={() => refreshFxRates(mainCurrency, true)}
              >
                {fxStatus === 'fetching' ? 'Refreshing…' : 'Refresh rates'}
              </Button>
            </div>
          </div>

          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <T font="Semi" size={14}>
              Preferences
            </T>

            <div style={between}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <T size={14} font="Medium">
                  Hide amounts
                </T>
                <T size={12} color={muted}>
                  Mask balances and widget totals
                </T>
              </div>
              <ToggleSwitch
                label="Hide amounts"
                checked={settings.hideAmounts}
                onToggle={() => updateSettings({ hideAmounts: !settings.hideAmounts })}
              />
            </div>

            <div style={{ ...between, paddingTop: 10, borderTop: '1px solid #f0f1f3' }}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <T size={14} font="Medium">
                  Show widgets on Home
                </T>
                <T size={12} color={muted}>
                  Compact glance strip below the log
                </T>
              </div>
              <ToggleSwitch
                label="Show widgets on Home"
                checked={settings.showWidgetsOnHome}
                onToggle={() => updateSettings({ showWidgetsOnHome: !settings.showWidgetsOnHome })}
              />
            </div>

            <div style={{ ...between, paddingTop: 10, borderTop: '1px solid #f0f1f3' }}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <T size={14} font="Medium">
                  Subtle haptics
                </T>
                <T size={12} color={muted}>
                  Vibrate gently on supported devices
                </T>
              </div>
              <ToggleSwitch
                label="Subtle haptics"
                checked={settings.haptics}
                onToggle={() => updateSettings({ haptics: !settings.haptics })}
              />
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                paddingTop: 10,
                borderTop: '1px solid #f0f1f3',
              }}
            >
              <T size={13} font="Medium">
                Week starts on
              </T>
              <Segments
                options={['Sunday', 'Monday']}
                value={settings.weekStart === 'mon' ? 'Monday' : 'Sunday'}
                onChange={(val) => updateSettings({ weekStart: val === 'Monday' ? 'mon' : 'sun' })}
              />
            </div>
          </div>

          <div style={{ ...card, padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {[
              ['Balances', 'Accounts & categories', 'Case', '/balances'],
              ['Budgets', 'Monthly limits & rollover', 'Forecast', '/budgets'],
              ['Upcoming', 'Bills, subscriptions & paychecks', 'Bell', '/upcoming'],
              ['Debts', 'People, splits & installments', 'Flag', '/debts'],
              ['Data', 'Import CSV/PDF & export backup', 'Download', '/data'],
            ].map(([heading, sub, icon, route], i) => (
              <Tap
                key={route}
                onPress={() => push(route)}
                style={{
                  ...between,
                  gap: 10,
                  padding: '12px 10px',
                  borderTop: i > 0 ? '1px solid #f0f1f3' : 'none',
                }}
              >
                <div style={{ ...row, gap: 10, flex: 1, minWidth: 0 }}>
                  <div style={circle(36, '#f4f5f7')}>
                    <Icon name={icon} size={17} color={ink} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <T size={14} font="Medium">
                      {heading}
                    </T>
                    <T size={12} color={muted} numberOfLines={1}>
                      {sub}
                    </T>
                  </div>
                </div>
                <Icon name="Next" size={16} color={muted} />
              </Tap>
            ))}
          </div>

          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <T font="Semi" size={14} color={red}>
              Reset active ledger
            </T>
            <T size={12} color={muted}>
              Clears entries, transfers, debts, and plans in “{p.name}”. Accounts and categories are
              kept. Export a JSON backup first if you want a copy.
            </T>
            {confirmClear ? (
              <div style={{ ...row, gap: 8 }}>
                <Button light style={{ flex: 1, height: 42 }} onPress={() => setConfirmClear(false)}>
                  Cancel
                </Button>
                <Button
                  style={{ flex: 1, height: 42, backgroundColor: red }}
                  onPress={() => {
                    clearLedgerEntries();
                    setConfirmClear(false);
                  }}
                >
                  Confirm clear
                </Button>
              </div>
            ) : (
              <Button light style={{ height: 44 }} onPress={() => setConfirmClear(true)}>
                Clear ledger entries
              </Button>
            )}
          </div>
        </>
      )}

      {tab === 'Widgets' && (
        <>
          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={between}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <T font="Semi" size={14}>
                  Home widget strip
                </T>
                <T size={12} color={muted}>
                  {enabledWidgets.length} of {settings.widgets.length} enabled
                </T>
              </div>
              <ToggleSwitch
                label="Show widgets on Home"
                checked={settings.showWidgetsOnHome}
                onToggle={() => updateSettings({ showWidgetsOnHome: !settings.showWidgetsOnHome })}
              />
            </div>

            {settings.widgets.map((item, idx) => {
              const meta = widgetMetaById.get(item.id);
              if (!meta) return null;
              return (
                <div
                  key={item.id}
                  style={{
                    ...between,
                    gap: 8,
                    paddingTop: 10,
                    borderTop: '1px solid #f0f1f3',
                  }}
                >
                  <div style={{ ...row, gap: 10, flex: 1, minWidth: 0 }}>
                    <div style={circle(36, item.enabled ? '#eff1fd' : '#f4f5f7')}>
                      <Icon name={meta.icon} size={17} color={item.enabled ? blue : muted} />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <T size={13} font="Medium" numberOfLines={1}>
                        {meta.title}
                      </T>
                      <T size={11} color={muted} numberOfLines={1}>
                        {meta.description}
                      </T>
                    </div>
                  </div>
                  <div style={{ ...row, gap: 6, flexShrink: 0 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <Tap
                        label={`Move ${meta.title} up`}
                        disabled={idx === 0}
                        onPress={() => moveWidget(idx, idx - 1)}
                        style={{
                          ...center,
                          width: 24,
                          height: 18,
                          borderRadius: 6,
                          backgroundColor: '#f4f5f7',
                          opacity: idx === 0 ? 0.3 : 1,
                        }}
                      >
                        <T size={9}>▲</T>
                      </Tap>
                      <Tap
                        label={`Move ${meta.title} down`}
                        disabled={idx === settings.widgets.length - 1}
                        onPress={() => moveWidget(idx, idx + 1)}
                        style={{
                          ...center,
                          width: 24,
                          height: 18,
                          borderRadius: 6,
                          backgroundColor: '#f4f5f7',
                          opacity: idx === settings.widgets.length - 1 ? 0.3 : 1,
                        }}
                      >
                        <T size={9}>▼</T>
                      </Tap>
                    </div>
                    <ToggleSwitch
                      label={`Toggle ${meta.title} widget`}
                      checked={item.enabled}
                      onToggle={() => toggleWidget(item.id)}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <T size={12} font="Semi" color={muted} style={{ paddingLeft: 6 }}>
            Live preview
          </T>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {enabledWidgets.map((w) => {
              if (w.id === 'safe_to_spend') {
                const d = snapshots.safe_to_spend;
                return (
                  <Tap
                    key={w.id}
                    onPress={() => push('/forecast')}
                    style={{
                      background: 'linear-gradient(155deg, #1e46a9 0%, #4266ca 100%)',
                      borderRadius: 22,
                      padding: 14,
                      gap: 4,
                      alignItems: 'flex-start',
                    }}
                  >
                    <T size={11} color="#dce7ff">
                      Safe to spend
                    </T>
                    <T font="Semi" size={18} color="white" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {maskAmountText(money(d.safeMinor), hidden)}
                    </T>
                    <T size={10} color="#dce7ff">
                      {d.daysLeft}d left · {maskAmountText(money(d.dailyAllowance), hidden)}/day
                    </T>
                  </Tap>
                );
              }
              if (w.id === 'quick_add') {
                return (
                  <div
                    key={w.id}
                    style={{
                      ...card,
                      padding: 12,
                      borderRadius: 22,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <T size={11} color={muted}>
                      Quick add
                    </T>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      {snapshots.quick_add.actions.map((act) => (
                        <Tap
                          key={act.id}
                          onPress={() => push(act.route)}
                          style={{
                            ...center,
                            flexDirection: 'row',
                            gap: 4,
                            height: 30,
                            borderRadius: 12,
                            backgroundColor: '#f4f5f7',
                          }}
                        >
                          <Icon name={act.icon} size={12} color={ink} />
                          <T size={10} font="Medium">
                            {act.label}
                          </T>
                        </Tap>
                      ))}
                    </div>
                  </div>
                );
              }
              if (w.id === 'upcoming_bills') {
                const d = snapshots.upcoming_bills;
                return (
                  <Tap
                    key={w.id}
                    onPress={() => push('/upcoming')}
                    style={{
                      ...card,
                      padding: 14,
                      borderRadius: 22,
                      gap: 5,
                      alignItems: 'flex-start',
                    }}
                  >
                    <T size={11} color={muted}>
                      Upcoming bills
                    </T>
                    {d.items.length === 0 ? (
                      <T size={12} color={muted}>
                        All clear
                      </T>
                    ) : (
                      d.items.slice(0, 2).map((bill) => (
                        <div key={bill.key} style={{ ...between, width: '100%', gap: 4 }}>
                          <T size={11} font="Medium" numberOfLines={1} style={{ flex: 1 }}>
                            {bill.name}
                          </T>
                          <T
                            size={11}
                            font="Semi"
                            color={bill.income ? green : ink}
                            style={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {maskAmountText(formatAmount(bill.amount, bill.currency), hidden)}
                          </T>
                        </div>
                      ))
                    )}
                  </Tap>
                );
              }
              const d = snapshots.goal_progress;
              return (
                <Tap
                  key={w.id}
                  onPress={() => push('/goal')}
                  style={{
                    ...card,
                    padding: 14,
                    borderRadius: 22,
                    gap: 5,
                    alignItems: 'flex-start',
                  }}
                >
                  <T size={11} color={muted}>
                    Goal progress
                  </T>
                  {d.hasGoal ? (
                    <>
                      <T size={13} font="Semi" numberOfLines={1}>
                        {d.name} · {d.percent}%
                      </T>
                      <div
                        style={{
                          width: '100%',
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: '#e9e9e7',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${d.percent}%`,
                            height: '100%',
                            backgroundColor: green,
                            borderRadius: 3,
                          }}
                        />
                      </div>
                      <T size={10} color={muted}>
                        {d.nextDate ? `Next ${label(d.nextDate)}` : 'In progress'}
                      </T>
                    </>
                  ) : (
                    <T size={12} color={muted}>
                      Tap to set a goal
                    </T>
                  )}
                </Tap>
              );
            })}
          </div>
        </>
      )}

      {tab === 'Security' && (
        <>
          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ ...row, gap: 10 }}>
              <div style={circle(42, settings.lock.enabled ? '#e4f3e9' : bg)}>
                <Icon
                  name="Lock"
                  size={19}
                  color={settings.lock.enabled ? green : ink}
                />
              </div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <T font="Semi" size={15}>
                  App passcode lock
                </T>
                <T size={12} color={muted}>
                  {settings.lock.enabled
                    ? `Enabled · ${settings.lock.length}-digit passcode`
                    : 'Off · anyone with this browser can open Honeypot'}
                </T>
              </div>
            </div>

            {settings.lock.enabled ? (
              <>
                <div style={{ ...row, gap: 8 }}>
                  <Button style={{ flex: 1, height: 46 }} onPress={lockNow}>
                    Lock now
                  </Button>
                  <Button light style={{ flex: 1, height: 46 }} onPress={() => setSheet('Passcode')}>
                    Change PIN
                  </Button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <T size={12} color={muted}>
                    Auto-lock after inactivity
                  </T>
                  <div style={{ ...row, gap: 6, flexWrap: 'wrap' }}>
                    {AUTO_LOCK_OPTIONS.map((opt) => {
                      const active = settings.autoLockMinutes === opt.value;
                      return (
                        <Tap
                          key={opt.value}
                          onPress={() => updateSettings({ autoLockMinutes: opt.value })}
                          style={{
                            height: 34,
                            paddingLeft: 13,
                            paddingRight: 13,
                            borderRadius: 17,
                            backgroundColor: active ? ink : '#f4f5f7',
                            ...center,
                          }}
                        >
                          <T size={12} font="Medium" color={active ? 'white' : ink}>
                            {opt.label}
                          </T>
                        </Tap>
                      );
                    })}
                  </div>
                </div>

                <Button light style={{ height: 44 }} onPress={disablePasscode}>
                  Remove passcode lock
                </Button>
              </>
            ) : (
              <Button onPress={() => setSheet('Passcode')}>Set passcode lock</Button>
            )}
          </div>

          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={between}>
              <div style={{ ...row, gap: 10 }}>
                <div style={circle(38, bg)}>
                  <Icon name={hidden ? 'EyeOff' : 'Eye'} size={17} color={ink} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <T size={14} font="Medium">
                    Privacy mask
                  </T>
                  <T size={12} color={muted}>
                    Hide amounts on Home & widgets
                  </T>
                </div>
              </div>
              <ToggleSwitch
                label="Privacy mask"
                checked={settings.hideAmounts}
                onToggle={() => updateSettings({ hideAmounts: !settings.hideAmounts })}
              />
            </div>
          </div>

          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <T font="Semi" size={14}>
              How your data stays private
            </T>
            {[
              'Your ledger lives in an offline SQLite database inside this browser.',
              'Passcodes are stored as a salted PBKDF2-SHA256 hash — never in plain text.',
              'Repeated wrong attempts trigger a temporary lockout cooldown.',
              'Optional AI parsing (quick type, receipt scan, PDF import) runs server-side with stateless requests.',
            ].map((line) => (
              <div key={line} style={{ ...row, alignItems: 'flex-start', gap: 8 }}>
                <Icon name="Check" size={14} color={green} />
                <T size={12} color={muted} style={{ flex: 1, lineHeight: '18px' }}>
                  {line}
                </T>
              </div>
            ))}
          </div>
        </>
      )}

      {sheet === 'Currency' && (
        <Sheet title="Main currency" onClose={() => setSheet('')}>
          <CurrencyPickerSheet
            value={mainCurrency}
            onSelect={(code) => {
              setMainCurrency(code);
              setSheet('');
            }}
          />
        </Sheet>
      )}

      {sheet === 'Passcode' && (
        <Sheet
          title={settings.lock.enabled ? 'Change passcode' : 'Set passcode'}
          onClose={() => setSheet('')}
        >
          <PasscodeSheet
            isUpdate={settings.lock.enabled}
            onSave={enablePasscode}
            onClose={() => setSheet('')}
          />
        </Sheet>
      )}
    </Page>
  );
}
