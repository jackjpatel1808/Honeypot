import { useState } from 'react';
import { useBook } from '../store';
import { useRouter } from '../router';
import {
  CurrencyPickerSheet,
  Page,
  T,
  Tap,
  Button,
  Sheet,
  Field,
  Segments,
  Icon,
  Badge,
  FloatingGlows,
  card,
  row,
  between,
  center,
  circle,
  ink,
  muted,
  blue,
  green,
  red,
} from '../ui';
import { label, paise, validDate } from '../money';
import {
  commonCurrencies,
  currencySymbol,
  formatAmount,
  iconOptions,
} from '../domain/entryDraft';
import {
  ACCOUNT_TYPES,
  CATEGORY_COLORS,
  accountTypeMeta,
  computeBalancesSummary,
  groupCategoriesByParent,
} from '../domain/ledger';

function parseMinor(raw, currency) {
  const clean = String(raw ?? '').trim();
  if (!clean) return 0;
  const negative = clean.startsWith('-');
  const unsigned = negative ? clean.slice(1).trim() : clean;
  if (!unsigned) return null;
  if (currency === 'JPY') {
    if (!/^\d{1,10}$/.test(unsigned)) return null;
    const val = Number(unsigned);
    return negative ? -val : val;
  }
  const p = paise(unsigned);
  if (p === null) return null;
  return negative ? -p : p;
}

function minorToInput(minor, currency) {
  if (!minor) return '';
  return currency === 'JPY' ? String(minor) : String(minor / 100);
}

