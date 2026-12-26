import { getUpcomingCharges } from './recurring.js';

export const WIDGET_CATALOG = [
  {
    id: 'safe_to_spend',
    title: 'Safe to spend',
    description: 'Remaining budget & days left this month',
    icon: 'Forecast',
  },
  {
    id: 'quick_add',
    title: 'Quick add',
    description: 'One-tap expense, voice & receipt shortcuts',
    icon: 'Spark',
  },
  {
    id: 'upcoming_bills',
    title: 'Upcoming bills',
    description: 'Next bills & paychecks due soon',
    icon: 'Bell',
  },
  {
    id: 'goal_progress',
    title: 'Goal progress',
    description: 'Savings target and next planned move',
    icon: 'Goal',
  },
];

const VALID_WIDGET_IDS = new Set(WIDGET_CATALOG.map((w) => w.id));
const VALID_AUTO_LOCK = new Set([0, 1, 5, 15]);
const VALID_WEEK_START = new Set(['sun', 'mon']);

export const DEFAULT_LOCK_CONFIG = {
  enabled: false,
  length: 4,
  salt: '',
  hash: '',
  iterations: 100000,
};

export const DEFAULT_SETTINGS = {
  hideAmounts: false,
  autoLockMinutes: 0,
  weekStart: 'sun',
  haptics: true,
  showWidgetsOnHome: true,
  widgets: WIDGET_CATALOG.map((w) => ({ id: w.id, enabled: true })),
  lock: { ...DEFAULT_LOCK_CONFIG },
};

export function normalizeSettings(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const rawWidgets = Array.isArray(input.widgets) ? input.widgets : [];
  const seen = new Set();
  const widgets = [];

  for (const w of rawWidgets) {
    if (!w || typeof w !== 'object') continue;
    const id = String(w.id || '');
    if (!VALID_WIDGET_IDS.has(id) || seen.has(id)) continue;
    seen.add(id);
    widgets.push({ id, enabled: w.enabled !== false });
  }
  for (const def of WIDGET_CATALOG) {
    if (!seen.has(def.id)) {
      widgets.push({ id: def.id, enabled: true });
    }
  }

  const rawLock = input.lock && typeof input.lock === 'object' ? input.lock : {};
  const lockEnabled =
    rawLock.enabled === true &&
    typeof rawLock.salt === 'string' &&
    rawLock.salt.length >= 16 &&
    typeof rawLock.hash === 'string' &&
    rawLock.hash.length >= 32;
  const lockLength = rawLock.length === 6 ? 6 : 4;
  const iterations =
    Number.isInteger(rawLock.iterations) && rawLock.iterations >= 50000 && rawLock.iterations <= 500000
      ? rawLock.iterations
      : 100000;

  return {
    hideAmounts: input.hideAmounts === true,
    autoLockMinutes: VALID_AUTO_LOCK.has(input.autoLockMinutes) ? input.autoLockMinutes : 0,
    weekStart: VALID_WEEK_START.has(input.weekStart) ? input.weekStart : 'sun',
    haptics: input.haptics !== false,
    showWidgetsOnHome: input.showWidgetsOnHome !== false,
    widgets,
    lock: lockEnabled
      ? {
          enabled: true,
          length: lockLength,
          salt: rawLock.salt,
          hash: rawLock.hash,
          iterations,
        }
      : { ...DEFAULT_LOCK_CONFIG },
  };
}

export function reorderWidgets(widgets = [], fromIndex, toIndex) {
  const list = [...widgets];
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return list;
  }
  const [moved] = list.splice(fromIndex, 1);
  list.splice(toIndex, 0, moved);
  return list;
}

export function maskAmountText(text, hideAmounts = false) {
  if (!hideAmounts) return String(text ?? '');
  return '••••';
}

export function computeLockCooldownMs(failedAttempts = 0) {
  const n = Math.max(0, Math.floor(failedAttempts));
  if (n < 5) return 0;
  // 30s at 5, doubles each extra failure, capped at 5 minutes.
  return Math.min(5 * 60 * 1000, 30 * 1000 * 2 ** (n - 5));
}

