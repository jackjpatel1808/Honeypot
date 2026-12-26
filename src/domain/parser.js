import { dateKey, paise, shift, validDate } from '../money.js';
import { computeSplitShare, createEntryDraft } from './entryDraft.js';

const CURRENCY_PATTERNS = [
  { code: 'INR', regex: /(?:₹|\brs\.?\b|\binr\b)/i },
  { code: 'CAD', regex: /(?:ca\$|\bcad\b)/i },
  { code: 'AUD', regex: /(?:a\$|\baud\b)/i },
  { code: 'SGD', regex: /(?:s\$|\bsgd\b)/i },
  { code: 'USD', regex: /(?:\$|\busd\b)/i },
  { code: 'EUR', regex: /(?:€|\beur\b)/i },
  { code: 'GBP', regex: /(?:£|\bgbp\b)/i },
  { code: 'JPY', regex: /(?:¥|\bjpy\b)/i },
  { code: 'AED', regex: /\baed\b/i },
];

const INCOME_KEYWORDS = new Set([
  'income',
  'salary',
  'paycheck',
  'payroll',
  'freelance',
  'bonus',
  'refund',
  'dividend',
  'cashback',
  'received',
  'earned',
  'stipend',
  'payout',
]);

const REPEAT_PATTERNS = [
  { value: 'daily', regex: /\b(daily|every\s+day)\b/i },
  { value: 'weekly', regex: /\b(weekly|every\s+week)\b/i },
  { value: 'monthly', regex: /\b(monthly|every\s+month)\b/i },
  { value: 'yearly', regex: /\b(yearly|annual(?:ly)?|every\s+year)\b/i },
];

const WEEKDAYS = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const MONTHS = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const CATEGORY_RULES = [
  {
    category: 'Food',
    keywords: [
      'coffee',
      'cafe',
      'starbucks',
      'tokai',
      'tea',
      'chai',
      'lunch',
      'dinner',
      'breakfast',
      'brunch',
      'food',
      'meal',
      'restaurant',
      'pizza',
      'burger',
      'sushi',
      'swiggy',
      'zomato',
      'snack',
      'bakery',
      'ice cream',
    ],
  },
  {
    category: 'Travel',
    keywords: [
      'uber',
      'ola',
      'lyft',
      'rapido',
      'cab',
      'taxi',
      'auto',
      'metro',
      'bus',
      'train',
      'flight',
      'airline',
      'ticket',
      'fuel',
      'petrol',
      'diesel',
      'gas',
      'parking',
      'toll',
      'hotel',
    ],
  },
  {
    category: 'Bills',
    keywords: [
      'netflix',
      'spotify',
      'youtube',
      'prime',
      'icloud',
      'electricity',
      'water',
      'internet',
      'wifi',
      'broadband',
      'phone',
      'mobile',
      'recharge',
      'rent',
      'bill',
      'utilities',
      'insurance',
      'emi',
      'subscription',
    ],
  },
  {
    category: 'Shopping',
    keywords: [
      'amazon',
      'flipkart',
      'myntra',
      'zara',
      'nike',
      'apple',
      'groceries',
      'grocery',
      'mart',
      'supermarket',
      'zepto',
      'blinkit',
      'instamart',
      'clothes',
      'clothing',
      'shoes',
      'gift',
      'gifts',
      'shopping',
    ],
  },
];

const STOP_WORDS = new Set([
  'at',
  'for',
  'from',
  'on',
  'in',
  'of',
  'to',
  'by',
  'paid',
  'spent',
  'bought',
  'got',
  'income',
  'expense',
]);

function titleCase(text) {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
}

function parseAmountMinor(raw, currency) {
  const cleaned = raw.replaceAll(',', '').trim().toLowerCase();
  if (cleaned.endsWith('k')) {
    const numStr = cleaned.slice(0, -1);
    if (!/^\d{1,7}(\.\d{1,3})?$/.test(numStr)) return null;
    const [whole, frac = ''] = numStr.split('.');
    const multiplier = currency === 'JPY' ? 1000 : 100000;
    const scale = Math.pow(10, frac.length);
    return Math.round((Number(whole) * scale + Number(frac || 0)) * (multiplier / scale));
  }
  if (currency === 'JPY') {
    if (!/^\d{1,10}$/.test(cleaned)) return null;
    return Number(cleaned);
  }
  return paise(cleaned);
}

