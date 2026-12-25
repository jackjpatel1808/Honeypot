import { categories as defaultCategories, validDate } from '../money.js';
import { ISO_CURRENCIES, getCurrencyMeta, parseMajorToMinor } from './currency.js';
import { createEntryDraft, draftToEntry, entrySources } from './entryDraft.js';

const KNOWN_CURRENCIES = new Set(ISO_CURRENCIES.map((c) => c.code));
const BACKUP_FORMAT = 'honeypot-backup';
const BACKUP_VERSION = 1;
const ALLOWED_IMPORT_CATEGORIES = new Set([...defaultCategories, 'Income']);

// Neutralize spreadsheet formula injection on untrusted text cells.
export function sanitizeCsvText(value) {
  const str = String(value ?? '');
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) return `'${str}`;
  return str;
}

export function escapeCsvCell(value, { neutralizeFormula = false } = {}) {
  const raw = neutralizeFormula ? sanitizeCsvText(value) : String(value ?? '');
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replaceAll('"', '""')}"`;
  }
  return raw;
}

// RFC 4180 CSV parser handling quoted fields, escaped quotes, CRLF/LF, and blank lines.
export function parseCsv(text) {
  const input = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== '')) rows.push(row);

  if (rows.length === 0) return { headers: [], rows: [] };
  const headers = rows[0].map((h, idx) => h || `Column ${idx + 1}`);
  const dataRows = rows.slice(1).map((r) => {
    if (r.length >= headers.length) return r.slice(0, headers.length);
    return [...r, ...Array(headers.length - r.length).fill('')];
  });
  return { headers, rows: dataRows };
}

export function guessColumnMapping(headers = []) {
  const lower = headers.map((h) => String(h || '').toLowerCase().trim());
  const find = (patterns, exclude = new Set()) => {
    const idx = lower.findIndex(
      (h, i) => !exclude.has(i) && patterns.some((re) => re.test(h)),
    );
    return idx;
  };

  const used = new Set();
  const date = find([/\bdate\b/, /posted/, /txn.?date/, /value.?date/, /day/], used);
  if (date >= 0) used.add(date);

  const debit = find([/\bdebit\b/, /withdraw/, /spent/, /\bout\b/, /charge/], used);
  if (debit >= 0) used.add(debit);

  const credit = find([/\bcredit\b/, /deposit/, /\bin\b/, /received/], used);
  if (credit >= 0) used.add(credit);

  const amount =
    debit >= 0 || credit >= 0
      ? -1
      : find([/\bamount\b/, /\bamt\b/, /\btotal\b/, /\bvalue\b/, /\bprice\b/, /\bsum\b/], used);
  if (amount >= 0) used.add(amount);

  const merchant = find(
    [/merchant/, /description/, /\bdesc\b/, /narration/, /payee/, /particular/, /\bname\b/, /memo/],
    used,
  );
  if (merchant >= 0) used.add(merchant);

  const note = find([/\bnote\b/, /remark/, /reference/, /memo/, /comment/], used);
  if (note >= 0) used.add(note);

  const category = find([/categor/, /\btag\b/, /group/], used);
  if (category >= 0) used.add(category);

  const currency = find([/currenc/, /\bccy\b/, /\biso\b/], used);
  if (currency >= 0) used.add(currency);

  const account = find([/account/, /\bcard\b/, /wallet/, /bank/], used);
  if (account >= 0) used.add(account);

  const type = find([/\btype\b/, /dr.?cr/, /direction/, /kind/], used);

  return {
    date,
    merchant,
    note,
    amount,
    debit,
    credit,
    type,
    category,
    currency,
    account,
  };
}