export function isValidPasscode(pin) {
  return /^\d{4}$|^\d{6}$/.test(String(pin ?? ''));
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const clean = String(hex ?? '');
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualHex(a, b) {
  const strA = String(a ?? '');
  const strB = String(b ?? '');
  if (strA.length !== strB.length || strA.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePbkdf2Hex(pin, saltBytes, iterations = 100000) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Secure Web Crypto API is unavailable in this browser.');
  }
  const enc = new TextEncoder();
  const baseKey = await subtle.importKey('raw', enc.encode(String(pin)), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    baseKey,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function createPasscodeLock(pin) {
  const clean = String(pin ?? '');
  if (!isValidPasscode(clean)) {
    throw new Error('Passcode must be 4 or 6 digits.');
  }
  const saltBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(saltBytes);
  const iterations = 100000;
  const hash = await derivePbkdf2Hex(clean, saltBytes, iterations);
  return {
    enabled: true,
    length: clean.length,
    salt: bytesToHex(saltBytes),
    hash,
    iterations,
  };
}

export async function verifyPasscodeLock(pin, lockConfig) {
  if (!lockConfig?.enabled || !lockConfig.salt || !lockConfig.hash) return false;
  const clean = String(pin ?? '');
  if (!/^\d+$/.test(clean)) return false;
  try {
    const saltBytes = hexToBytes(lockConfig.salt);
    const candidate = await derivePbkdf2Hex(clean, saltBytes, lockConfig.iterations || 100000);
    return timingSafeEqualHex(candidate, lockConfig.hash);
  } catch {
    return false;
  }
}

export function buildWidgetSnapshots({ profile, summary, today }) {
  const safeMinor = summary?.safe ?? 0;
  const budgetMinor = summary?.budget ?? 0;
  const spentMinor = summary?.spent ?? 0;
  const daysLeft = Math.max(0, summary?.days ?? 0);
  const dailyAllowance = daysLeft > 0 ? Math.max(0, Math.floor(safeMinor / daysLeft)) : 0;

  const upcomingRes = getUpcomingCharges(
    [...(profile?.bills || []), ...(profile?.recurringRules || [])],
    today,
    1,
    profile?.entries || [],
  );
  const nextBills = upcomingRes.items.slice(0, 3).map((item) => ({
    key: item.key,
    name: item.name,
    date: item.date,
    amount: item.amount,
    currency: item.currency || profile?.currency || 'INR',
    income: !!item.income,
  }));

  const goal = profile?.goal || null;
  const goalSaved = summary?.saved ?? 0;
  const goalTarget = goal?.target ?? 0;
  const goalPercent = goalTarget > 0 ? Math.min(100, Math.round((goalSaved / goalTarget) * 100)) : 0;

  return {
    safe_to_spend: {
      safeMinor,
      budgetMinor,
      spentMinor,
      daysLeft,
      dailyAllowance,
      percentUsed: budgetMinor > 0 ? Math.min(100, Math.round((spentMinor / budgetMinor) * 100)) : 0,
    },
    quick_add: {
      actions: [
        { id: 'expense', label: 'Expense', icon: 'Expense', route: '/entry' },
        { id: 'voice', label: 'Voice', icon: 'Mic', route: '/entry?voice=1' },
        { id: 'scan', label: 'Scan', icon: 'Scan', route: '/entry?scan=1' },
        { id: 'data', label: 'Data', icon: 'Upload', route: '/data' },
      ],
    },
    upcoming_bills: {
      count: nextBills.length,
      items: nextBills,
    },
    goal_progress: goal
      ? {
          hasGoal: true,
          name: goal.name,
          savedMinor: goalSaved,
          targetMinor: goalTarget,
          percent: goalPercent,
          nextDate: goal.next || null,
          currency: goal.currency || profile?.currency || 'INR',
        }
      : {
          hasGoal: false,
          name: '',
          savedMinor: 0,
          targetMinor: 0,
          percent: 0,
          nextDate: null,
          currency: profile?.currency || 'INR',
        },
  };
}
