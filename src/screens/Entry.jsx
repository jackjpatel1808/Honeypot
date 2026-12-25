import { useEffect, useRef, useState } from 'react';
import { useBook } from '../store';
import { useRouter } from '../router';
import {
  CurrencyPickerSheet,
  T,
  Tap,
  Button,
  Sheet,
  Field,
  Segments,
  Icon,
  Badge,
  Glow,
  row,
  between,
  center,
  circle,
  ink,
  muted,
  red,
  blue,
  green,
  bg,
} from '../ui';
import { money, paise, label, validDate, shift, categories as baseCategories } from '../money';
import {
  computeSplitShare,
  createEntryDraft,
  currencySymbol,
  entryToDraft,
  formatAmount,
  getRecentMerchants,
  iconOptions,
  repeatOptions,
  validateEntryDraft,
} from '../domain/entryDraft';
import { convertMinorAmount, resolveRateForEntry } from '../domain/currency';
import { parseOneSentence, parseWithAiFallback } from '../domain/parser';
import { compressImageFileToBase64, scanReceiptViaApi } from '../domain/receipt';
import { useSpeechToText } from '../hooks/useSpeechToText';

export default function Entry() {
  const { profile: p, update, saveDraft, addAccount, addCategory, today, fxCache } = useBook();
  const { params, back } = useRouter();
  const { id, scan, voice } = params;
  const old = p.entries.find((e) => e.id === id);

  const initialDraft = old
    ? entryToDraft(old)
    : createEntryDraft({
        date: today,
        currency: p.currency || 'INR',
        source: scan ? 'receipt' : 'typed',
      });

  const [type, setType] = useState(initialDraft.type === 'income' ? 'Income' : 'Expense');
  const [category, setCategory] = useState(
    initialDraft.type === 'income' ? 'Food' : initialDraft.category || 'Food',
  );
  const [input, setInput] = useState(
    initialDraft.amountMinor ? String(initialDraft.amountMinor / 100) : '',
  );
  const [currency, setCurrency] = useState(initialDraft.currency || p.currency || 'INR');
  const [merchant, setMerchant] = useState(initialDraft.merchant || '');
  const [note, setNote] = useState(initialDraft.note || '');
  const [account, setAccount] = useState(initialDraft.account || 'Savings account');
  const [date, setDate] = useState(initialDraft.date || today);
  const [icon, setIcon] = useState(initialDraft.icon || null);
  const [tags, setTags] = useState(initialDraft.tags || []);
  const [splitInfo, setSplitInfo] = useState(initialDraft.splitInfo || null);
  const [repeat, setRepeat] = useState(initialDraft.repeat || 'none');
  const [feeInput, setFeeInput] = useState(
    initialDraft.feeMinor ? String(initialDraft.feeMinor / 100) : '',
  );
  const [attachment, setAttachment] = useState(initialDraft.attachment || null);
  const [panel, setPanel] = useState(scan ? 'Scan bill' : voice ? 'Quick type' : '');
  const [autoVoice, setAutoVoice] = useState(!!voice);
  const [message, setMessage] = useState('');

  const fileRef = useRef(null);
  const noteInputRef = useRef(null);

  const income = type === 'Income';
  const amount = paise(input);
  const feeMinor = feeInput ? paise(feeInput) ?? 0 : 0;

  const accountNames = [
    ...new Set([
      ...(p.accounts || [])
        .filter((a) => (typeof a === 'object' ? !a.archived : true))
        .map((a) => (typeof a === 'string' ? a : a.name)),
      'Savings account',
      'Cash',
      'Credit card',
    ]),
  ];

  const customExpenseCats = (p.categories || [])
    .filter((c) => typeof c === 'object' && c.type === 'expense')
    .map((c) => c.name);
  const expenseCategories = [...new Set([...baseCategories, ...customExpenseCats])];
  const recentMerchants = getRecentMerchants(p.entries, p.merchants || []);

  const draft = createEntryDraft({
    id: old?.id ?? null,
    type: income ? 'income' : 'expense',
    amountMinor: amount || 0,
    currency,
    date,
    time: old?.timestamp,
    localMinute: old?.time,
    merchant,
    category: income ? 'Income' : category,
    account,
    note,
    icon,
    tags,
    splitInfo,
    repeat,
    attachment,
    feeMinor,
    source: old?.source ?? (attachment ? 'receipt' : 'typed'),
  });
  const valid = validateEntryDraft(draft, today).ok;

  function press(key) {
    if (key === 'delete') return setInput((prev) => prev.slice(0, -1));
    const value = key === '.' && !input ? '0.' : input + key;
    if (paise(value) !== null) setInput(value.replace(/^0(?=\d)/, ''));
  }

  function pickMerchant(item) {
    setMerchant(item.name);
    if (!income && item.lastCategory) setCategory(item.lastCategory);
    if (item.lastAccount) setAccount(item.lastAccount);
    setPanel('');
  }

  function save() {
    if (!valid) return;
    saveDraft(draft, { existing: old });
    back();
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage = file.type.startsWith('image/');
    const url = URL.createObjectURL(file);
    setAttachment({ uri: url, mimeType: file.type || 'application/octet-stream', name: file.name, sizeBytes: file.size, isImage });
    setMessage(
      isImage
        ? 'Enter the total from the photo. Automatic reading needs a native build.'
        : `Attached ${file.name}`,
    );
    setPanel('');
  }

  function applyParsedDraft(parsed) {
    const isInc = parsed.type === 'income';
    setType(isInc ? 'Income' : 'Expense');
    if (!isInc && parsed.category && parsed.category !== 'Income') {
      setCategory(parsed.category);
    }
    setCurrency(parsed.currency || currency);
    if (parsed.amountMinor > 0) {
      setInput(
        parsed.currency === 'JPY'
          ? String(parsed.amountMinor)
          : String(parsed.amountMinor / 100),
      );
    } else {
      setInput('');
    }
    setMerchant(parsed.merchant || '');
    setNote(parsed.note || parsed.merchant || '');
    if (parsed.account) setAccount(parsed.account);
    if (parsed.date && validDate(parsed.date)) setDate(parsed.date);
    setSplitInfo(parsed.splitInfo || null);
    setRepeat(parsed.repeat || 'none');
    setPanel('');
  }

  const wholePart = formatAmount(Math.floor((amount || 0) / 100) * 100, currency);
  const display = wholePart + (input.includes('.') ? '.' + input.split('.')[1] : '');

  const extras = [
    ['Voice', 'Mic', false],
    ['Quick type', 'Spark', false],
    ['Icon', icon || 'Flag', !!icon],
    ['Tags', 'Goal', tags.length > 0],
    ['Split', 'Case', !!splitInfo],
    ['Repeat', 'History', repeat !== 'none'],
    ['Note', 'Receipt', !!note.trim()],
    ['Attach', 'Scan', !!attachment],
    ['Fee', 'Bills', feeMinor > 0],
  ];

  return (
    <div
      style={{
        position: 'relative',
        minHeight: '100vh',
        background: `linear-gradient(180deg, #e0eafc 0%, ${bg} 45%, ${bg} 100%)`,
        overflow: 'hidden',
      }}
    >
      <Glow id="warm" x="96%" y="0%" r="55%" color="#ffe4cf" />
      <div
        className="hp-detail-enter"
        style={{
          position: 'relative',
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          paddingTop: 24,
          maxWidth: 520,
          width: '100%',
          margin: '0 auto',
        }}
      >
        <div style={{ ...between, paddingLeft: 16, paddingRight: 16 }}>
          <Tap label="Back" onPress={back} style={circle(44)}>
            <Icon name="Back" />
          </Tap>
          <T font="Title" size={22}>
            {old ? 'Edit entry' : 'New entry'}
          </T>
          {old ? (
            <Tap onPress={() => setPanel('Delete entry?')} label="Delete entry" style={circle(44)}>
              <Icon name="Delete" color={red} />
            </Tap>
          ) : (
            <Tap onPress={() => setPanel('Quick type')} label="Quick type" style={circle(44)}>
              <Icon name="Spark" color={blue} />
            </Tap>
          )}
        </div>

        <div style={{ margin: '12px auto', width: 224 }}>
          <Segments dark options={['Expense', 'Income']} value={type} onChange={setType} />
        </div>

        <div style={{ ...center, flexDirection: 'column', gap: 4 }}>
          <div style={{ ...row, gap: 8 }}>
            <T color={muted} size={13}>
              Amount
            </T>
            <Tap
              label="Currency"
              onPress={() => setPanel('Currency')}
              style={{
                backgroundColor: '#ffffffcc',
                borderRadius: 12,
                padding: '2px 8px',
              }}
            >
              <T size={11} font="Semi" color={ink}>
                {currencySymbol(currency)} {currency}
              </T>
            </Tap>
          </div>
          <T
            font="Medium"
            size={56}
            numberOfLines={1}
            style={{
              lineHeight: '70px',
              letterSpacing: -1.5,
              maxWidth: '94%',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {display}
          </T>
          {currency !== (p.currency || 'INR').toUpperCase() &&
            amount > 0 &&
            (() => {
              const mainCurr = (p.currency || 'INR').toUpperCase();
              const fx = resolveRateForEntry({
                fromCurrency: currency,
                toCurrency: mainCurr,
                date,
                fxCache,
              });
              const converted = convertMinorAmount(amount, currency, mainCurr, fx.rate);
              return (
                <T size={11} color={fx.estimated ? '#8b5400' : muted}>
                  {fx.source === 'missing'
                    ? 'Offline · FX rate unavailable (will update when online)'
                    : `≈ ${formatAmount(converted, mainCurr)} · 1 ${currency} = ${fx.rate} ${mainCurr}${
                        fx.estimated ? ' (est.)' : ''
                      }`}
                </T>
              );
            })()}
          {(splitInfo || feeMinor > 0) && (
            <T size={12} color={muted}>
              {[
                splitInfo ? `Split · ${splitInfo.personName || splitInfo.peopleCount + ' ways'}` : '',
                feeMinor > 0 ? `Fee ${formatAmount(feeMinor, currency)}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </T>
          )}
        </div>

        {income ? (
          <div style={{ ...center, flexDirection: 'column', height: 100, gap: 4 }}>
            <Badge name={icon || 'Income'} />
            <T>Income</T>
          </div>
        ) : (
          <div
            className="hp-scroll-x"
            style={{
              ...row,
              gap: 8,
              paddingLeft: 16,
              paddingRight: 16,
              paddingTop: 12,
              paddingBottom: 12,
            }}
          >
            {expenseCategories.map((c) => (
              <Tap
                key={c}
                onPress={() => setCategory(c)}
                aria-selected={category === c}
                style={{
                  ...center,
                  width: 83,
                  height: 80,
                  flexShrink: 0,
                  gap: 6,
                  borderRadius: 22,
                  backgroundColor: 'white',
                  border: `2px solid ${c === category ? ink : 'transparent'}`,
                  paddingLeft: 4,
                  paddingRight: 4,
                }}
              >
                <Badge name={c} size={36} />
                <T size={12} font="Medium" numberOfLines={1} style={{ maxWidth: '100%' }}>
                  {c}
                </T>
              </Tap>
            ))}
            <Tap
              label="Add category"
              onPress={() => setPanel('New category')}
              style={{
                ...center,
                width: 83,
                height: 80,
                flexShrink: 0,
                gap: 6,
                borderRadius: 22,
                backgroundColor: '#ffffffaa',
                border: '2px dashed #c9cbd1',
              }}
            >
              <div style={circle(36, bg)}>
                <Icon name="Add" size={16} />
              </div>
              <T size={12} font="Medium" color={muted}>
                New
              </T>
            </Tap>
          </div>
        )}

        <div
          style={{
            flexGrow: 1,
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: 'white',
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            paddingLeft: 16,
            paddingRight: 16,
            paddingBottom: 24,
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

          <div
            className="hp-scroll-x"
            style={{ ...row, gap: 6, paddingBottom: 10 }}
          >
            {extras.map(([name, iconName, active]) => (
              <Tap
                key={name}
                onPress={() => {
                  if (name === 'Note') {
                    noteInputRef.current?.focus();
                  } else if (name === 'Attach') {
                    setPanel('Scan bill');
                  } else if (name === 'Voice') {
                    setAutoVoice(true);
                    setPanel('Quick type');
                  } else {
                    setAutoVoice(false);
                    setPanel(name);
                  }
                }}
                style={{
                  ...row,
                  gap: 5,
                  height: 32,
                  paddingLeft: 10,
                  paddingRight: 11,
                  borderRadius: 16,
                  backgroundColor: active ? '#eff1fd' : '#f4f5f7',
                  flexShrink: 0,
                }}
              >
                <Icon name={iconName} size={13} color={active ? blue : muted} />
                <T size={11} font="Medium" color={active ? blue : ink}>
                  {name === 'Tags' && tags.length ? `Tags (${tags.length})` : name}
                </T>
              </Tap>
            ))}
          </div>

          {!!message && (
            <T style={{ marginBottom: 8 }} size={12} color={muted}>
              {message}
            </T>
          )}
          {!!attachment?.uri && attachment.isImage && (
            <img
              src={attachment.uri}
              alt="Bill preview"
              style={{ height: 140, width: '100%', objectFit: 'contain', marginBottom: 10 }}
            />
          )}

          <div style={{ borderRadius: 20, backgroundColor: '#f4f5f7', paddingLeft: 16, paddingRight: 16 }}>
            <Tap
              onPress={() => setPanel('Merchant')}
              style={{ ...row, width: '100%', height: 46 }}
            >
              <T color={muted} style={{ width: 76, flexShrink: 0 }} size={13}>
                Merchant
              </T>
              <T font={merchant ? 'Medium' : 'Geist'} color={merchant ? ink : muted} numberOfLines={1}>
                {merchant || 'Search or add'}
              </T>
            </Tap>
            <div style={{ ...row, borderTop: '1px solid #e8e9eb' }}>
              <T color={muted} style={{ width: 76, flexShrink: 0 }} size={13}>
                Note
              </T>
              <div style={{ flex: 1 }}>
                <Field
                  ref={noteInputRef}
                  placeholder="What was it for?"
                  value={note}
                  onChangeText={setNote}
                  style={{ fontSize: 14, paddingLeft: 0, paddingRight: 0, minHeight: 44 }}
                />
              </div>
            </div>
            {[
              ['Date', (date === today ? 'Today, ' : '') + label(date)],
              ['Account', account ?? 'Unassigned'],
            ].map(([key, value]) => (
              <Tap
                key={key}
                onPress={() => setPanel(key)}
                style={{
                  ...row,
                  width: '100%',
                  height: 46,
                  borderTop: '1px solid #e8e9eb',
                }}
              >
                <T color={muted} size={13} style={{ width: 76, flexShrink: 0 }}>
                  {key}
                </T>
                <T font="Medium">{value}</T>
              </Tap>
            ))}
          </div>

          <div
            style={{
              flexGrow: 1,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-evenly',
              paddingTop: 6,
              paddingBottom: 6,
            }}
          >
            {['123', '456', '789', '.0x'].map((keys) => (
              <div key={keys} style={row}>
                {keys.split('').map((k) => (
                  <Tap
                    key={k}
                    label={k === 'x' ? 'Backspace' : k}
                    onPress={() => press(k === 'x' ? 'delete' : k)}
                    style={{ ...center, flex: 1, minHeight: 50 }}
                  >
                    {k === 'x' ? <Icon name="Delete" size={21} /> : <T size={24}>{k}</T>}
                  </Tap>
                ))}
              </div>
            ))}
          </div>

          <Button disabled={!valid} onPress={save}>
            {old ? 'Save changes' : income ? 'Save income' : 'Save expense'}
          </Button>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*,.pdf"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      {!!panel && (
        <Sheet
          title={panel}
          onClose={() => {
            setAutoVoice(false);
            setPanel('');
          }}
        >
          {panel === 'Quick type' && (
            <QuickTypeSheet
              today={today}
              defaultCurrency={currency}
              defaultAccount={account}
              merchants={recentMerchants}
              existingId={old?.id ?? null}
              autoStartVoice={autoVoice}
              onVoiceStarted={() => setAutoVoice(false)}
              onApply={applyParsedDraft}
              onSave={(parsed) => {
                saveDraft(
                  { ...parsed, id: old?.id ?? null },
                  { existing: old },
                );
                setAutoVoice(false);
                setPanel('');
                back();
              }}
            />
          )}
          {panel === 'Scan bill' && (
            <ScanBillSheet
              today={today}
              defaultCurrency={currency}
              defaultAccount={account}
              attachment={attachment}
              onAttach={(nextAttachment, msg) => {
                setAttachment(nextAttachment);
                if (msg) setMessage(msg);
              }}
              onApply={(draftPatch, nextAttachment) => {
                if (nextAttachment) setAttachment(nextAttachment);
                applyParsedDraft(draftPatch);
                setMessage('Receipt details applied. Review and save.');
              }}
              onSave={(draftPatch, nextAttachment) => {
                saveDraft(
                  {
                    ...draftPatch,
                    id: old?.id ?? null,
                    attachment: nextAttachment || attachment || null,
                    source: 'receipt',
                  },
                  { existing: old },
                );
                setPanel('');
                back();
              }}
            />
          )}
          {panel === 'Currency' && (
            <CurrencySheet
              value={currency}
              onSelect={(code) => {
                setCurrency(code);
                setPanel('');
              }}
            />
          )}
          {panel === 'Merchant' && (
            <MerchantSheet
              value={merchant}
              recents={recentMerchants}
              onPick={pickMerchant}
              onCreate={(name) => {
                setMerchant(name);
                setPanel('');
              }}
            />
          )}
          {panel === 'New category' && (
            <CreateNameSheet
              placeholder="Category name"
              buttonLabel="Add category"
              onSave={(name) => {
                const added = addCategory(name, income ? 'income' : 'expense');
                if (added && !income) setCategory(added);
                setPanel('');
              }}
            />
          )}
          {panel === 'Date' && (
            <DateEdit
              date={date}
              today={today}
              done={(d) => {
                setDate(d);
                setPanel('');
              }}
            />
          )}
          {panel === 'Account' && (
            <AccountSheet
              accounts={accountNames}
              selected={account}
              onPick={(a) => {
                setAccount(a);
                setPanel('');
              }}
              onAdd={(name, accType) => {
                const added = addAccount(name, accType, currency);
                if (added) setAccount(added);
                setPanel('');
              }}
            />
          )}
          {panel === 'Icon' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {iconOptions.map((name) => (
                <Tap
                  key={name}
                  label={name}
                  onPress={() => {
                    setIcon(name);
                    setPanel('');
                  }}
                  style={{
                    ...center,
                    width: 64,
                    height: 64,
                    borderRadius: 18,
                    backgroundColor: icon === name ? '#eff1fd' : bg,
                    border: `2px solid ${icon === name ? blue : 'transparent'}`,
                  }}
                >
                  <Icon name={name} size={22} color={icon === name ? blue : ink} />
                </Tap>
              ))}
            </div>
          )}
          {panel === 'Tags' && (
            <TagsSheet
              allTags={p.tags || []}
              selected={tags}
              onChange={(next) => setTags(next)}
              onClose={() => setPanel('')}
            />
          )}
          {panel === 'Split' && (
            <SplitSheet
              totalMinor={amount || 0}
              currency={currency}
              initial={splitInfo}
              onApply={(info) => {
                setSplitInfo(info);
                if (info?.yourShareMinor > 0) {
                  setInput(String(info.yourShareMinor / 100));
                }
                setPanel('');
              }}
              onClear={() => {
                setSplitInfo(null);
                setPanel('');
              }}
            />
          )}
          {panel === 'Repeat' &&
            repeatOptions.map((opt) => (
              <Button
                key={opt.value}
                light={repeat !== opt.value}
                onPress={() => {
                  setRepeat(opt.value);
                  setPanel('');
                }}
              >
                {opt.label}
              </Button>
            ))}
          {panel === 'Fee' && (
            <FeeSheet
              value={feeInput}
              currency={currency}
              onSave={(val) => {
                setFeeInput(val);
                setPanel('');
              }}
            />
          )}
          {panel === 'Delete entry?' && old && (
            <Button
              style={{ backgroundColor: red }}
              onPress={() => {
                setPanel('');
                update((data) => ({ entries: data.entries.filter((e) => e.id !== id) }));
                back();
              }}
            >
              Delete {money(old.amount)}
            </Button>
          )}
        </Sheet>
      )}
    </div>
  );
}

function CurrencySheet({ value, onSelect }) {
  return <CurrencyPickerSheet value={value} onSelect={onSelect} />;
}

function MerchantSheet({ value, recents, onPick, onCreate }) {
  const [query, setQuery] = useState(value);
  const trimmed = query.trim();
  const filtered = recents.filter((m) => m.name.toLowerCase().includes(trimmed.toLowerCase()));
  const exactExists = recents.some((m) => m.name.toLowerCase() === trimmed.toLowerCase());
  return (
    <>
      <Field autoFocus placeholder="Search or type merchant name" value={query} onChangeText={setQuery} />
      {trimmed && !exactExists && (
        <Button onPress={() => onCreate(trimmed)}>New merchant: {trimmed}</Button>
      )}
      {filtered.map((item) => (
        <Tap
          key={item.name}
          onPress={() => onPick(item)}
          style={{
            ...between,
            width: '100%',
            padding: '12px 14px',
            borderRadius: 16,
            backgroundColor: '#f4f5f7',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <T font="Medium">{item.name}</T>
            <T size={11} color={muted}>
              {[item.lastCategory, item.lastAccount].filter(Boolean).join(' · ') || 'Recent merchant'}
            </T>
          </div>
          <Icon name="Next" />
        </Tap>
      ))}
      {!filtered.length && !trimmed && (
        <T size={13} color={muted}>
          Type a merchant name to save it for next time.
        </T>
      )}
    </>
  );
}

function AccountSheet({ accounts, selected, onPick, onAdd }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [accType, setAccType] = useState('bank');

  if (adding) {
    return (
      <>
        <Field autoFocus title="Account name" placeholder="e.g. HDFC Bank" value={name} onChangeText={setName} />
        <Segments
          options={['bank', 'cash', 'card', 'upi']}
          value={accType}
          onChange={setAccType}
        />
        <Button disabled={!name.trim()} onPress={() => onAdd(name.trim(), accType)}>
          Add account
        </Button>
      </>
    );
  }
  return (
    <>
      {accounts.map((a) => (
        <Button light={a !== selected} key={a} onPress={() => onPick(a)}>
          {a}
        </Button>
      ))}
      <Button light onPress={() => setAdding(true)}>
        + Add new account
      </Button>
    </>
  );
}

function CreateNameSheet({ placeholder, buttonLabel, onSave }) {
  const [value, setValue] = useState('');
  return (
    <>
      <Field autoFocus placeholder={placeholder} value={value} onChangeText={setValue} />
      <Button disabled={!value.trim()} onPress={() => onSave(value.trim())}>
        {buttonLabel}
      </Button>
    </>
  );
}

function TagsSheet({ allTags, selected, onChange, onClose }) {
  const [newTag, setNewTag] = useState('');
  const options = [...new Set([...allTags, ...selected])];
  function toggle(tag) {
    onChange(selected.includes(tag) ? selected.filter((t) => t !== tag) : [...selected, tag]);
  }
  function add() {
    const clean = newTag.trim().replace(/^#/, '');
    if (!clean) return;
    if (!selected.includes(clean)) onChange([...selected, clean]);
    setNewTag('');
  }
  return (
    <>
      <div style={{ ...row, gap: 8 }}>
        <div style={{ flex: 1 }}>
          <Field placeholder="Add tag (e.g. work)" value={newTag} onChangeText={setNewTag} />
        </div>
        <Button style={{ width: 88, height: 48 }} onPress={add} disabled={!newTag.trim()}>
          Add
        </Button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {options.map((tag) => {
          const active = selected.includes(tag);
          return (
            <Tap
              key={tag}
              onPress={() => toggle(tag)}
              style={{
                padding: '8px 14px',
                borderRadius: 20,
                backgroundColor: active ? ink : '#f4f5f7',
              }}
            >
              <T size={13} font="Medium" color={active ? 'white' : ink}>
                #{tag}
              </T>
            </Tap>
          );
        })}
      </div>
      <Button onPress={onClose}>Done</Button>
    </>
  );
}

function SplitSheet({ totalMinor, currency, initial, onApply, onClear }) {
  const [personName, setPersonName] = useState(initial?.personName || '');
  const [peopleCount, setPeopleCount] = useState(String(initial?.peopleCount || 2));
  const count = Math.max(2, Number.parseInt(peopleCount, 10) || 2);
  const split = computeSplitShare(totalMinor || 0, count);
  return (
    <>
      <Field title="Split with (name)" placeholder="e.g. Ana" value={personName} onChangeText={setPersonName} />
      <Field
        title="Number of people"
        inputMode="numeric"
        value={peopleCount}
        onChangeText={setPeopleCount}
      />
      <div style={{ backgroundColor: '#f4f5f7', borderRadius: 16, padding: 14 }}>
        <T size={13} color={muted}>
          Your share: {formatAmount(split.yourShareMinor, currency)} · Others:{' '}
          {formatAmount(split.otherShareMinor, currency)}
        </T>
      </div>
      <Button
        disabled={!totalMinor}
        onPress={() =>
          onApply({
            mode: 'even',
            peopleCount: count,
            personName: personName.trim(),
            totalMinor,
            yourShareMinor: split.yourShareMinor,
            otherShareMinor: split.otherShareMinor,
          })
        }
      >
        Apply split
      </Button>
      {initial && (
        <Button light onPress={onClear}>
          Remove split
        </Button>
      )}
    </>
  );
}

function FeeSheet({ value, currency, onSave }) {
  const [draft, setDraft] = useState(value);
  const valid = !draft || paise(draft) !== null;
  return (
    <>
      <Field
        autoFocus
        title={`Optional fee (${currencySymbol(currency)})`}
        inputMode="decimal"
        placeholder="0"
        value={draft}
        onChangeText={setDraft}
      />
      <Button disabled={!valid} onPress={() => onSave(draft)}>
        Save fee
      </Button>
    </>
  );
}

function DateEdit({ date, today, done }) {
  const [draft, setDraft] = useState(date);
  return (
    <>
      <Field value={draft} onChangeText={setDraft} title="Date (YYYY-MM-DD)" maxLength={10} />
      <div style={{ ...between, gap: 8 }}>
        {[0, -1, -2].map((n) => (
          <Button key={n} light style={{ flex: 1 }} onPress={() => done(shift(today, n))}>
            {['Today', 'Yesterday', label(shift(today, -2))][-n]}
          </Button>
        ))}
      </div>
      <Button disabled={!validDate(draft) || draft > today} onPress={() => done(draft)}>
        Use date
      </Button>
    </>
  );
}

const quickExamples = [
  'coffee 3.50',
  'uber 670 yesterday',
  'dinner 24 split with Ana',
  'salary 50000 income',
  'netflix 499 monthly',
];

function QuickTypeSheet({
  today,
  defaultCurrency,
  defaultAccount,
  merchants,
  existingId,
  autoStartVoice = false,
  onVoiceStarted,
  onApply,
  onSave,
}) {
  const [sentence, setSentence] = useState('');
  const [aiResult, setAiResult] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const autoStartedRef = useRef(false);

  const stt = useSpeechToText({
    onResult: (transcript) => {
      setSentence(transcript);
      setAiError('');
      setAiResult(null);
    },
  });

  useEffect(() => {
    if (!autoStartVoice || autoStartedRef.current) return;
    autoStartedRef.current = true;
    stt.start();
    onVoiceStarted?.();
  }, [autoStartVoice, onVoiceStarted, stt]);

  const trimmed = sentence.trim();
  const local = parseOneSentence(sentence, {
    today,
    defaultCurrency,
    defaultAccount,
    merchants,
  });
  const active = aiResult && aiResult.input === trimmed ? aiResult.result : local;
  const draft = { ...active.draft, id: existingId };
  const canSave = validateEntryDraft(draft, today).ok;
  const isIncome = draft.type === 'income';
  const splitLabel = draft.splitInfo
    ? [
        draft.splitInfo.personName || `${draft.splitInfo.peopleCount} ways`,
        `${draft.splitInfo.peopleCount} ways`,
        `Total ${formatAmount(draft.splitInfo.totalMinor, draft.currency)}`,
      ]
        .filter((v, i, arr) => v && arr.indexOf(v) === i)
        .join(' · ')
    : 'None';

  function handleTextChange(next) {
    setSentence(next);
    setAiError('');
    if (aiResult && aiResult.input !== next.trim()) {
      setAiResult(null);
    }
  }

  async function runAiFallback() {
    if (!trimmed || aiLoading) return;
    setAiLoading(true);
    setAiError('');
    try {
      const result = await parseWithAiFallback(trimmed, {
        today,
        defaultCurrency,
        defaultAccount,
        merchants,
      });
      if (result.aiError) {
        setAiError(result.aiError);
      } else {
        setAiResult({ input: trimmed, result });
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI parser failed.');
    } finally {
      setAiLoading(false);
    }
  }

  const previewRows = [
    [
      'Amount',
      draft.amountMinor > 0
        ? `${isIncome ? '+' : ''}${formatAmount(draft.amountMinor, draft.currency)}${
            draft.splitInfo ? ' (your share)' : ''
          }`
        : '—',
      draft.amountMinor > 0 ? (isIncome ? green : red) : muted,
    ],
    ['Merchant', draft.merchant || '—', draft.merchant ? ink : muted],
    ['Category', draft.category || '—', draft.category ? ink : muted],
    ['Date', (draft.date === today ? 'Today, ' : '') + label(draft.date), ink],
    ['Split', splitLabel, draft.splitInfo ? blue : muted],
  ];
  if (draft.repeat && draft.repeat !== 'none') {
    previewRows.push([
      'Repeat',
      draft.repeat[0].toUpperCase() + draft.repeat.slice(1),
      blue,
    ]);
  }

  return (
    <>
      <div style={{ ...row, gap: 8, alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Field
            autoFocus={!autoStartVoice}
            title="Type or speak an entry"
            placeholder="e.g. uber 670 yesterday"
            value={sentence}
            onChangeText={handleTextChange}
          />
        </div>
        <Tap
          label={stt.listening ? 'Stop listening' : 'Speak entry'}
          onPress={stt.toggle}
          style={{
            ...circle(48, stt.listening ? red : '#f4f5f7'),
            marginBottom: 2,
          }}
        >
          <Icon name="Mic" size={20} color={stt.listening ? 'white' : ink} />
        </Tap>
      </div>

      {(stt.listening || stt.interimText || stt.error) && (
        <T size={12} color={stt.error ? red : stt.listening ? blue : muted}>
          {stt.error
            ? stt.error
            : stt.listening
              ? stt.interimText
                ? `Listening: “${stt.interimText}”`
                : 'Listening… say something like “coffee 180”.'
              : ''}
        </T>
      )}

      <div className="hp-scroll-x" style={{ ...row, gap: 6, paddingBottom: 2 }}>
        {quickExamples.map((ex) => (
          <Tap
            key={ex}
            onPress={() => handleTextChange(ex)}
            style={{
              height: 30,
              paddingLeft: 10,
              paddingRight: 10,
              borderRadius: 15,
              backgroundColor: '#f4f5f7',
              ...row,
              flexShrink: 0,
            }}
          >
            <T size={11} color={muted}>
              {ex}
            </T>
          </Tap>
        ))}
      </div>

      {!!trimmed && (
        <div
          style={{
            backgroundColor: '#f4f5f7',
            borderRadius: 20,
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={between}>
            <div style={{ ...row, gap: 8 }}>
              <Badge name={isIncome ? 'Income' : draft.category || 'Other'} size={30} />
              <T size={12} font="Semi">
                Live preview
              </T>
            </div>
            <T size={11} color={active.provider === 'ai' ? blue : active.needsAiFallback ? red : green}>
              {active.provider === 'ai'
                ? 'Parsed with AI'
                : active.needsAiFallback
                  ? `Low confidence (${Math.round(active.confidence * 100)}%)`
                  : `Offline · ${Math.round(active.confidence * 100)}%`}
            </T>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {previewRows.map(([k, v, color]) => (
              <div key={k} style={between}>
                <T size={12} color={muted}>
                  {k}
                </T>
                <T size={13} font="Medium" color={color} numberOfLines={1}>
                  {v}
                </T>
              </div>
            ))}
          </div>

          {active.needsAiFallback && (
            <Button light disabled={aiLoading} onPress={runAiFallback} style={{ height: 42 }}>
              {aiLoading ? 'Trying AI parse…' : 'Try AI parse'}
            </Button>
          )}
          {!!aiError && (
            <T size={11} color={red}>
              {aiError}
            </T>
          )}
        </div>
      )}

      <div style={{ ...between, gap: 8 }}>
        <Button light disabled={!trimmed} onPress={() => onApply(draft)} style={{ flex: 1 }}>
          Apply to form
        </Button>
        <Button disabled={!canSave} onPress={() => onSave(draft)} style={{ flex: 1 }}>
          Save now
        </Button>
      </div>
    </>
  );
}

function ScanBillSheet({
  today,
  defaultCurrency,
  defaultAccount,
  attachment,
  onAttach,
  onApply,
  onSave,
}) {
  const pickerRef = useRef(null);
  const [localAttachment, setLocalAttachment] = useState(attachment || null);
  const [imagePayload, setImagePayload] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [result, setResult] = useState(null);

  async function runScan(payload, nextAttachment) {
    setScanning(true);
    setScanError('');
    setResult(null);
    const res = await scanReceiptViaApi({
      imageBase64: payload.base64,
      mimeType: payload.mimeType,
      today,
      defaultCurrency,
    });
    setScanning(false);
    if (!res.ok) {
      setScanError(res.error);
      onAttach(nextAttachment, 'Photo attached. Enter the total manually.');
      return;
    }
    setResult(res.receipt);
    onAttach(nextAttachment, '');
  }

  async function handlePick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError('');
    setResult(null);
    const isImage = file.type.startsWith('image/');
    if (!isImage) {
      const nextAtt = {
        uri: URL.createObjectURL(file),
        mimeType: file.type || 'application/octet-stream',
        name: file.name,
        sizeBytes: file.size,
        isImage: false,
      };
      setLocalAttachment(nextAtt);
      setImagePayload(null);
      onAttach(nextAtt, `Attached ${file.name}`);
      return;
    }
    try {
      const compressed = await compressImageFileToBase64(file);
      const nextAtt = {
        uri: compressed.previewUrl,
        mimeType: compressed.mimeType,
        name: file.name,
        sizeBytes: file.size,
        isImage: true,
      };
      setLocalAttachment(nextAtt);
      setImagePayload(compressed);
      await runScan(compressed, nextAtt);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Could not read image.');
    }
  }

  const draft = result
    ? {
        ...result.draft,
        account: defaultAccount,
        attachment: localAttachment,
      }
    : null;
  const canSave = draft ? validateEntryDraft(draft, today).ok : false;

  return (
    <>
      <input
        ref={pickerRef}
        type="file"
        accept="image/*,.pdf"
        capture="environment"
        onChange={handlePick}
        style={{ display: 'none' }}
      />

      {!localAttachment ? (
        <T color={muted} size={13}>
          Take or upload a receipt photo to extract merchant, total, date, tax, and items automatically.
        </T>
      ) : (
        <div
          style={{
            backgroundColor: '#f4f5f7',
            borderRadius: 18,
            padding: 10,
            ...row,
            gap: 10,
          }}
        >
          {localAttachment.isImage ? (
            <img
              src={localAttachment.uri}
              alt="Receipt preview"
              style={{
                width: 56,
                height: 56,
                borderRadius: 12,
                objectFit: 'cover',
                flexShrink: 0,
              }}
            />
          ) : (
            <div style={circle(44, 'white')}>
              <Icon name="Receipt" size={20} />
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <T size={13} font="Medium" numberOfLines={1}>
              {localAttachment.name || 'Receipt photo'}
            </T>
            <T size={11} color={scanning ? blue : result ? green : muted}>
              {scanning
                ? 'Reading receipt…'
                : result
                  ? `Extracted · ${Math.round(result.confidence * 100)}% confidence`
                  : 'Attached'}
            </T>
          </div>
        </div>
      )}

      {!!scanError && (
        <T size={12} color={red}>
          {scanError}
        </T>
      )}

      {result && draft && (
        <div
          style={{
            backgroundColor: '#f4f5f7',
            borderRadius: 20,
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={between}>
            <div style={{ ...row, gap: 8 }}>
              <Badge name={draft.type === 'income' ? 'Income' : draft.category || 'Other'} size={30} />
              <T size={13} font="Semi">
                {draft.merchant || 'Scanned receipt'}
              </T>
            </div>
            <T size={15} font="Semi" color={draft.type === 'income' ? green : red}>
              {draft.amountMinor > 0 ? formatAmount(draft.amountMinor, draft.currency) : '—'}
            </T>
          </div>

          {[
            ['Date', (draft.date === today ? 'Today, ' : '') + label(draft.date)],
            ['Category', draft.category || 'Other'],
            result.taxMinor > 0 ? ['Tax', formatAmount(result.taxMinor, draft.currency)] : null,
            result.tipMinor > 0 ? ['Tip', formatAmount(result.tipMinor, draft.currency)] : null,
          ]
            .filter(Boolean)
            .map(([k, v]) => (
              <div key={k} style={between}>
                <T size={12} color={muted}>
                  {k}
                </T>
                <T size={13} font="Medium">
                  {v}
                </T>
              </div>
            ))}

          {result.items.length > 0 && (
            <div style={{ borderTop: '1px solid #e4e6ea', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <T size={11} color={muted}>
                Items ({result.items.length})
              </T>
              {result.items.slice(0, 5).map((item, idx) => (
                <div key={`${item.name}-${idx}`} style={between}>
                  <T size={12} color={ink} numberOfLines={1} style={{ flex: 1 }}>
                    {item.name}
                  </T>
                  <T size={12} color={muted}>
                    {formatAmount(item.amountMinor, draft.currency)}
                  </T>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ ...between, gap: 8 }}>
        <Button light disabled={scanning} onPress={() => pickerRef.current?.click()} style={{ flex: 1 }}>
          {localAttachment ? 'Change photo' : 'Choose receipt photo'}
        </Button>
        {imagePayload && !scanning && !result && (
          <Button onPress={() => runScan(imagePayload, localAttachment)} style={{ flex: 1 }}>
            Retry scan
          </Button>
        )}
      </div>

      {result && draft && (
        <div style={{ ...between, gap: 8 }}>
          <Button light onPress={() => onApply(draft, localAttachment)} style={{ flex: 1 }}>
            Apply to form
          </Button>
          <Button disabled={!canSave} onPress={() => onSave(draft, localAttachment)} style={{ flex: 1 }}>
            Save now
          </Button>
        </div>
      )}
    </>
  );
}