export function normalizeDateString(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return null;

  // ISO YYYY-MM-DD (optionally with time suffix)
  const iso = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (iso) {
    const candidate = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
    return validDate(candidate) ? candidate : null;
  }

  // DD/MM/YYYY or MM/DD/YYYY (prefer DD/MM unless second part > 12)
  const dmy = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:\s.*)?$/);
  if (dmy) {
    const a = Number(dmy[1]);
    const b = Number(dmy[2]);
    const year = dmy[3];
    if (a > 12 && b >= 1 && b <= 12) {
      const candidate = `${year}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
      return validDate(candidate) ? candidate : null;
    }
    if (b > 12 && a >= 1 && a <= 12) {
      const candidate = `${year}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
      return validDate(candidate) ? candidate : null;
    }
    const candidate = `${year}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`;
    return validDate(candidate) ? candidate : null;
  }

  // Named month formats like "24 Dec 2026" or "Dec 24, 2026"
  const parsed = Date.parse(value);
  if (Number.isFinite(parsed)) {
    const d = new Date(parsed);
    const candidate = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    return validDate(candidate) ? candidate : null;
  }

  return null;
}

export function parseSignedAmountToMinor(raw, currency = 'INR') {
  const original = String(raw ?? '').trim();
  if (!original) return null;

  let isNegative = false;
  let cleaned = original;

  // Accounting parentheses (123.45)
  if (/^\(.*\)$/.test(cleaned)) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }
  // Trailing DR/CR markers
  let explicitSign = null;
  const drCr = cleaned.match(/\b(DR|CR)\.?$/i);
  if (drCr) {
    explicitSign = drCr[1].toUpperCase() === 'DR' ? -1 : 1;
    cleaned = cleaned.slice(0, drCr.index).trim();
  }
  if (cleaned.startsWith('-') || cleaned.startsWith('−')) {
    isNegative = true;
    cleaned = cleaned.slice(1).trim();
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1).trim();
  }

  // Strip currency symbols/codes and spaces/commas.
  cleaned = cleaned.replace(/[₹$€£¥₩฿₱₫₺₪₽₴₸₦,\sA-Za-z]/g, '');
  if (!cleaned) return null;

  const absMinor = parseMajorToMinor(cleaned, currency);
  if (absMinor === null || absMinor === 0) return null;
  if (explicitSign !== null) return explicitSign * absMinor;
  return isNegative ? -absMinor : absMinor;
}

function normalizeMerchantForHash(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 48);
}

