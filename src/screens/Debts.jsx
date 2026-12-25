import { useState } from 'react';
import { useBook } from '../store';
import { label, paise, validDate } from '../money';
import { formatAmount } from '../domain/entryDraft';
import { computeInstallmentSummary, computePeopleBalances } from '../domain/obligations';
import {
  Page,
  T,
  Tap,
  Button,
  Sheet,
  Field,
  Segments,
  Icon,
  FloatingGlows,
  card,
  center,
  between,
  row,
  circle,
  ink,
  muted,
  blue,
  green,
  red,
  bg,
} from '../ui';

export default function Debts() {
  const {
    profile: p,
    today,
    addDebt,
    settleDebt,
    deleteDebt,
    deletePerson,
    addInstallmentPlan,
    markInstallmentPaid,
    deleteInstallmentPlan,
  } = useBook();
  const [tab, setTab] = useState('People');
  const [modal, setModal] = useState('');
  const [selectedPersonId, setSelectedPersonId] = useState(null);
  const [selectedPlanId, setSelectedPlanId] = useState(null);

  const mainCurrency = (p.currency || 'INR').toUpperCase();
  const people = p.people || [];
  const debts = p.debts || [];
  const plans = p.installmentPlans || [];
  const payments = p.installmentPayments || [];

  const summary = computePeopleBalances(people, debts);
  const selectedPerson = summary.people.find((person) => person.id === selectedPersonId) || null;
  const selectedPlan = plans.find((pl) => pl.id === selectedPlanId) || null;

  const totalRemainingEmi = plans.reduce(
    (sum, pl) => sum + computeInstallmentSummary(pl, payments).remainingMinor,
    0,
  );

  return (
    <Page
      title="Debts & plans"
      detail
      gap={10}
      action={
        <Tap
          label={tab === 'People' ? 'Add debt' : 'Add installment plan'}
          onPress={() => setModal(tab === 'People' ? 'newDebt' : 'newPlan')}
          style={circle(44)}
        >
          <Icon name="Add" />
        </Tap>
      }
    >
      <div
        style={{
          position: 'relative',
          background: 'linear-gradient(180deg, #1e46a9 0%, #4266ca 56%, #94b5ee 100%)',
          borderRadius: 28,
          padding: 20,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <FloatingGlows prefix="debts" radius={28} />
        <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <T size={12} color="#e5eeff">
            {tab === 'People' ? 'Net with people' : 'Remaining installments'}
          </T>
          <T
            font="Medium"
            size={36}
            color="white"
            style={{ letterSpacing: -0.8, fontVariantNumeric: 'tabular-nums' }}
          >
            {tab === 'People'
              ? `${summary.netMinor < 0 ? '−' : ''}${formatAmount(Math.abs(summary.netMinor), mainCurrency)}`
              : formatAmount(totalRemainingEmi, mainCurrency)}
          </T>
        </div>

        <div
          style={{
            ...card,
            position: 'relative',
            zIndex: 1,
            borderRadius: 22,
            padding: 14,
            ...between,
            gap: 8,
          }}
        >
          {tab === 'People' ? (
            [
              ['I owe', formatAmount(summary.totalIOweMinor, mainCurrency), summary.totalIOweMinor > 0 ? red : ink],
              ['Owes me', formatAmount(summary.totalOwesMeMinor, mainCurrency), summary.totalOwesMeMinor > 0 ? green : ink],
              ['People', String(summary.people.length), ink],
            ].map(([k, v, c], i) => (
              <div
                key={k}
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingLeft: i ? 10 : 0,
                  borderLeft: i ? '1px solid #eee' : 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <T size={11} color={muted}>
                  {k}
                </T>
                <T font="Semi" size={15} color={c} numberOfLines={1} style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {v}
                </T>
              </div>
            ))
          ) : (
            [
              ['Plans', String(plans.length), ink],
              ['Active', String(plans.filter((pl) => computeInstallmentSummary(pl, payments).remainingMinor > 0).length), ink],
              ['Remaining', formatAmount(totalRemainingEmi, mainCurrency), totalRemainingEmi > 0 ? '#965423' : green],
            ].map(([k, v, c], i) => (
              <div
                key={k}
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingLeft: i ? 10 : 0,
                  borderLeft: i ? '1px solid #eee' : 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <T size={11} color={muted}>
                  {k}
                </T>
                <T font="Semi" size={15} color={c} numberOfLines={1} style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {v}
                </T>
              </div>
            ))
          )}
        </div>
      </div>

      <Segments options={['People', 'Installments']} value={tab} onChange={setTab} />

      {tab === 'People' ? (
        summary.people.length === 0 ? (
          <div style={{ ...card, ...center, flexDirection: 'column', gap: 10, padding: 20 }}>
            <T color={muted} style={{ textAlign: 'center' }}>
              No people or debts yet. Split an expense with someone or add a debt manually.
            </T>
            <Button onPress={() => setModal('newDebt')}>Add debt</Button>
          </div>
        ) : (
          <div style={{ ...card, padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {summary.people.map((person, idx) => {
              const labelText =
                person.netMinor > 0
                  ? 'Owes you'
                  : person.netMinor < 0
                    ? 'You owe'
                    : person.openCount > 0
                      ? 'Even (open)'
                      : 'Settled';
              const valColor = person.netMinor > 0 ? green : person.netMinor < 0 ? red : muted;
              return (
                <Tap
                  key={person.id}
                  onPress={() => setSelectedPersonId(person.id)}
                  style={{
                    ...between,
                    width: '100%',
                    padding: '12px 10px',
                    borderRadius: 16,
                    borderTop: idx > 0 ? '1px solid #f0f0ee' : 'none',
                    gap: 10,
                  }}
                >
                  <div style={{ ...row, gap: 10, flex: 1, minWidth: 0 }}>
                    <div style={circle(38, '#eff1fd')}>
                      <T font="Semi" color={blue}>
                        {person.name[0]?.toUpperCase() || '?'}
                      </T>
                    </div>
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <T font="Medium" numberOfLines={1}>
                        {person.name}
                      </T>
                      <T size={11} color={muted}>
                        {person.openCount} open · {person.settledCount} settled
                      </T>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0 }}>
                    <T font="Semi" size={14} color={valColor} style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {formatAmount(Math.abs(person.netMinor), mainCurrency)}
                    </T>
                    <T size={10} color={valColor}>
                      {labelText}
                    </T>
                  </div>
                </Tap>
              );
            })}
          </div>
        )
      ) : plans.length === 0 ? (
        <div style={{ ...card, ...center, flexDirection: 'column', gap: 10, padding: 20 }}>
          <T color={muted} style={{ textAlign: 'center' }}>
            No installment plans yet. Track EMI or BNPL purchases and upcoming payments.
          </T>
          <Button onPress={() => setModal('newPlan')}>Add installment plan</Button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {plans.map((plan) => {
            const info = computeInstallmentSummary(plan, payments);
            return (
              <Tap
                key={plan.id}
                onPress={() => setSelectedPlanId(plan.id)}
                style={{
                  ...card,
                  width: '100%',
                  gap: 10,
                  alignItems: 'stretch',
                }}
              >
                <div style={between}>
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <T font="Semi" size={15} numberOfLines={1}>
                      {plan.name}
                    </T>
                    <T size={11} color={muted}>
                      {info.paidCount}/{info.totalCount} paid · {info.status}
                    </T>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    <T font="Semi" size={14} color={info.remainingMinor > 0 ? ink : green} style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {formatAmount(info.remainingMinor, plan.currency || mainCurrency)}
                    </T>
                    <T size={10} color={muted}>
                      remaining
                    </T>
                  </div>
                </div>
                <div style={{ height: 6, borderRadius: 4, backgroundColor: bg, overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.round(info.progress * 100)}%`,
                      height: '100%',
                      borderRadius: 4,
                      backgroundColor: info.remainingMinor === 0 ? green : blue,
                    }}
                  />
                </div>
                {info.nextPayment && (
                  <div style={between}>
                    <T size={12} color={muted}>
                      Next: {label(info.nextPayment.date)} · {formatAmount(info.nextPayment.amount, info.nextPayment.currency)}
                    </T>
                    <T size={12} font="Medium" color={blue}>
                      View schedule
                    </T>
                  </div>
                )}
              </Tap>
            );
          })}
        </div>
      )}

      {modal === 'newDebt' && (
        <AddDebtSheet
          people={people}
          today={today}
          mainCurrency={mainCurrency}
          onSave={(payload) => {
            addDebt(payload);
            setModal('');
          }}
          onClose={() => setModal('')}
        />
      )}

      {modal === 'newPlan' && (
        <AddPlanSheet
          today={today}
          mainCurrency={mainCurrency}
          onSave={(payload) => {
            addInstallmentPlan(payload);
            setModal('');
          }}
          onClose={() => setModal('')}
        />
      )}

      {selectedPerson && (
        <PersonDetailSheet
          person={selectedPerson}
          mainCurrency={mainCurrency}
          today={today}
          onSettle={settleDebt}
          onDeleteDebt={deleteDebt}
          onAddDebt={(payload) => addDebt({ ...payload, personId: selectedPerson.id, personName: selectedPerson.name })}
          onDeletePerson={() => {
            deletePerson(selectedPerson.id);
            setSelectedPersonId(null);
          }}
          onClose={() => setSelectedPersonId(null)}
        />
      )}

      {selectedPlan && (
        <PlanDetailSheet
          plan={selectedPlan}
          payments={payments}
          mainCurrency={mainCurrency}
          onMarkPaid={(paymentId) => markInstallmentPaid(paymentId)}
          onDelete={() => {
            deleteInstallmentPlan(selectedPlan.id);
            setSelectedPlanId(null);
          }}
          onClose={() => setSelectedPlanId(null)}
        />
      )}
    </Page>
  );
}

function AddDebtSheet({ people, today, mainCurrency, onSave, onClose }) {
  const [direction, setDirection] = useState('Owes me');
  const [personName, setPersonName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(today);
  const [note, setNote] = useState('');

  const amountMinor = paise(amount);
  const canSave = !!personName.trim() && amountMinor > 0 && (!dueDate || validDate(dueDate));

  return (
    <Sheet title="Add debt" onClose={onClose}>
      <Segments options={['Owes me', 'I owe']} value={direction} onChange={setDirection} />
      <Field title="Person name" placeholder="e.g. Ana" value={personName} onChangeText={setPersonName} />
      {people.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {people.map((person) => (
            <Tap
              key={person.id}
              onPress={() => setPersonName(person.name)}
              style={{
                padding: '6px 11px',
                borderRadius: 16,
                backgroundColor: personName === person.name ? '#eff1fd' : bg,
              }}
            >
              <T size={12} font="Medium" color={personName === person.name ? blue : ink}>
                {person.name}
              </T>
            </Tap>
          ))}
        </div>
      )}
      <Field
        title={`Amount (${mainCurrency})`}
        inputMode="decimal"
        placeholder="500"
        value={amount}
        onChangeText={setAmount}
      />
      <Field title="Date (YYYY-MM-DD)" value={dueDate} onChangeText={setDueDate} />
      <Field title="Note (optional)" placeholder="Dinner split" value={note} onChangeText={setNote} />
      <Button
        disabled={!canSave}
        onPress={() =>
          onSave({
            personName: personName.trim(),
            amount: amountMinor,
            currency: mainCurrency,
            direction: direction === 'I owe' ? 'owe' : 'owed',
            dueDate: dueDate || today,
            note,
          })
        }
      >
        Save debt
      </Button>
    </Sheet>
  );
}

function AddPlanSheet({ today, mainCurrency, onSave, onClose }) {
  const [name, setName] = useState('');
  const [total, setTotal] = useState('');
  const [count, setCount] = useState('6');
  const [startDate, setStartDate] = useState(today);

  const totalMinor = paise(total);
  const paymentCount = Math.max(1, Number.parseInt(count, 10) || 0);
  const canSave = !!name.trim() && totalMinor > 0 && paymentCount >= 1 && validDate(startDate);

  return (
    <Sheet title="New installment plan" onClose={onClose}>
      <Field title="Plan name" placeholder="e.g. Laptop EMI" value={name} onChangeText={setName} />
      <Field
        title={`Total amount (${mainCurrency})`}
        inputMode="decimal"
        placeholder="60000"
        value={total}
        onChangeText={setTotal}
      />
      <Field
        title="Number of monthly payments"
        inputMode="numeric"
        value={count}
        onChangeText={setCount}
      />
      <Field title="First payment date (YYYY-MM-DD)" value={startDate} onChangeText={setStartDate} />
      {canSave && (
        <T size={12} color={muted}>
          Approx. {formatAmount(Math.floor(totalMinor / paymentCount), mainCurrency)} per month for {paymentCount} months.
        </T>
      )}
      <Button
        disabled={!canSave}
        onPress={() =>
          onSave({
            name: name.trim(),
            totalMinor,
            paymentCount,
            startDate,
            currency: mainCurrency,
          })
        }
      >
        Create plan
      </Button>
    </Sheet>
  );
}

function PersonDetailSheet({
  person,
  mainCurrency,
  today,
  onSettle,
  onDeleteDebt,
  onAddDebt,
  onDeletePerson,
  onClose,
}) {
  const [adding, setAdding] = useState(false);
  const [direction, setDirection] = useState('Owes me');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);

  const amountMinor = paise(amount);

  return (
    <Sheet title={person.name} onClose={onClose}>
      <div style={{ ...between, padding: '8px 0' }}>
        <T size={13} color={muted}>
          I owe: {formatAmount(person.iOweMinor, mainCurrency)}
        </T>
        <T size={13} color={muted}>
          Owes me: {formatAmount(person.owesMeMinor, mainCurrency)}
        </T>
      </div>

      {person.openDebts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <T size={12} font="Semi" color={muted}>
            Open
          </T>
          {person.openDebts.map((debt) => (
            <div
              key={debt.id}
              style={{
                ...between,
                padding: '10px 12px',
                borderRadius: 14,
                backgroundColor: '#f4f5f7',
                gap: 8,
              }}
            >
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <T font="Medium" size={13} numberOfLines={1}>
                  {debt.note || (debt.direction === 'owe' ? 'You owe' : 'Owes you')}
                </T>
                <T size={11} color={debt.direction === 'owe' ? red : green}>
                  {debt.direction === 'owe' ? 'I owe' : 'Owes me'} · {formatAmount(debt.amount, debt.currency || mainCurrency)}
                  {debt.dueDate ? ` · ${label(debt.dueDate)}` : ''}
                </T>
              </div>
              <Tap
                onPress={() => onSettle(debt.id)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 14,
                  backgroundColor: '#e4f3e9',
                }}
              >
                <T size={11} font="Medium" color={green}>
                  Settle
                </T>
              </Tap>
              <Tap
                label="Delete debt"
                onPress={() => onDeleteDebt(debt.id)}
                style={circle(28, 'white')}
              >
                <Icon name="Delete" size={13} color={muted} />
              </Tap>
            </div>
          ))}
        </div>
      )}

      {person.settledDebts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <T size={12} font="Semi" color={muted}>
            Settled
          </T>
          {person.settledDebts.map((debt) => (
            <div
              key={debt.id}
              style={{
                ...between,
                padding: '8px 12px',
                borderRadius: 14,
                backgroundColor: '#f8f8f6',
                opacity: 0.72,
              }}
            >
              <T size={12} color={muted} numberOfLines={1}>
                {debt.note || 'Debt'} · {formatAmount(debt.amount, debt.currency || mainCurrency)}
              </T>
              <T size={11} color={green}>
                Settled
              </T>
            </div>
          ))}
        </div>
      )}

      {adding ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 4 }}>
          <Segments options={['Owes me', 'I owe']} value={direction} onChange={setDirection} />
          <Field title={`Amount (${mainCurrency})`} inputMode="decimal" value={amount} onChangeText={setAmount} />
          <Field title="Note" value={note} onChangeText={setNote} />
          <Button
            disabled={!amountMinor}
            onPress={() => {
              onAddDebt({
                amount: amountMinor,
                currency: mainCurrency,
                direction: direction === 'I owe' ? 'owe' : 'owed',
                dueDate: today,
                note,
              });
              setAmount('');
              setNote('');
              setAdding(false);
            }}
          >
            Save
          </Button>
        </div>
      ) : (
        <Button light onPress={() => setAdding(true)}>
          Add another entry for {person.name}
        </Button>
      )}

      <Button light onPress={() => (confirmRemove ? onDeletePerson() : setConfirmRemove(true))}>
        {confirmRemove ? 'Confirm removal' : `Remove ${person.name}`}
      </Button>
    </Sheet>
  );
}

function PlanDetailSheet({ plan, payments, mainCurrency, onMarkPaid, onDelete, onClose }) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const info = computeInstallmentSummary(plan, payments);

  return (
    <Sheet title={plan.name} onClose={onClose}>
      <T size={13} color={muted}>
        Remaining: {formatAmount(info.remainingMinor, plan.currency || mainCurrency)} of{' '}
        {formatAmount(info.totalMinor, plan.currency || mainCurrency)} ({info.paidCount}/{info.totalCount} paid)
      </T>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
        {info.payments.map((pay, idx) => (
          <div
            key={pay.id}
            style={{
              ...between,
              padding: '10px 12px',
              borderRadius: 14,
              backgroundColor: pay.paidAt ? '#f8f8f6' : '#f4f5f7',
              opacity: pay.paidAt ? 0.72 : 1,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              <T font="Medium" size={13}>
                Payment {idx + 1} · {label(pay.date)}
              </T>
              <T size={11} color={muted}>
                {formatAmount(pay.amount, pay.currency || mainCurrency)}
              </T>
            </div>
            {pay.paidAt ? (
              <T size={11} font="Medium" color={green}>
                Paid
              </T>
            ) : (
              <Tap
                onPress={() => onMarkPaid(pay.id)}
                style={{
                  padding: '6px 10px',
                  borderRadius: 14,
                  backgroundColor: '#eff1fd',
                }}
              >
                <T size={11} font="Medium" color={blue}>
                  Mark paid
                </T>
              </Tap>
            )}
          </div>
        ))}
      </div>

      <Button light onPress={() => (confirmRemove ? onDelete() : setConfirmRemove(true))}>
        {confirmRemove ? 'Confirm removal' : 'Remove plan'}
      </Button>
    </Sheet>
  );
}