function extractDate(text, today) {
  let working = text;
  let matched = false;
  let date = today;

  // ISO date YYYY-MM-DD
  const iso = working.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso && validDate(iso[1])) {
    date = iso[1];
    working = working.replace(iso[0], ' ');
    return { date, text: working, matched: true };
  }

  // DD/MM or DD/MM/YYYY
  const slash = working.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (slash) {
    const day = Number(slash[1]);
    const month = Number(slash[2]);
    let year = slash[3] ? Number(slash[3]) : Number(today.slice(0, 4));
    if (year < 100) year += 2000;
    const candidate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (validDate(candidate)) {
      date = candidate;
      working = working.replace(slash[0], ' ');
      return { date, text: working, matched: true };
    }
  }

  // "N days ago"
  const daysAgo = working.match(/\b(\d{1,3})\s+days?\s+ago\b/i);
  if (daysAgo) {
    date = shift(today, -Number(daysAgo[1]));
    working = working.replace(daysAgo[0], ' ');
    return { date, text: working, matched: true };
  }

  // "yesterday" / "today"
  const rel = working.match(/\b(yesterday|today)\b/i);
  if (rel) {
    date = rel[1].toLowerCase() === 'yesterday' ? shift(today, -1) : today;
    working = working.replace(rel[0], ' ');
    return { date, text: working, matched: true };
  }

  // "15 dec" or "dec 15"
  const monthNames = Object.keys(MONTHS).join('|');
  const dmy = working.match(new RegExp(`\\b(\\d{1,2})\\s+(${monthNames})(?:\\s+(\\d{4}))?\\b`, 'i'));
  if (dmy) {
    const day = Number(dmy[1]);
    const month = MONTHS[dmy[2].toLowerCase()];
    const year = dmy[3] ? Number(dmy[3]) : Number(today.slice(0, 4));
    const candidate = dateKey(new Date(year, month, day, 12, 0, 0));
    if (validDate(candidate)) {
      date = candidate;
      working = working.replace(dmy[0], ' ');
      return { date, text: working, matched: true };
    }
  }
  const mdy = working.match(new RegExp(`\\b(${monthNames})\\s+(\\d{1,2})(?:\\s+(\\d{4}))?\\b`, 'i'));
  if (mdy) {
    const month = MONTHS[mdy[1].toLowerCase()];
    const day = Number(mdy[2]);
    const year = mdy[3] ? Number(mdy[3]) : Number(today.slice(0, 4));
    const candidate = dateKey(new Date(year, month, day, 12, 0, 0));
    if (validDate(candidate)) {
      date = candidate;
      working = working.replace(mdy[0], ' ');
      return { date, text: working, matched: true };
    }
  }

  // "last monday" / "monday"
  const dayNames = Object.keys(WEEKDAYS).join('|');
  const wd = working.match(new RegExp(`\\b(?:last\\s+)?(${dayNames})\\b`, 'i'));
  if (wd) {
    const targetDay = WEEKDAYS[wd[1].toLowerCase()];
    const todayDate = new Date(today + 'T12:00:00');
    const currentDay = todayDate.getDay();
    let diff = currentDay - targetDay;
    if (diff <= 0) diff += 7;
    date = shift(today, -diff);
    working = working.replace(wd[0], ' ');
    matched = true;
  }

  return { date, text: working, matched };
}

function extractCurrency(text, defaultCurrency) {
  for (const { code, regex } of CURRENCY_PATTERNS) {
    if (regex.test(text)) {
      return {
        currency: code,
        text: text.replace(regex, ' '),
        matched: true,
      };
    }
  }
  return { currency: defaultCurrency, text, matched: false };
}

function extractRepeat(text) {
  for (const { value, regex } of REPEAT_PATTERNS) {
    if (regex.test(text)) {
      return {
        repeat: value,
        text: text.replace(regex, ' '),
        matched: true,
      };
    }
  }
  return { repeat: 'none', text, matched: false };
}