// Fast deterministic 64-bit-ish hex fingerprint (FNV-1a double hash) — works identically in Node & browsers.
export function fnvHashHex(input) {
  const str = String(input ?? '');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function computeEntryFingerprint({ date, type, amount, currency, merchant, note }) {
  const safeType = type === 'income' || type === 'Income' ? 'income' : 'expense';
  const safeCurr = String(currency || 'INR').trim().toUpperCase();
  const safeAmt = Number.isSafeInteger(amount) ? Math.abs(amount) : 0;
  const labelPart = normalizeMerchantForHash(merchant || note || '');
  const key = `${date}|${safeType}|${safeCurr}|${safeAmt}|${labelPart}`;
  return fnvHashHex(key);
}

export function buildExistingFingerprintSet(entries = [], mainCurrency = 'INR') {
  const set = new Set();
  for (const e of entries) {
    if (!e || !e.date || !Number.isSafeInteger(e.amount)) continue;
    set.add(
      computeEntryFingerprint({
        date: e.date,
        type: e.category === 'Income' || e.type === 'income' ? 'income' : 'expense',
        amount: e.amount,
        currency: e.currency || mainCurrency,
        merchant: e.merchant,
        note: e.note,
      }),
    );
  }
  return set;
}

function normalizeCategoryName(rawCategory, type, knownCategories = []) {
  if (type === 'income') return 'Income';
  const clean = String(rawCategory ?? '').trim();
  if (!clean) return 'Other';
  const knownMatch = knownCategories.find(
    (c) => String(typeof c === 'string' ? c : c.name).toLowerCase() === clean.toLowerCase(),
  );
  if (knownMatch) return typeof knownMatch === 'string' ? knownMatch : knownMatch.name;
  for (const c of ALLOWED_IMPORT_CATEGORIES) {
    if (c !== 'Income' && c.toLowerCase() === clean.toLowerCase()) return c;
  }
  if (/food|grocer|dining|restaurant|cafe|coffee|swiggy|zomato|meal/i.test(clean)) return 'Food';
  if (/bill|util|electric|water|internet|phone|rent|mobile|recharge/i.test(clean)) return 'Bills';
  if (/shop|amazon|flipkart|mall|store|cloth|apparel|retail/i.test(clean)) return 'Shopping';
  if (/travel|uber|ola|flight|train|fuel|petrol|metro|cab|taxi|hotel/i.test(clean)) return 'Travel';
  return 'Other';
}

export function mapCsvRowsToCandidates({
  rows = [],
  mapping = {},
  defaultCurrency = 'INR',
  defaultAccount = 'Savings account',
  existingEntries = [],
  knownCategories = [],
  signConvention = 'signed', // 'signed' (negative = expense, positive = income) | 'expense_positive'
}) {
  const safeDefaultCurr = getCurrencyMeta(defaultCurrency).code;
  const existingSet = buildExistingFingerprintSet(existingEntries, safeDefaultCurr);
  const seenInBatch = new Set();
  const candidates = [];
  let invalidCount = 0;

  rows.forEach((cells, rowIndex) => {
    const get = (idx) => (Number.isInteger(idx) && idx >= 0 ? String(cells[idx] ?? '').trim() : '');
    const date = normalizeDateString(get(mapping.date));
    const rawCurr = get(mapping.currency).toUpperCase();
    const currency = KNOWN_CURRENCIES.has(rawCurr) ? rawCurr : safeDefaultCurr;

    let amountMinor = 0;
    let type = 'expense';

    const debitRaw = get(mapping.debit);
    const creditRaw = get(mapping.credit);
    if (mapping.debit >= 0 || mapping.credit >= 0) {
      const debitVal = debitRaw ? parseSignedAmountToMinor(debitRaw, currency) : null;
      const creditVal = creditRaw ? parseSignedAmountToMinor(creditRaw, currency) : null;
      if (debitVal !== null && debitVal !== 0) {
        amountMinor = Math.abs(debitVal);
        type = 'expense';
      } else if (creditVal !== null && creditVal !== 0) {
        amountMinor = Math.abs(creditVal);
        type = 'income';
      }
    } else {
      const signed = parseSignedAmountToMinor(get(mapping.amount), currency);
      if (signed !== null && signed !== 0) {
        amountMinor = Math.abs(signed);
        const typeCell = get(mapping.type).toLowerCase();
        if (/income|credit|\bcr\b|deposit|refund|salary/.test(typeCell)) {
          type = 'income';
        } else if (/expense|debit|\bdr\b|spent|charge|payment/.test(typeCell)) {
          type = 'expense';
        } else if (signConvention === 'expense_positive') {
          type = signed < 0 ? 'income' : 'expense';
        } else {
          type = signed > 0 ? 'income' : 'expense';
        }
      }
    }

    if (!date || amountMinor <= 0) {
      invalidCount++;
      return;
    }

    const merchant = get(mapping.merchant).slice(0, 80);
    const note = (get(mapping.note) || merchant).slice(0, 140);
    const account = get(mapping.account) || defaultAccount;
    const category = normalizeCategoryName(get(mapping.category), type, knownCategories);

    const hash = computeEntryFingerprint({ date, type, amount: amountMinor, currency, merchant, note });
    const isDuplicateExisting = existingSet.has(hash);
    const isDuplicateInFile = !isDuplicateExisting && seenInBatch.has(hash);
    seenInBatch.add(hash);

    const draft = createEntryDraft({
      type,
      amountMinor,
      currency,
      date,
      localMinute: 12 * 60,
      merchant,
      category,
      account,
      note,
      source: 'import',
    });

    candidates.push({
      key: `csv-${rowIndex}-${hash.slice(0, 6)}`,
      rowIndex,
      hash,
      duplicate: isDuplicateExisting || isDuplicateInFile,
      duplicateReason: isDuplicateExisting ? 'Already in ledger' : isDuplicateInFile ? 'Duplicate row' : '',
      selected: !isDuplicateExisting && !isDuplicateInFile,
      draft,
    });
  });

  const duplicateCount = candidates.filter((c) => c.duplicate).length;
  return {
    candidates,
    invalidCount,
    duplicateCount,
    freshCount: candidates.length - duplicateCount,
  };
}

export function normalizeStatementTransactions(
  rawTransactions = [],
  { defaultCurrency = 'INR', defaultAccount = 'Savings account', today, existingEntries = [], knownCategories = [] } = {},
) {
  const safeDefaultCurr = getCurrencyMeta(defaultCurrency).code;
  const existingSet = buildExistingFingerprintSet(existingEntries, safeDefaultCurr);
  const seenInBatch = new Set();
  const candidates = [];

  for (let i = 0; i < Math.min(rawTransactions.length, 250); i++) {
    const tx = rawTransactions[i] || {};
    const date = normalizeDateString(tx.date) || (today && validDate(today) ? today : null);
    const rawCurr = String(tx.currency || '').trim().toUpperCase();
    const currency = KNOWN_CURRENCIES.has(rawCurr) ? rawCurr : safeDefaultCurr;

    let amountMinor =
      typeof tx.amountMinor === 'number' && Number.isFinite(tx.amountMinor)
        ? Math.round(Math.abs(tx.amountMinor))
        : 0;
    if (amountMinor === 0 && tx.amount !== undefined && tx.amount !== null && tx.amount !== '') {
      const parsed = parseSignedAmountToMinor(tx.amount, currency);
      if (parsed !== null) amountMinor = Math.abs(parsed);
    }
    if (!date || amountMinor <= 0) continue;

    const type = tx.type === 'income' || String(tx.category || '').toLowerCase() === 'income' ? 'income' : 'expense';
    const merchant = String(tx.merchant || tx.description || '').trim().slice(0, 80);
    const note = String(tx.note || merchant || 'Statement import').trim().slice(0, 140);
    const category = normalizeCategoryName(tx.category, type, knownCategories);

    const hash = computeEntryFingerprint({ date, type, amount: amountMinor, currency, merchant, note });
    const isDuplicateExisting = existingSet.has(hash);
    const isDuplicateInFile = !isDuplicateExisting && seenInBatch.has(hash);
    seenInBatch.add(hash);

    const draft = createEntryDraft({
      type,
      amountMinor,
      currency,
      date,
      localMinute: 12 * 60,
      merchant,
      category,
      account: defaultAccount,
      note,
      source: 'bank',
    });

    candidates.push({
      key: `pdf-${i}-${hash.slice(0, 6)}`,
      rowIndex: i,
      hash,
      duplicate: isDuplicateExisting || isDuplicateInFile,
      duplicateReason: isDuplicateExisting ? 'Already in ledger' : isDuplicateInFile ? 'Duplicate row' : '',
      selected: !isDuplicateExisting && !isDuplicateInFile,
      draft,
    });
  }

  const duplicateCount = candidates.filter((c) => c.duplicate).length;
  return {
    candidates,
    duplicateCount,
    freshCount: candidates.length - duplicateCount,
  };
}

export async function parseStatementPdfViaApi({ pdfBase64, today, defaultCurrency = 'INR' }) {
  try {
    const res = await fetch('/api/parse-statement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfBase64, today, defaultCurrency }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        transactions: [],
        statementSummary: '',
        error: payload.error || 'Could not parse PDF statement right now.',
      };
    }
    return {
      ok: true,
      transactions: Array.isArray(payload.transactions) ? payload.transactions : [],
      statementSummary: String(payload.statementSummary || '').trim(),
      error: '',
    };
  } catch {
    return {
      ok: false,
      transactions: [],
      statementSummary: '',
      error: 'Offline or server unreachable. Try CSV import instead.',
    };
  }
}