export default function Balances() {
  const {
    profile: p,
    today,
    addAccount,
    updateAccount,
    archiveAccount,
    reorderAccounts,
    deleteAccount,
    setAccountBalance,
    addTransfer,
    deleteTransfer,
    addCategory,
    updateCategory,
    reorderCategories,
    deleteCategory,
    mergeCategories,
  } = useBook();
  const { back } = useRouter();

  const [tab, setTab] = useState('Accounts');
  const [catType, setCatType] = useState('Expense');
  const [showArchived, setShowArchived] = useState(false);
  const [sheet, setSheet] = useState(null); // { kind, data }

  const mainCurrency = (p.currency || 'INR').toUpperCase();
  const balanceSummary = computeBalancesSummary(
    p.accounts || [],
    p.entries || [],
    p.transfers || [],
    mainCurrency,
  );
  const catTypeKey = catType === 'Income' ? 'income' : 'expense';
  const groupedCats = groupCategoriesByParent(p.categories || [], catTypeKey);
  const allTypedCats = (p.categories || []).filter((c) => c.type === catTypeKey);
  const transfers = p.transfers || [];

  const title = (
    <div style={{ ...row, gap: 10 }}>
      <Tap label="Back" onPress={back} style={circle(44)}>
        <Icon name="Back" />
      </Tap>
      <T font="Title" size={22}>
        Balances
      </T>
    </div>
  );

  const action = (
    <Tap
      label={tab === 'Accounts' ? 'Add account' : 'Add category'}
      onPress={() =>
        setSheet(
          tab === 'Accounts'
            ? { kind: 'account', data: null }
            : { kind: 'category', data: { type: catTypeKey } },
        )
      }
      style={circle(44)}
    >
      <Icon name="Add" />
    </Tap>
  );

  return (
    <Page title={title} action={action} bottom={36}>
      <div
        style={{
          position: 'relative',
          background: 'linear-gradient(180deg, #1e46a9 0%, #4266ca 62%, #94b5ee 100%)',
          borderRadius: 28,
          padding: 8,
          paddingTop: 18,
          overflow: 'hidden',
        }}
      >
        <FloatingGlows prefix="bal" radius={28} />
        <div
          style={{
            ...center,
            position: 'relative',
            zIndex: 1,
            marginBottom: 14,
            gap: 2,
          }}
        >
          <T color="#e5eeff" size={13}>
            Net balance{balanceSummary.hasEstimated ? ' · est.' : ''}
          </T>
          <T
            font="Medium"
            color="white"
            size={42}
            numberOfLines={1}
            style={{ lineHeight: '50px', letterSpacing: -1, fontVariantNumeric: 'tabular-nums' }}
          >
            {formatAmount(balanceSummary.netMinor, mainCurrency)}
          </T>
        </div>

        <div style={{ ...card, position: 'relative', zIndex: 1, padding: 14, borderRadius: 22 }}>
          <div style={{ ...between, alignItems: 'stretch' }}>
            <div style={{ flex: 1, minWidth: 0, paddingRight: 10 }}>
              <T size={12} color="#30538f">
                In accounts
              </T>
              <T
                font="Semi"
                size={18}
                color={green}
                numberOfLines={1}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatAmount(balanceSummary.inAccountsMinor, mainCurrency)}
              </T>
            </div>
            <div
              style={{
                flex: 1,
                minWidth: 0,
                paddingLeft: 12,
                borderLeft: '1px solid #eee',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
              }}
            >
              <T size={12} color="#30538f">
                Owe
              </T>
              <T
                font="Semi"
                size={18}
                color={balanceSummary.oweMinor > 0 ? red : ink}
                numberOfLines={1}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatAmount(balanceSummary.oweMinor, mainCurrency)}
              </T>
            </div>
          </div>
        </div>
      </div>

      <Segments options={['Accounts', 'Categories']} value={tab} onChange={setTab} />

      {tab === 'Accounts' ? (
        <>
          <div style={{ ...row, gap: 8 }}>
            <Button
              style={{ flex: 1, height: 44 }}
              onPress={() => setSheet({ kind: 'account', data: null })}
            >
              + Account
            </Button>
            <Button
              light
              style={{ flex: 1, height: 44 }}
              disabled={balanceSummary.accounts.length < 2}
              onPress={() => setSheet({ kind: 'transfer', data: null })}
            >
              Transfer
            </Button>
          </div>

          <div style={{ ...card, padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {balanceSummary.accounts.length === 0 ? (
              <div style={{ padding: 14 }}>
                <T size={13} color={muted}>
                  No active accounts yet. Tap + Account to add one.
                </T>
              </div>
            ) : (
              balanceSummary.accounts.map((acc, idx) => {
                const meta = accountTypeMeta(acc.type);
                const diffCurrency = acc.currency !== mainCurrency;
                return (
                  <div
                    key={acc.accountId}
                    style={{
                      ...between,
                      gap: 8,
                      padding: '10px 8px',
                      borderTop: idx > 0 ? '1px solid #f0f1f3' : 'none',
                    }}
                  >
                    <Tap
                      onPress={() => setSheet({ kind: 'accountDetail', data: acc })}
                      style={{ ...row, gap: 10, flex: 1, minWidth: 0 }}
                    >
                      <div style={circle(40, '#f4f5f7')}>
                        <Icon name={meta.icon} size={18} color={ink} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                        <T font="Medium" size={14} numberOfLines={1}>
                          {acc.name}
                        </T>
                        <T size={11} color={muted} numberOfLines={1}>
                          {meta.label} · {acc.currency}
                          {acc.balance < 0 ? ' · Owe' : ''}
                        </T>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-end',
                          flexShrink: 0,
                        }}
                      >
                        <T
                          font="Semi"
                          size={14}
                          color={acc.balance < 0 ? red : ink}
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {formatAmount(acc.balance, acc.currency)}
                        </T>
                        {diffCurrency && (
                          <T size={10} color={muted} style={{ fontVariantNumeric: 'tabular-nums' }}>
                            ≈ {formatAmount(acc.balanceMainMinor, mainCurrency)}
                            {acc.estimatedFx ? ' est.' : ''}
                          </T>
                        )}
                      </div>
                    </Tap>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <Tap
                        label={`Move ${acc.name} up`}
                        disabled={idx === 0}
                        onPress={() => reorderAccounts(idx, idx - 1)}
                        style={{
                          ...center,
                          width: 26,
                          height: 20,
                          borderRadius: 6,
                          backgroundColor: '#f4f5f7',
                          opacity: idx === 0 ? 0.3 : 1,
                        }}
                      >
                        <T size={10} color={ink}>
                          ▲
                        </T>
                      </Tap>
                      <Tap
                        label={`Move ${acc.name} down`}
                        disabled={idx === balanceSummary.accounts.length - 1}
                        onPress={() => reorderAccounts(idx, idx + 1)}
                        style={{
                          ...center,
                          width: 26,
                          height: 20,
                          borderRadius: 6,
                          backgroundColor: '#f4f5f7',
                          opacity: idx === balanceSummary.accounts.length - 1 ? 0.3 : 1,
                        }}
                      >
                        <T size={10} color={ink}>
                          ▼
                        </T>
                      </Tap>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {transfers.length > 0 && (
            <div style={{ ...card, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <T font="Semi" size={14}>
                Recent transfers
              </T>
              {transfers.map((t, i) => {
                const cross = t.fromCurrency !== t.toCurrency;
                return (
                  <div
                    key={t.id}
                    style={{
                      ...between,
                      gap: 8,
                      paddingTop: i > 0 ? 10 : 0,
                      borderTop: i > 0 ? '1px solid #f0f1f3' : 'none',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                      <T size={13} font="Medium" numberOfLines={1}>
                        {t.fromAccount || 'Removed'} → {t.toAccount || 'Removed'}
                      </T>
                      <T size={11} color={muted} numberOfLines={1}>
                        {label(t.date)}
                        {t.feeMinor > 0 ? ` · Fee ${formatAmount(t.feeMinor, t.fromCurrency)}` : ''}
                      </T>
                    </div>
                    <div style={{ ...row, gap: 8, flexShrink: 0 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                        <T size={13} font="Semi" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {formatAmount(t.fromMinor, t.fromCurrency)}
                        </T>
                        {cross && (
                          <T size={10} color={blue} style={{ fontVariantNumeric: 'tabular-nums' }}>
                            → {formatAmount(t.toMinor, t.toCurrency)}
                          </T>
                        )}
                      </div>
                      <Tap
                        label="Delete transfer"
                        onPress={() => deleteTransfer(t.id)}
                        style={circle(28, '#f4f5f7')}
                      >
                        <Icon name="Delete" size={13} color={red} />
                      </Tap>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {balanceSummary.archivedAccounts.length > 0 && (
            <div style={{ ...card, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Tap
                onPress={() => setShowArchived((v) => !v)}
                style={{ ...between, width: '100%' }}
              >
                <T size={13} font="Medium" color={muted}>
                  Archived accounts ({balanceSummary.archivedAccounts.length})
                </T>
                <Icon name="Down" size={14} color={muted} />
              </Tap>
              {showArchived &&
                balanceSummary.archivedAccounts.map((acc) => (
                  <div
                    key={acc.accountId}
                    style={{
                      ...between,
                      paddingTop: 8,
                      borderTop: '1px solid #f0f1f3',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <T size={13} font="Medium" color={muted}>
                        {acc.name}
                      </T>
                      <T size={11} color={muted}>
                        {formatAmount(acc.balance, acc.currency)}
                      </T>
                    </div>
                    <Button
                      light
                      style={{ height: 34, paddingLeft: 12, paddingRight: 12, width: 'auto' }}
                      onPress={() => archiveAccount(acc.accountId, false)}
                    >
                      Restore
                    </Button>
                  </div>
                ))}
            </div>
          )}
        </>
      ) : (
        <>
          <Segments options={['Expense', 'Income']} value={catType} onChange={setCatType} />

          <div style={{ ...row, gap: 8 }}>
            <Button
              style={{ flex: 1, height: 44 }}
              onPress={() => setSheet({ kind: 'category', data: { type: catTypeKey } })}
            >
              + Category
            </Button>
            <Button
              light
              style={{ flex: 1, height: 44 }}
              disabled={allTypedCats.length < 2}
              onPress={() => setSheet({ kind: 'merge', data: { type: catTypeKey } })}
            >
              Merge
            </Button>
          </div>

          <div style={{ ...card, padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {groupedCats.length === 0 ? (
              <div style={{ padding: 14 }}>
                <T size={13} color={muted}>
                  No {catTypeKey} categories yet.
                </T>
              </div>
            ) : (
              groupedCats.map((cat, idx) => (
                <div
                  key={cat.id}
                  style={{
                    borderTop: idx > 0 ? '1px solid #f0f1f3' : 'none',
                    paddingTop: 4,
                    paddingBottom: 4,
                  }}
                >
                  <CategoryRow
                    cat={cat}
                    index={idx}
                    total={groupedCats.length}
                    onEdit={() => setSheet({ kind: 'category', data: cat })}
                    onMoveUp={() => reorderCategories(catTypeKey, idx, idx - 1, null)}
                    onMoveDown={() => reorderCategories(catTypeKey, idx, idx + 1, null)}
                  />
                  {cat.subcategories.map((sub, sIdx) => (
                    <div key={sub.id} style={{ paddingLeft: 28 }}>
                      <CategoryRow
                        cat={sub}
                        index={sIdx}
                        total={cat.subcategories.length}
                        compact
                        onEdit={() => setSheet({ kind: 'category', data: sub })}
                        onMoveUp={() => reorderCategories(catTypeKey, sIdx, sIdx - 1, cat.id)}
                        onMoveDown={() => reorderCategories(catTypeKey, sIdx, sIdx + 1, cat.id)}
                      />
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        </>
      )}

      {sheet?.kind === 'account' && (
        <Sheet
          title={sheet.data ? 'Edit account' : 'New account'}
          onClose={() => setSheet(null)}
        >
          <AccountFormSheet
            initial={sheet.data}
            defaultCurrency={mainCurrency}
            onSave={(values) => {
              if (sheet.data) {
                updateAccount(sheet.data.accountId || sheet.data.id, values);
              } else {
                addAccount(values.name, values.type, values.currency, values.opening);
              }
              setSheet(null);
            }}
          />
        </Sheet>
      )}

      {sheet?.kind === 'accountDetail' && (
        <Sheet title={sheet.data.name} onClose={() => setSheet(null)}>
          <AccountDetailSheet
            acc={sheet.data}
            onSetBalance={() => setSheet({ kind: 'setBalance', data: sheet.data })}
            onEdit={() => setSheet({ kind: 'account', data: sheet.data })}
            onArchive={() => {
              archiveAccount(sheet.data.accountId, !sheet.data.archived);
              setSheet(null);
            }}
            onDelete={() => {
              deleteAccount(sheet.data.accountId);
              setSheet(null);
            }}
          />
        </Sheet>
      )}

      {sheet?.kind === 'setBalance' && (
        <Sheet title="Set balance" onClose={() => setSheet(null)}>
          <SetBalanceSheet
            acc={sheet.data}
            onSave={(targetMinor) => {
              setAccountBalance(sheet.data.accountId, targetMinor, sheet.data.balance);
              setSheet(null);
            }}
          />
        </Sheet>
      )}

      {sheet?.kind === 'transfer' && (
        <Sheet title="Transfer money" onClose={() => setSheet(null)}>
          <TransferSheet
            accounts={balanceSummary.accounts}
            today={today}
            onSave={(values) => {
              addTransfer(values);
              setSheet(null);
            }}
          />
        </Sheet>
      )}

      {sheet?.kind === 'category' && (
        <Sheet
          title={sheet.data?.id ? 'Edit category' : 'New category'}
          onClose={() => setSheet(null)}
        >
          <CategoryFormSheet
            initial={sheet.data?.id ? sheet.data : null}
            defaultType={sheet.data?.type || catTypeKey}
            allCategories={p.categories || []}
            onSave={(values) => {
              if (sheet.data?.id) {
                updateCategory(sheet.data.id, values);
              } else {
                addCategory(values.name, values.type, {
                  icon: values.icon,
                  color: values.color,
                  parentId: values.parentId,
                });
              }
              setSheet(null);
            }}
            onDelete={
              sheet.data?.id
                ? () => {
                    deleteCategory(sheet.data.id);
                    setSheet(null);
                  }
                : null
            }
          />
        </Sheet>
      )}

      {sheet?.kind === 'merge' && (
        <Sheet title="Merge categories" onClose={() => setSheet(null)}>
          <MergeCategoriesSheet
            categories={allTypedCats}
            entries={p.entries || []}
            onMerge={(sourceId, targetId) => {
              mergeCategories(sourceId, targetId);
              setSheet(null);
            }}
          />
        </Sheet>
      )}
    </Page>
  );
}

function CategoryRow({ cat, index, total, compact = false, onEdit, onMoveUp, onMoveDown }) {
  return (
    <div style={{ ...between, gap: 8, padding: compact ? '6px 8px' : '8px 8px' }}>
      <Tap onPress={onEdit} style={{ ...row, gap: 10, flex: 1, minWidth: 0 }}>
        {cat.icon ? (
          <div style={circle(compact ? 30 : 36, cat.color ? `${cat.color}22` : '#f4f5f7')}>
            <Icon name={cat.icon} size={compact ? 14 : 16} color={cat.color || ink} />
          </div>
        ) : (
          <Badge name={cat.name} size={compact ? 30 : 36} />
        )}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ ...row, gap: 6 }}>
            <T font="Medium" size={compact ? 13 : 14} numberOfLines={1}>
              {cat.name}
            </T>
            {!!cat.color && (
              <div
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: cat.color,
                  flexShrink: 0,
                }}
              />
            )}
          </div>
          {!compact && cat.subcategories?.length > 0 && (
            <T size={11} color={muted}>
              {cat.subcategories.length} subcategor{cat.subcategories.length === 1 ? 'y' : 'ies'}
            </T>
          )}
        </div>
      </Tap>
      <div style={{ ...row, gap: 4 }}>
        <Tap
          label={`Move ${cat.name} up`}
          disabled={index === 0}
          onPress={onMoveUp}
          style={{
            ...center,
            width: 24,
            height: 24,
            borderRadius: 6,
            backgroundColor: '#f4f5f7',
            opacity: index === 0 ? 0.3 : 1,
          }}
        >
          <T size={10} color={ink}>
            ▲
          </T>
        </Tap>
        <Tap
          label={`Move ${cat.name} down`}
          disabled={index === total - 1}
          onPress={onMoveDown}
          style={{
            ...center,
            width: 24,
            height: 24,
            borderRadius: 6,
            backgroundColor: '#f4f5f7',
            opacity: index === total - 1 ? 0.3 : 1,
          }}
        >
          <T size={10} color={ink}>
            ▼
          </T>
        </Tap>
      </div>
    </div>
  );
}

function AccountFormSheet({ initial, defaultCurrency, onSave }) {
  const [name, setName] = useState(initial?.name || '');
  const [type, setType] = useState(initial?.type || 'bank');
  const [currency, setCurrency] = useState(initial?.currency || defaultCurrency || 'INR');
  const [showAllCurrencies, setShowAllCurrencies] = useState(false);
  const [openingInput, setOpeningInput] = useState(
    initial ? minorToInput(initial.opening, initial.currency) : '',
  );
  const openingMinor = parseMinor(openingInput, currency);
  const valid = !!name.trim() && openingMinor !== null;

  return (
    <>
      <Field
        autoFocus
        title="Account name"
        placeholder="e.g. HDFC Bank"
        value={name}
        onChangeText={setName}
      />
      <T size={12} color={muted}>
        Type
      </T>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {ACCOUNT_TYPES.map((t) => {
          const active = type === t.value;
          return (
            <Tap
              key={t.value}
              onPress={() => setType(t.value)}
              style={{
                ...row,
                gap: 6,
                height: 36,
                paddingLeft: 10,
                paddingRight: 12,
                borderRadius: 18,
                backgroundColor: active ? ink : '#f4f5f7',
              }}
            >
              <Icon name={t.icon} size={14} color={active ? 'white' : muted} />
              <T size={12} font="Medium" color={active ? 'white' : ink}>
                {t.label}
              </T>
            </Tap>
          );
        })}
      </div>
      <div style={between}>
        <T size={12} color={muted}>
          Currency
        </T>
        <Tap onPress={() => setShowAllCurrencies((v) => !v)}>
          <T size={11} font="Medium" color={blue}>
            {showAllCurrencies ? 'Hide list' : `All ISO (${currency})`}
          </T>
        </Tap>
      </div>
      {showAllCurrencies ? (
        <CurrencyPickerSheet
          value={currency}
          onSelect={(code) => {
            setCurrency(code);
            setShowAllCurrencies(false);
          }}
        />
      ) : (
        <div className="hp-scroll-x" style={{ ...row, gap: 6 }}>
          {[
            ...commonCurrencies,
            ...(!commonCurrencies.some((c) => c.code === currency)
              ? [{ code: currency, symbol: currencySymbol(currency) }]
              : []),
          ].map((c) => {
            const active = currency === c.code;
            return (
              <Tap
                key={c.code}
                onPress={() => setCurrency(c.code)}
                style={{
                  height: 34,
                  paddingLeft: 11,
                  paddingRight: 11,
                  borderRadius: 17,
                  backgroundColor: active ? '#eff1fd' : '#f4f5f7',
                  border: `1.5px solid ${active ? blue : 'transparent'}`,
                  ...row,
                  flexShrink: 0,
                }}
              >
                <T size={12} font="Medium" color={active ? blue : ink}>
                  {c.symbol} {c.code}
                </T>
              </Tap>
            );
          })}
        </div>
      )}
      <Field
        title={`Opening balance (${currencySymbol(currency)})`}
        placeholder="0 (use - for credit owed)"
        inputMode="decimal"
        value={openingInput}
        onChangeText={setOpeningInput}
      />
      <Button
        disabled={!valid}
        onPress={() => onSave({ name: name.trim(), type, currency, opening: openingMinor })}
      >
        {initial ? 'Save account' : 'Add account'}
      </Button>
    </>
  );
}

function AccountDetailSheet({ acc, onSetBalance, onEdit, onArchive, onDelete }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const rows = [
    ['Opening', acc.opening],
    ['Income', acc.income],
    ['Expenses', -acc.expenses],
    ['Transfers in', acc.transfersIn],
    ['Transfers out', -acc.transfersOut],
    ['Adjustments', acc.adjustments],
  ];
  return (
    <>
      <div
        style={{
          backgroundColor: '#f4f5f7',
          borderRadius: 18,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        <div style={between}>
          <T size={13} color={muted}>
            Current balance
          </T>
          <T font="Semi" size={18} color={acc.balance < 0 ? red : ink}>
            {formatAmount(acc.balance, acc.currency)}
          </T>
        </div>
        {rows.map(([k, v]) => (
          <div key={k} style={between}>
            <T size={12} color={muted}>
              {k}
            </T>
            <T size={12} font="Medium" color={v < 0 ? red : v > 0 ? green : muted}>
              {v > 0 ? '+' : ''}
              {formatAmount(v, acc.currency)}
            </T>
          </div>
        ))}
      </div>
      <Button onPress={onSetBalance}>Set balance</Button>
      <div style={{ ...row, gap: 8 }}>
        <Button light style={{ flex: 1 }} onPress={onEdit}>
          Edit
        </Button>
        <Button light style={{ flex: 1 }} onPress={onArchive}>
          {acc.archived ? 'Restore' : 'Archive'}
        </Button>
      </div>
      {confirmDelete ? (
        <Button style={{ backgroundColor: red }} onPress={onDelete}>
          Confirm delete (keeps entries)
        </Button>
      ) : (
        <Button light onPress={() => setConfirmDelete(true)}>
          Delete account
        </Button>
      )}
    </>
  );
}

function SetBalanceSheet({ acc, onSave }) {
  const [raw, setRaw] = useState(minorToInput(acc.balance, acc.currency));
  const targetMinor = parseMinor(raw, acc.currency);
  const delta = targetMinor !== null ? targetMinor - acc.balance : null;
  return (
    <>
      <T size={13} color={muted}>
        Current balance: {formatAmount(acc.balance, acc.currency)}. Setting a new balance creates an
        adjustment entry so your history stays intact.
      </T>
      <Field
        autoFocus
        title={`Actual balance (${currencySymbol(acc.currency)})`}
        inputMode="decimal"
        placeholder="0"
        value={raw}
        onChangeText={setRaw}
      />
      {delta !== null && delta !== 0 && (
        <div style={{ backgroundColor: '#f4f5f7', borderRadius: 14, padding: 12 }}>
          <T size={12} color={delta > 0 ? green : red}>
            Adjustment row: {delta > 0 ? '+' : ''}
            {formatAmount(delta, acc.currency)}
          </T>
        </div>
      )}
      <Button disabled={targetMinor === null || delta === 0} onPress={() => onSave(targetMinor)}>
        Create adjustment
      </Button>
    </>
  );
}

function TransferSheet({ accounts, today, onSave }) {
  const [fromId, setFromId] = useState(accounts[0]?.accountId || '');
  const [toId, setToId] = useState(accounts[1]?.accountId || '');
  const [fromInput, setFromInput] = useState('');
  const [toInput, setToInput] = useState('');
  const [feeInput, setFeeInput] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState('');

  const fromAcc = accounts.find((a) => a.accountId === fromId);
  const toAcc = accounts.find((a) => a.accountId === toId);
  const isCross = fromAcc && toAcc && fromAcc.currency !== toAcc.currency;

  const fromMinor = fromAcc ? parseMinor(fromInput, fromAcc.currency) : null;
  const toMinor = isCross && toAcc ? parseMinor(toInput, toAcc.currency) : fromMinor;
  const feeMinor = fromAcc && feeInput.trim() ? parseMinor(feeInput, fromAcc.currency) : 0;

  function submit() {
    setError('');
    try {
      if (!fromMinor || fromMinor <= 0) throw new Error('Enter a transfer amount.');
      if (isCross && (!toMinor || toMinor <= 0)) throw new Error('Enter the received amount.');
      if (feeMinor === null || feeMinor < 0) throw new Error('Invalid fee amount.');
      if (!validDate(date)) throw new Error('Enter a valid date (YYYY-MM-DD).');
      onSave({
        fromAccountId: fromId,
        toAccountId: toId,
        fromMinor,
        toMinor,
        feeMinor,
        date,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save transfer.');
    }
  }

  return (
    <>
      <T size={12} color={muted}>
        From account
      </T>
      <div className="hp-scroll-x" style={{ ...row, gap: 6 }}>
        {accounts.map((a) => {
          const active = a.accountId === fromId;
          return (
            <Tap
              key={a.accountId}
              onPress={() => setFromId(a.accountId)}
              style={{
                height: 36,
                paddingLeft: 12,
                paddingRight: 12,
                borderRadius: 18,
                backgroundColor: active ? ink : '#f4f5f7',
                ...row,
                flexShrink: 0,
              }}
            >
              <T size={12} font="Medium" color={active ? 'white' : ink}>
                {a.name} ({a.currency})
              </T>
            </Tap>
          );
        })}
      </div>

      <T size={12} color={muted}>
        To account
      </T>
      <div className="hp-scroll-x" style={{ ...row, gap: 6 }}>
        {accounts.map((a) => {
          const active = a.accountId === toId;
          return (
            <Tap
              key={a.accountId}
              onPress={() => setToId(a.accountId)}
              style={{
                height: 36,
                paddingLeft: 12,
                paddingRight: 12,
                borderRadius: 18,
                backgroundColor: active ? blue : '#f4f5f7',
                ...row,
                flexShrink: 0,
              }}
            >
              <T size={12} font="Medium" color={active ? 'white' : ink}>
                {a.name} ({a.currency})
              </T>
            </Tap>
          );
        })}
      </div>

      <Field
        autoFocus
        title={`Amount sent (${fromAcc ? currencySymbol(fromAcc.currency) + ' ' + fromAcc.currency : ''})`}
        inputMode="decimal"
        placeholder="0"
        value={fromInput}
        onChangeText={setFromInput}
      />

      {isCross && (
        <Field
          title={`Amount received (${currencySymbol(toAcc.currency)} ${toAcc.currency})`}
          inputMode="decimal"
          placeholder="0"
          value={toInput}
          onChangeText={setToInput}
        />
      )}

      <Field
        title={`Optional fee (${fromAcc ? currencySymbol(fromAcc.currency) : ''})`}
        inputMode="decimal"
        placeholder="0"
        value={feeInput}
        onChangeText={setFeeInput}
      />

      <Field title="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} maxLength={10} />
      {!!error && (
        <T size={12} color={red}>
          {error}
        </T>
      )}
      <Button disabled={!fromId || !toId || fromId === toId} onPress={submit}>
        Save transfer
      </Button>
    </>
  );
}

function CategoryFormSheet({ initial, defaultType, allCategories, onSave, onDelete }) {
  const [name, setName] = useState(initial?.name || '');
  const [type, setType] = useState(initial?.type || defaultType || 'expense');
  const [parentId, setParentId] = useState(initial?.parentId || null);
  const [icon, setIcon] = useState(initial?.icon || null);
  const [color, setColor] = useState(initial?.color || CATEGORY_COLORS[0]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const parentCandidates = allCategories.filter(
    (c) => c.type === type && c.id !== initial?.id && !c.parentId,
  );

  return (
    <>
      <Field
        autoFocus
        title="Category name"
        placeholder="e.g. Coffee"
        value={name}
        onChangeText={setName}
      />
      {!initial && (
        <Segments
          options={['Expense', 'Income']}
          value={type === 'income' ? 'Income' : 'Expense'}
          onChange={(v) => {
            setType(v === 'Income' ? 'income' : 'expense');
            setParentId(null);
          }}
        />
      )}

      <T size={12} color={muted}>
        Parent category (optional)
      </T>
      <div className="hp-scroll-x" style={{ ...row, gap: 6 }}>
        <Tap
          onPress={() => setParentId(null)}
          style={{
            height: 32,
            paddingLeft: 11,
            paddingRight: 11,
            borderRadius: 16,
            backgroundColor: !parentId ? ink : '#f4f5f7',
            ...row,
            flexShrink: 0,
          }}
        >
          <T size={11} font="Medium" color={!parentId ? 'white' : ink}>
            Top level
          </T>
        </Tap>
        {parentCandidates.map((c) => {
          const active = parentId === c.id;
          return (
            <Tap
              key={c.id}
              onPress={() => setParentId(c.id)}
              style={{
                height: 32,
                paddingLeft: 11,
                paddingRight: 11,
                borderRadius: 16,
                backgroundColor: active ? ink : '#f4f5f7',
                ...row,
                flexShrink: 0,
              }}
            >
              <T size={11} font="Medium" color={active ? 'white' : ink}>
                {c.name}
              </T>
            </Tap>
          );
        })}
      </div>

      <T size={12} color={muted}>
        Color
      </T>
      <div style={{ ...row, gap: 8, flexWrap: 'wrap' }}>
        {CATEGORY_COLORS.map((hex) => (
          <Tap
            key={hex}
            label={hex}
            onPress={() => setColor(hex)}
            style={{
              width: 30,
              height: 30,
              borderRadius: 15,
              backgroundColor: hex,
              border: `2.5px solid ${color === hex ? ink : 'transparent'}`,
            }}
          />
        ))}
      </div>

      <T size={12} color={muted}>
        Icon
      </T>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {iconOptions.map((ic) => {
          const active = icon === ic;
          return (
            <Tap
              key={ic}
              label={ic}
              onPress={() => setIcon(active ? null : ic)}
              style={{
                ...center,
                width: 42,
                height: 42,
                borderRadius: 12,
                backgroundColor: active ? '#eff1fd' : '#f4f5f7',
                border: `1.5px solid ${active ? blue : 'transparent'}`,
              }}
            >
              <Icon name={ic} size={18} color={active ? blue : ink} />
            </Tap>
          );
        })}
      </div>

      <Button
        disabled={!name.trim()}
        onPress={() => onSave({ name: name.trim(), type, parentId, icon, color })}
      >
        {initial ? 'Save category' : 'Add category'}
      </Button>
      {onDelete &&
        (confirmDelete ? (
          <Button style={{ backgroundColor: red }} onPress={onDelete}>
            Confirm delete (keeps entries)
          </Button>
        ) : (
          <Button light onPress={() => setConfirmDelete(true)}>
            Delete category
          </Button>
        ))}
    </>
  );
}

function MergeCategoriesSheet({ categories, entries, onMerge }) {
  const [sourceId, setSourceId] = useState(categories[0]?.id || '');
  const [targetId, setTargetId] = useState(categories[1]?.id || '');
  const source = categories.find((c) => c.id === sourceId);
  const affectedCount = source
    ? entries.filter(
        (e) => e.categoryId === source.id || (source.type === 'expense' && e.category === source.name),
      ).length
    : 0;

  return (
    <>
      <T size={12} color={muted}>
        Move everything from:
      </T>
      <div className="hp-scroll-x" style={{ ...row, gap: 6 }}>
        {categories.map((c) => (
          <Tap
            key={c.id}
            onPress={() => setSourceId(c.id)}
            style={{
              height: 34,
              paddingLeft: 12,
              paddingRight: 12,
              borderRadius: 17,
              backgroundColor: sourceId === c.id ? red : '#f4f5f7',
              ...row,
              flexShrink: 0,
            }}
          >
            <T size={12} font="Medium" color={sourceId === c.id ? 'white' : ink}>
              {c.name}
            </T>
          </Tap>
        ))}
      </div>

      <T size={12} color={muted}>
        Into:
      </T>
      <div className="hp-scroll-x" style={{ ...row, gap: 6 }}>
        {categories.map((c) => (
          <Tap
            key={c.id}
            onPress={() => setTargetId(c.id)}
            style={{
              height: 34,
              paddingLeft: 12,
              paddingRight: 12,
              borderRadius: 17,
              backgroundColor: targetId === c.id ? green : '#f4f5f7',
              ...row,
              flexShrink: 0,
            }}
          >
            <T size={12} font="Medium" color={targetId === c.id ? 'white' : ink}>
              {c.name}
            </T>
          </Tap>
        ))}
      </div>

      <div style={{ backgroundColor: '#f4f5f7', borderRadius: 14, padding: 12 }}>
        <T size={12} color={muted}>
          {sourceId && targetId && sourceId !== targetId
            ? `${affectedCount} entr${affectedCount === 1 ? 'y' : 'ies'} will move and "${source?.name}" will be removed.`
            : 'Choose two different categories.'}
        </T>
      </div>

      <Button
        disabled={!sourceId || !targetId || sourceId === targetId}
        onPress={() => onMerge(sourceId, targetId)}
      >
        Merge categories
      </Button>
    </>
  );
}