function extractSplit(text) {
  let match = text.match(/\b(?:split|50\/50)\s+(?:with|between)\s+(\d{1,2})\s*(?:people|friends|ways)?\b/i);
  if (match) {
    const peopleCount = Math.max(2, Number(match[1]));
    return {
      split: { mode: 'even', peopleCount, personName: '' },
      text: text.replace(match[0], ' '),
    };
  }
  match = text.match(/\bsplit\s+(\d{1,2})\s*(?:ways|people|friends)\b/i);
  if (match) {
    const peopleCount = Math.max(2, Number(match[1]));
    return {
      split: { mode: 'even', peopleCount, personName: '' },
      text: text.replace(match[0], ' '),
    };
  }
  match = text.match(/\b(?:split|50\/50)\s+with\s+([A-Za-z][A-Za-z' -]{0,24}?)(?=\s+(?:on|at|for|from|yesterday|today|daily|weekly|monthly|yearly|income|last)\b|$)/i);
  if (match) {
    const names = match[1]
      .trim()
      .split(/\s*(?:,|&|\band\b)\s*/i)
      .filter(Boolean);
    return {
      split: {
        mode: 'even',
        peopleCount: Math.max(2, names.length + 1),
        personName: names.map(titleCase).join(', '),
      },
      text: text.replace(match[0], ' '),
    };
  }
  if (/\bsplit\b/i.test(text) || /\b50\/50\b/i.test(text)) {
    return {
      split: { mode: 'even', peopleCount: 2, personName: '' },
      text: text.replace(/\b(split|50\/50)\b/i, ' '),
    };
  }
  return { split: null, text };
}

function inferCategory(merchant, rawText, type, merchants = []) {
  if (type === 'income') return 'Income';
  const merchantLower = merchant.toLowerCase();
  const known = merchants.find((m) => m.name.toLowerCase() === merchantLower);
  if (known?.lastCategory) return known.lastCategory;

  const haystack = `${merchant} ${rawText}`.toLowerCase();
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return rule.category;
    }
  }
  return 'Other';
}

export function parseOneSentence(input, options = {}) {
  const {
    today = dateKey(new Date()),
    defaultCurrency = 'INR',
    defaultAccount = 'Savings account',
    merchants = [],
    source = 'typed',
  } = options;

  const raw = String(input ?? '').trim();
  if (!raw) {
    return {
      draft: createEntryDraft({ date: today, currency: defaultCurrency, account: defaultAccount, source }),
      confidence: 0,
      needsAiFallback: true,
      reasons: ['Empty input'],
      totalMinor: 0,
    };
  }

  let working = raw;
  const currencyResult = extractCurrency(working, defaultCurrency);
  working = currencyResult.text;

  const repeatResult = extractRepeat(working);
  working = repeatResult.text;

  const splitResult = extractSplit(working);
  working = splitResult.text;

  const dateResult = extractDate(working, today);
  working = dateResult.text;

  // Detect income keywords across original text.
  const wordsLower = raw.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const isIncome = wordsLower.some((w) => INCOME_KEYWORDS.has(w));
  const type = isIncome ? 'income' : 'expense';

  // Extract first plausible amount token (e.g. "3.50", "1,200", "1,25,000", "2.5k").
  const amountRegex = /(?:^|\s)(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d{1,10}(?:\.\d{1,2})?|\d{1,7}(?:\.\d{1,3})?k)(?=\s|$)/i;
  const amountMatch = working.match(amountRegex);
  const rawTotalMinor = amountMatch
    ? parseAmountMinor(amountMatch[1], currencyResult.currency)
    : null;
  if (amountMatch) {
    working = working.replace(amountMatch[0], ' ');
  }

  // Clean leftover words into merchant name.
  const cleanedWords = working
    .replace(/[^\p{L}\p{N}\s'&-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP_WORDS.has(w.toLowerCase()) && !INCOME_KEYWORDS.has(w.toLowerCase()));

  let merchant = titleCase(cleanedWords.join(' '));
  if (!merchant && isIncome) {
    const matchedIncome = wordsLower.find((w) => INCOME_KEYWORDS.has(w));
    if (matchedIncome && matchedIncome !== 'income') {
      merchant = titleCase(matchedIncome);
    }
  }

  const totalMinor = rawTotalMinor && rawTotalMinor > 0 ? rawTotalMinor : 0;
  let amountMinor = totalMinor;
  let splitInfo = null;
  if (splitResult.split && totalMinor > 0) {
    const share = computeSplitShare(totalMinor, splitResult.split.peopleCount);
    amountMinor = share.yourShareMinor;
    splitInfo = {
      mode: 'even',
      peopleCount: share.count,
      personName: splitResult.split.personName,
      totalMinor,
      yourShareMinor: share.yourShareMinor,
      otherShareMinor: share.otherShareMinor,
    };
  }

  const category = inferCategory(merchant, raw, type, merchants);
  const knownMerchant = merchants.find((m) => m.name.toLowerCase() === merchant.toLowerCase());
  const account = knownMerchant?.lastAccount || defaultAccount;

  // Score confidence deterministically.
  const reasons = [];
  let confidence = 0;
  if (totalMinor > 0) confidence += 0.45;
  else reasons.push('No amount detected');

  if (merchant) confidence += 0.25;
  else reasons.push('No merchant detected');

  if (category !== 'Other' || isIncome) confidence += 0.15;
  else reasons.push('Category uncertain');

  if (dateResult.matched) confidence += 0.05;
  if (currencyResult.matched) confidence += 0.05;
  if (repeatResult.matched || splitInfo || isIncome) confidence += 0.05;

  confidence = Math.min(1, Number(confidence.toFixed(2)));
  const needsAiFallback = confidence < 0.7 || totalMinor === 0;

  const draft = createEntryDraft({
    type,
    amountMinor,
    currency: currencyResult.currency,
    date: dateResult.date,
    merchant,
    category,
    account,
    note: merchant,
    splitInfo,
    repeat: repeatResult.repeat,
    source,
  });

  return {
    draft,
    confidence,
    needsAiFallback,
    reasons,
    totalMinor,
  };
}

export async function parseWithAiFallback(input, options = {}) {
  const local = parseOneSentence(input, options);
  if (!local.needsAiFallback) {
    return { ...local, provider: 'offline' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ...local, provider: 'offline', aiError: 'Offline — using local parser.' };
  }

  const response = await fetch('/api/parse-entry', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: String(input ?? ''),
      today: options.today || dateKey(new Date()),
      defaultCurrency: options.defaultCurrency || 'INR',
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `AI parser request failed (${response.status})`);
  }

  const amountMinor = Number.isSafeInteger(payload.amountMinor)
    ? payload.amountMinor
    : local.draft.amountMinor;
  const splitPeople = Number.isInteger(payload.splitPeople) && payload.splitPeople >= 2 ? payload.splitPeople : null;
  let finalAmountMinor = amountMinor;
  let splitInfo = local.draft.splitInfo;
  if (splitPeople && amountMinor > 0) {
    const share = computeSplitShare(amountMinor, splitPeople);
    finalAmountMinor = share.yourShareMinor;
    splitInfo = {
      mode: 'even',
      peopleCount: share.count,
      personName: payload.splitWith || '',
      totalMinor: amountMinor,
      yourShareMinor: share.yourShareMinor,
      otherShareMinor: share.otherShareMinor,
    };
  }

  const draft = createEntryDraft({
    type: payload.type === 'income' ? 'income' : 'expense',
    amountMinor: finalAmountMinor,
    currency: payload.currency || local.draft.currency,
    date: validDate(payload.date) ? payload.date : local.draft.date,
    merchant: payload.merchant || local.draft.merchant,
    category: payload.category || local.draft.category,
    account: local.draft.account,
    note: payload.merchant || local.draft.note,
    splitInfo,
    repeat: payload.repeat || local.draft.repeat,
    source: options.source || 'typed',
  });

  return {
    draft,
    confidence: 0.9,
    needsAiFallback: false,
    reasons: [],
    totalMinor: amountMinor,
    provider: 'ai',
  };
}