export function buildEntriesCsv(entries = [], mainCurrency = 'INR') {
  const headers = [
    'date',
    'time_minute',
    'type',
    'amount',
    'currency',
    'amount_main',
    'main_currency',
    'fx_rate',
    'category',
    'merchant',
    'account',
    'note',
    'tags',
    'source',
    'id',
  ];
  const lines = [headers.join(',')];
  const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? 0) - (a.time ?? 0));

  for (const e of sorted) {
    const curr = (e.currency || mainCurrency).toUpperCase();
    const meta = getCurrencyMeta(curr);
    const mainMeta = getCurrencyMeta(mainCurrency);
    const divisor = 10 ** meta.minorUnits;
    const mainDivisor = 10 ** mainMeta.minorUnits;
    const isIncome = e.category === 'Income' || e.type === 'income';
    const majorAmt = ((e.amount || 0) / divisor).toFixed(meta.minorUnits);
    const majorMain = (((e.mainAmount ?? e.amount) || 0) / mainDivisor).toFixed(mainMeta.minorUnits);

    const row = [
      escapeCsvCell(e.date),
      escapeCsvCell(Number.isInteger(e.time) ? e.time : 0),
      escapeCsvCell(isIncome ? 'income' : 'expense'),
      escapeCsvCell(majorAmt),
      escapeCsvCell(curr),
      escapeCsvCell(majorMain),
      escapeCsvCell(mainCurrency.toUpperCase()),
      escapeCsvCell(e.fxRate || '1'),
      escapeCsvCell(e.category || (isIncome ? 'Income' : 'Other'), { neutralizeFormula: true }),
      escapeCsvCell(e.merchant || '', { neutralizeFormula: true }),
      escapeCsvCell(e.account || '', { neutralizeFormula: true }),
      escapeCsvCell(e.note || '', { neutralizeFormula: true }),
      escapeCsvCell(Array.isArray(e.tags) ? e.tags.join('; ') : '', { neutralizeFormula: true }),
      escapeCsvCell(e.source || 'typed'),
      escapeCsvCell(e.id || ''),
    ];
    lines.push(row.join(','));
  }

  return lines.join('\r\n');
}

