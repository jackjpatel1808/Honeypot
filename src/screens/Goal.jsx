import { useState } from 'react';
import { useBook } from '../store';
import { useRouter } from '../router';
import {
  T,
  Tap,
  Sheet,
  Button,
  Field,
  Glow,
  Icon,
  center,
  circle,
  row,
  between,
  ink,
  muted,
  bg,
  green,
  blue,
  red,
} from '../ui';
import { money, paise, dayOf, shift, monthOf, label, total, validDate } from '../money';
import { Ring } from '../charts';
import { computeGoalProjection } from '../domain/obligations';

export default function Goal() {
  const { profile: p, summary: s, update } = useBook();
  const { back } = useRouter();
  const g = p.goal;
  const [panel, setPanel] = useState('');
  const [hoveredBar, setHoveredBar] = useState(null);
  const [pinnedBar, setPinnedBar] = useState(3);
  const activeBar = hoveredBar ?? pinnedBar;
  const next = dayOf(s.today) < 2 ? monthOf(s.today) + '-02' : shift(s.today, 1, 1);

  function change(patch) {
    update({ goal: { ...g, ...patch } });
    setPanel('');
  }

  const accountOptions = (p.accounts || [])
    .filter((a) => typeof a === 'string' || !a.archived)
    .map((a) => (typeof a === 'string' ? { id: null, name: a } : { id: a.id, name: a.name }));

  if (!g) return <GoalEdit today={s.today} next={next} accounts={accountOptions} save={change} close={back} />;

  const projection = computeGoalProjection(g, s.today);
  const left = projection.leftMinor;
  const finish = projection.estimatedFinish;
  const statusColor =
    projection.status === 'Reached' || projection.status === 'On track'
      ? green
      : projection.status === 'Behind'
        ? '#8b5400'
        : red;
  const chart = [-3, -2, -1, 0].map((offset) => {
    const date = shift(s.today, 0, offset);
    return { date, value: total(g.moves.filter((m) => monthOf(m.date) === monthOf(date))) };
  });
  const maximum = Math.max(1, ...chart.map((c) => Math.abs(c.value)));

  return (
    <div
      style={{
        position: 'relative',
        minHeight: '100vh',
        background: 'linear-gradient(180deg, #98592e 0%, #8c481d 45%, #ab622b 100%)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Glow id="gold" color="#dc995b" x="9%" y="14%" r="43%" />
      <div
        className="hp-detail-enter"
        style={{
          position: 'relative',
          flexGrow: 1,
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          maxWidth: 520,
          margin: '0 auto',
          paddingTop: 24,
        }}
      >
        <div style={{ ...between, paddingLeft: 16, paddingRight: 16 }}>
          <Tap label="Back" onPress={back} style={circle(44, '#ffffff26')}>
            <Icon name="Arrow" color="white" />
          </Tap>
          <T color="white" font="Medium">
            Savings goal
          </T>
          <Tap label="Edit savings goal" onPress={() => setPanel('Edit')} style={circle(44, '#ffffff26')}>
            <Icon name="Other" color="white" />
          </Tap>
        </div>

        <div style={{ ...center, flexDirection: 'column', padding: '20px 16px', gap: 5 }}>
          <T color="white" size={40} font="News" numberOfLines={1}>
            {g.name}
          </T>
          <T color="#ffeddf" size={16}>
            {money(s.saved)} of {money(g.target)}
          </T>
        </div>

        <div
          style={{
            ...between,
            marginLeft: 16,
            marginRight: 16,
            backgroundColor: '#371a0944',
            borderRadius: 26,
            padding: 18,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <T font="Medium" color="white" size={15}>
              Goal progress
            </T>
            <T color="#ffeddf" size={13}>
              {money(left)} to go
            </T>
          </div>
          <Ring fraction={s.saved / g.target} />
        </div>

        <div style={{ ...row, gap: 8, margin: '10px 16px 16px' }}>
          {[
            ['Minus', 'Withdraw'],
            ['Add', 'Add money'],
            ['Lock', g.locked ? 'Unlock' : 'Lock'],
          ].map(([icon, name]) => (
            <Tap
              key={name}
              onPress={() => (icon === 'Lock' ? change({ locked: !g.locked }) : setPanel(name))}
              disabled={name === 'Withdraw' && (g.locked || !s.saved)}
              style={{
                ...center,
                height: 76,
                gap: 5,
                flex: 1,
                borderRadius: 22,
                backgroundColor: 'white',
              }}
            >
              <span style={circle(28, '#f6f2ee')}>
                <Icon name={icon} size={15} />
              </span>
              <T size={13} font="Medium">
                {name}
              </T>
            </Tap>
          ))}
        </div>

        <div
          style={{
            flexGrow: 1,
            backgroundColor: 'white',
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            paddingLeft: 20,
            paddingRight: 20,
            paddingBottom: 28,
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div
            style={{
              width: 40,
              height: 4,
              borderRadius: 4,
              backgroundColor: '#dde0e4',
              margin: '10px auto',
            }}
          />
          <div style={{ ...between, gap: 12, borderBottom: `1px solid ${bg}`, padding: '12px 0' }}>
            <div style={{ ...row, gap: 12 }}>
              <div style={circle(40, '#f9eee5')}>
                <Icon name="Flag" color="#98592e" />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <T font="Semi">{projection.hasDeadline ? 'Deadline' : 'Estimated finish'}</T>
                <T color={muted} size={12}>
                  {finish}
                  {projection.daysLeft !== null && projection.leftMinor > 0
                    ? ` · ${projection.daysLeft} days left`
                    : ''}
                </T>
              </div>
            </div>
            <T
              size={11}
              font="Medium"
              color={statusColor}
              style={{
                backgroundColor:
                  projection.status === 'Reached' || projection.status === 'On track'
                    ? '#e4f3e9'
                    : projection.status === 'Behind'
                      ? '#fcf1dc'
                      : '#fce5ea',
                borderRadius: 16,
                padding: '5px 10px',
                flexShrink: 0,
              }}
            >
              {projection.status}
            </T>
          </div>

          {[
            ['Start date', label(g.start, { day: 'numeric', month: 'short', year: 'numeric' })],
            ['Monthly amount', money(g.monthly)],
            ['Needed per week', money(projection.neededPerWeekMinor)],
            ['Needed per month', money(projection.neededPerMonthMinor)],
            ['Linked account', g.account || 'None'],
          ].map(([name, value]) => (
            <Tap
              key={name}
              onPress={() => setPanel('Edit')}
              style={{ ...between, width: '100%', height: 42 }}
            >
              <T color={muted} size={13}>
                {name}
              </T>
              <T font="Semi" size={13}>
                {value}
              </T>
            </Tap>
          ))}

          <div
            style={{
              backgroundColor: '#f8f4ef',
              borderRadius: 24,
              padding: 16,
              marginTop: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div style={between}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <T font="Semi">Auto-save</T>
                <T color={muted} size={12}>
                  On the 2nd of each month
                </T>
              </div>
              <Tap
                label="Auto-save"
                role="switch"
                aria-checked={!!g.auto}
                onPress={() => change({ auto: !g.auto, next })}
                style={{
                  width: 52,
                  padding: 3,
                  backgroundColor: g.auto ? ink : '#bbb',
                  alignItems: g.auto ? 'flex-end' : 'flex-start',
                  borderRadius: 20,
                }}
              >
                <span style={circle(24)} />
              </Tap>
            </div>

            <div style={{ ...row, gap: 8, alignItems: 'flex-end' }}>
              {chart.map(({ date, value }, i) => {
                const isActive = activeBar === i;
                return (
                  <button
                    key={date}
                    type="button"
                    aria-pressed={isActive}
                    aria-label={`${label(date, { month: 'short' })} ${money(value)}`}
                    onMouseEnter={() => setHoveredBar(i)}
                    onMouseLeave={() => setHoveredBar((prev) => (prev === i ? null : prev))}
                    onClick={() => setPinnedBar(i)}
                    className="hp-tap"
                    style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <T
                      size={11}
                      numberOfLines={1}
                      color={isActive ? ink : muted}
                      font={isActive ? 'Semi' : 'Geist'}
                    >
                      {money(value)}
                    </T>
                    <div
                      style={{
                        height: Math.max(3, (66 * Math.abs(value)) / maximum),
                        width: '100%',
                        borderRadius: 9,
                        opacity: isActive ? 1 : 0.58,
                        backgroundColor: value < 0 ? red : isActive ? '#98592e' : '#e6d6c5',
                        transition: 'opacity 140ms ease, background-color 140ms ease',
                      }}
                    />
                    <T size={11} color={isActive ? ink : muted} font={isActive ? 'Semi' : 'Geist'}>
                      {label(date, { month: 'short' })}
                    </T>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {panel === 'Edit' ? (
        <GoalEdit goal={g} next={next} today={s.today} accounts={accountOptions} save={change} close={() => setPanel('')} />
      ) : panel ? (
        <Transfer
          title={panel}
          available={panel === 'Withdraw' ? s.saved : s.balance}
          close={() => setPanel('')}
          save={(amount) =>
            change({ moves: [...g.moves, { amount, currency: p.currency, date: s.today }] })
          }
        />
      ) : null}
    </div>
  );
}

function GoalEdit({ goal, today, next, accounts = [], save, close }) {
  const [name, setName] = useState(goal?.name || '');
  const [target, setTarget] = useState(goal ? String(goal.target / 100) : '');
  const [monthly, setMonthly] = useState(goal ? String(goal.monthly / 100) : '');
  const [deadline, setDeadline] = useState(goal?.deadline || '');
  const [account, setAccount] = useState(goal?.account || '');
  const validDeadline = !deadline.trim() || validDate(deadline.trim());

  return (
    <Sheet title={goal ? 'Edit goal' : 'New savings goal'} onClose={close}>
      <Field title="Goal name" value={name} onChangeText={setName} />
      <Field title="Target (₹)" inputMode="decimal" value={target} onChangeText={setTarget} />
      <Field
        title="Monthly amount (₹)"
        inputMode="decimal"
        value={monthly}
        onChangeText={setMonthly}
      />
      <Field
        title="Deadline (optional, YYYY-MM-DD)"
        placeholder="e.g. 2027-06-30"
        value={deadline}
        onChangeText={setDeadline}
      />
      {accounts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <T size={13} color={muted}>
            Linked account (optional)
          </T>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <Tap
              onPress={() => setAccount('')}
              style={{
                padding: '7px 12px',
                borderRadius: 16,
                backgroundColor: !account ? '#eff1fd' : bg,
              }}
            >
              <T size={12} font="Medium" color={!account ? blue : ink}>
                None
              </T>
            </Tap>
            {accounts.map((acc) => {
              const active = account === acc.name;
              return (
                <Tap
                  key={acc.id || acc.name}
                  onPress={() => setAccount(acc.name)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: 16,
                    backgroundColor: active ? '#eff1fd' : bg,
                  }}
                >
                  <T size={12} font="Medium" color={active ? blue : ink}>
                    {acc.name}
                  </T>
                </Tap>
              );
            })}
          </div>
        </div>
      )}
      <Button
        disabled={!name.trim() || !paise(target) || !paise(monthly) || !validDeadline}
        onPress={() => {
          const picked = accounts.find((a) => a.name === account);
          save({
            start: today,
            currency: 'INR',
            next,
            moves: [],
            ...goal,
            name: name.trim(),
            target: paise(target),
            monthly: paise(monthly),
            deadline: deadline.trim() || null,
            account: picked ? picked.name : null,
            accountId: picked ? picked.id : null,
          });
        }}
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
      <Field title="Amount (₹)" inputMode="decimal" value={value} onChangeText={setValue} />
      <Button
        disabled={!amount || amount > available}
        onPress={() => save(title === 'Withdraw' ? -amount : amount)}
      >
        {title}
      </Button>
    </Sheet>
  );
}