export function buildLedgerBackupJson(profile, { exportedAt = new Date().toISOString() } = {}) {
  const payload = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    ledger: {
      name: profile.name,
      currency: (profile.currency || 'INR').toUpperCase(),
      opening: Number.isSafeInteger(profile.opening) ? profile.opening : 0,
      limits: Array.isArray(profile.limits) ? profile.limits : defaultCategories.map(() => 0),
      dismissed: profile.dismissed ?? null,
      budgetConfig: profile.budgetConfig ?? null,
      accounts: profile.accounts || [],
      categories: profile.categories || [],
      merchants: profile.merchants || [],
      tags: profile.tags || [],
      entries: profile.entries || [],
      transfers: profile.transfers || [],
      bills: profile.bills || [],
      recurringRules: profile.recurringRules || [],
      people: profile.people || [],
      debts: profile.debts || [],
      installmentPlans: profile.installmentPlans || [],
      installmentPayments: profile.installmentPayments || [],
      goal: profile.goal ?? null,
    },
  };
  return JSON.stringify(payload, null, 2);
}

export function validateBackupJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText ?? ''));
  } catch {
    return { ok: false, error: 'File is not valid JSON.', ledger: null, summary: null };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup must be a JSON object.', ledger: null, summary: null };
  }

  const ledger = parsed.format === BACKUP_FORMAT && parsed.ledger ? parsed.ledger : parsed;
  if (!ledger || typeof ledger !== 'object') {
    return { ok: false, error: 'Backup is missing ledger data.', ledger: null, summary: null };
  }
  if (!Array.isArray(ledger.entries)) {
    return { ok: false, error: 'Backup must contain an entries list.', ledger: null, summary: null };
  }

  const currency = KNOWN_CURRENCIES.has(String(ledger.currency || '').toUpperCase())
    ? String(ledger.currency).toUpperCase()
    : 'INR';

  const cleanEntries = [];
  for (const e of ledger.entries) {
    if (!e || typeof e !== 'object') continue;
    if (!validDate(e.date)) {
      return { ok: false, error: `Invalid entry date in backup: "${String(e.date)}"`, ledger: null, summary: null };
    }
    if (!Number.isSafeInteger(e.amount) || e.amount < 0) {
      return { ok: false, error: 'Backup contains a non-integer or negative amount.', ledger: null, summary: null };
    }
    const eCurr = KNOWN_CURRENCIES.has(String(e.currency || '').toUpperCase())
      ? String(e.currency).toUpperCase()
      : currency;
    const eSource = entrySources.includes(e.source) ? e.source : 'import';
    const isIncome = e.category === 'Income' || e.type === 'income';
    const time = Number.isInteger(e.time) && e.time >= 0 && e.time <= 1439 ? e.time : 720;
    cleanEntries.push({
      ...e,
      amount: e.amount,
      currency: eCurr,
      mainAmount: Number.isSafeInteger(e.mainAmount) ? e.mainAmount : e.amount,
      type: isIncome ? 'income' : 'expense',
      category: isIncome ? 'Income' : String(e.category || 'Other').slice(0, 60),
      source: eSource,
      time,
      note: String(e.note || '').slice(0, 240),
      merchant: e.merchant ? String(e.merchant).slice(0, 100) : undefined,
      feeMinor: Number.isSafeInteger(e.feeMinor) && e.feeMinor >= 0 ? e.feeMinor : 0,
    });
  }

  const limits =
    Array.isArray(ledger.limits) && ledger.limits.length === defaultCategories.length
      ? ledger.limits.map((v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0))
      : defaultCategories.map(() => 0);

  const normalized = {
    name: String(ledger.name || 'Restored Ledger').trim().slice(0, 60) || 'Restored Ledger',
    currency,
    opening: Number.isSafeInteger(ledger.opening) ? ledger.opening : 0,
    limits,
    dismissed: typeof ledger.dismissed === 'string' ? ledger.dismissed : null,
    budgetConfig: ledger.budgetConfig && typeof ledger.budgetConfig === 'object' ? ledger.budgetConfig : null,
    accounts: Array.isArray(ledger.accounts) ? ledger.accounts : [],
    categories: Array.isArray(ledger.categories) ? ledger.categories : [],
    merchants: Array.isArray(ledger.merchants) ? ledger.merchants : [],
    tags: Array.isArray(ledger.tags) ? ledger.tags : [],
    entries: cleanEntries,
    transfers: Array.isArray(ledger.transfers) ? ledger.transfers : [],
    bills: Array.isArray(ledger.bills) ? ledger.bills : [],
    recurringRules: Array.isArray(ledger.recurringRules) ? ledger.recurringRules : [],
    people: Array.isArray(ledger.people) ? ledger.people : [],
    debts: Array.isArray(ledger.debts) ? ledger.debts : [],
    installmentPlans: Array.isArray(ledger.installmentPlans) ? ledger.installmentPlans : [],
    installmentPayments: Array.isArray(ledger.installmentPayments) ? ledger.installmentPayments : [],
    goal: ledger.goal && typeof ledger.goal === 'object' ? ledger.goal : null,
  };

  return {
    ok: true,
    error: '',
    ledger: normalized,
    summary: {
      name: normalized.name,
      currency: normalized.currency,
      entries: normalized.entries.length,
      accounts: normalized.accounts.length,
      transfers: normalized.transfers.length,
      recurringRules: normalized.recurringRules.length,
      debts: normalized.debts.length,
      hasGoal: !!normalized.goal,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
    },
  };
}

export function candidatesToEntries(candidates = [], { makeId, mainCurrency = 'INR', nowMs = Date.now() }) {
  return candidates
    .filter((c) => c.selected)
    .map((c) =>
      draftToEntry(c.draft, {
        id: makeId(),
        mainCurrency,
        nowMs,
      }),
    );
}
