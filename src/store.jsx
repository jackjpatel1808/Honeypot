import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { autoSave, dateKey, stats } from './money';
import { loadBook, saveBook, getAppMeta, setAppMeta } from './data/database';
import { prepareProfile } from './data/repository';
import { draftToEntry, formatAmount, upsertMerchantMemory } from './domain/entryDraft';
import {
  buildAdjustmentEntry,
  createTransferRecord,
  mergeCategoryInState,
  reorderItems,
} from './domain/ledger';
import { DEFAULT_BUDGET_CONFIG } from './domain/budgets';
import {
  findMatchingSubscription,
  getCatchUpEntries,
  settleSubscriptionWithEntry,
} from './domain/recurring';
import {
  buildSplitDebtForEntry,
  generateInstallmentSchedule,
  settleDebtRecord,
} from './domain/obligations';
import {
  buildFxCacheUpdate,
  convertMinorAmount,
  reconcileEstimatedEntries,
  resolveRateForEntry,
} from './domain/currency';
import {
  buildExistingFingerprintSet,
  computeEntryFingerprint,
} from './domain/dataTransfer';
import {
  DEFAULT_LOCK_CONFIG,
  DEFAULT_SETTINGS,
  computeLockCooldownMs,
  createPasscodeLock,
  normalizeSettings,
  verifyPasscodeLock,
} from './domain/settings';
import { randomUUID } from './uuid';

const SETTINGS_META_KEY = 'honeypot_settings_v1';
const UNDO_WINDOW_MS = 5000;
const Store = createContext(null);
export const useBook = () => useContext(Store);

function applySavings(book, now) {
  const active = book?.active;
  const profile = book?.profiles[active];
  if (!profile || profile.demo) return book;
  const updated = autoSave(profile, now);
  return updated === profile
    ? book
    : { ...book, profiles: { ...book.profiles, [active]: updated } };
}

function applyRecurringCatchUp(book, now) {
  const active = book?.active;
  const profile = book?.profiles[active];
  if (!profile || !profile.recurringRules?.length) return book;
  const cutoff = profile.demo ? '2026-12-24' : now;
  const missed = getCatchUpEntries(profile.recurringRules, profile.entries || [], cutoff, randomUUID);
  if (!missed.length) return book;
  const updated = { ...profile, entries: [...missed, ...(profile.entries || [])] };
  return { ...book, profiles: { ...book.profiles, [active]: updated } };
}

function applyAuto(book, now) {
  return applyRecurringCatchUp(applySavings(book, now), now);
}

export function Ledger({ children, loading, errorView }) {
  const [book, setBook] = useState(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => dateKey(new Date()));
  const [snackbar, setSnackbar] = useState(null);
  const [fxCache, setFxCache] = useState(null);
  const [fxStatus, setFxStatus] = useState('idle');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [locked, setLocked] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState(0);

  const pendingCommitRef = useRef(null);
  const undoTimerRef = useRef(null);
  const bookRef = useRef(null);
  const fxCacheRef = useRef(null);
  const lastActivityRef = useRef(Date.now());
  const settingsRef = useRef(DEFAULT_SETTINGS);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    fxCacheRef.current = fxCache;
  }, [fxCache]);

  useEffect(() => {
    bookRef.current = book;
  }, [book]);

  const active = book?.active;
  const profile = book?.profiles[active];
  const today = profile?.demo ? '2026-12-24' : now;

  const persist = useCallback((value) => {
    return saveBook(value)
      .then(() => setError(''))
      .catch(() => setError('Changes could not be saved. Keep the app open and retry.'));
  }, []);

  const flushPendingCommit = useCallback(() => {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const pending = pendingCommitRef.current;
    pendingCommitRef.current = null;
    setSnackbar(null);
    if (pending) {
      persist(pending.nextBook);
    }
  }, [persist]);

  const refreshFxRates = useCallback(async (baseCurrency, force = false) => {
    const base = (baseCurrency || 'INR').toUpperCase();
    const cached = fxCacheRef.current;
    const todayStr = dateKey(new Date());
    if (!force && cached?.base === base && cached?.latestDate === todayStr) {
      setFxStatus('cached');
      return cached;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setFxStatus('offline');
      return cached;
    }
    setFxStatus('fetching');
    try {
      const resp = await fetch(`/api/fx-rates?base=${encodeURIComponent(base)}`);
      if (!resp.ok) throw new Error('FX unavailable');
      const data = await resp.json();
      const nextCache = buildFxCacheUpdate(cached, {
        base: data.base || base,
        date: data.date || todayStr,
        rates: data.rates || {},
      });
      setFxCache(nextCache);
      fxCacheRef.current = nextCache;
      setFxStatus('cached');
      setAppMeta('fx_rates_cache', JSON.stringify(nextCache)).catch(() => {});
      // Reconcile any entries previously saved offline with estimated rates.
      setBook((prev) => {
        if (!prev?.active || !prev.profiles[prev.active]) return prev;
        const currProfile = prev.profiles[prev.active];
        if ((currProfile.currency || 'INR').toUpperCase() !== base) return prev;
        const res = reconcileEstimatedEntries(currProfile.entries || [], base, nextCache);
        if (res.updatedCount === 0) return prev;
        return {
          ...prev,
          profiles: {
            ...prev.profiles,
            [prev.active]: { ...currProfile, entries: res.entries },
          },
        };
      });
      return nextCache;
    } catch {
      setFxStatus('offline');
      return cached;
    }
  }, []);

  const load = useCallback(() => {
    return loadBook()
      .then(async (value) => {
        setBook(applyAuto(value, dateKey(new Date())));
        setError('');
        try {
          const rawFx = await getAppMeta('fx_rates_cache');
          if (rawFx) {
            const parsedFx = JSON.parse(rawFx);
            setFxCache(parsedFx);
            fxCacheRef.current = parsedFx;
            setFxStatus('cached');
          }
        } catch {
          // Ignore malformed FX cache.
        }
        try {
          const rawSettings = await getAppMeta(SETTINGS_META_KEY);
          if (rawSettings) {
            const loadedSettings = normalizeSettings(JSON.parse(rawSettings));
            setSettings(loadedSettings);
            settingsRef.current = loadedSettings;
            if (loadedSettings.lock.enabled) {
              setLocked(true);
            }
          }
        } catch {
          // Ignore malformed settings metadata.
        }
      })
      .catch(() => {
        setError('Could not open your saved SQLite records.');
      });
  }, []);

  useEffect(() => {
    load();
    const refresh = () => {
      const date = dateKey(new Date());
      setNow(date);
      setBook((prev) => applyAuto(prev, date));
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const onBeforeUnload = () => {
      const pending = pendingCommitRef.current;
      if (pending) {
        saveBook(pending.nextBook).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);
    const timer = setInterval(refresh, 60000);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
      clearInterval(timer);
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    };
  }, [load]);

  useEffect(() => {
    if (profile?.currency) {
      refreshFxRates(profile.currency, false);
    }
  }, [profile?.currency, refreshFxRates]);

  // Track inactivity for optional auto-lock timeout.
  useEffect(() => {
    const touch = () => {
      lastActivityRef.current = Date.now();
    };
    const checkAutoLock = () => {
      const cfg = settingsRef.current;
      if (!cfg.lock?.enabled || !cfg.autoLockMinutes) return;
      if (Date.now() - lastActivityRef.current >= cfg.autoLockMinutes * 60 * 1000) {
        setLocked(true);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkAutoLock();
    };
    const events = ['pointerdown', 'keydown', 'scroll'];
    for (const ev of events) window.addEventListener(ev, touch, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(checkAutoLock, 15000);
    return () => {
      for (const ev of events) window.removeEventListener(ev, touch);
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, []);

  // Persist immediately only when there is no active undo window holding the write.
  useEffect(() => {
    if (book && !pendingCommitRef.current) {
      persist(book);
    }
  }, [book, persist]);

  if (error) return errorView(error, () => (book ? persist(book) : load()));
  if (!book) return loading;

  function select(id, initial) {
    flushPendingCommit();
    const value = initial && !book.profiles[id] ? prepareProfile(initial, randomUUID) : null;
    setBook((prev) =>
      applyAuto(
        { active: id, profiles: value ? { ...prev.profiles, [id]: value } : prev.profiles },
        now,
      ),
    );
  }

  function update(change) {
    flushPendingCommit();
    setBook((prev) => {
      const data = prev.profiles[active];
      const patch = typeof change === 'function' ? change(data) : change;
      return applyAuto(
        { ...prev, profiles: { ...prev.profiles, [active]: { ...data, ...patch } } },
        now,
      );
    });
  }

  function saveDraft(draft, { existing = null, immediate = false } = {}) {
    if (!active || !profile) throw new Error('No active ledger');
    // Commit any earlier pending save before staging a new undo window.
    if (pendingCommitRef.current) {
      const prevPending = pendingCommitRef.current;
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
      pendingCommitRef.current = null;
      persist(prevPending.nextBook);
    }

    const mainCurr = (profile.currency || 'INR').toUpperCase();
    const resolvedFx =
      !existing && (draft.currency || mainCurr).toUpperCase() !== mainCurr
        ? resolveRateForEntry({
            fromCurrency: draft.currency,
            toCurrency: mainCurr,
            date: draft.date,
            fxCache: fxCacheRef.current,
          })
        : null;
    const draftWithFx = resolvedFx
      ? {
          ...draft,
          fxRateToMain: resolvedFx.rate,
          fxEstimated: resolvedFx.estimated,
        }
      : draft;

    const entry = draftToEntry(draftWithFx, {
      id: existing?.id || draft.id || randomUUID(),
      existing,
      mainCurrency: mainCurr,
      nowMs: Date.now(),
    });

    const previousBook = bookRef.current;
    const currentProfile = previousBook.profiles[active];

    let finalEntry = entry;
    let nextRecurringRules = currentProfile.recurringRules || [];
    let settledNote = '';
    let baseEntries = currentProfile.entries.filter((e) => e.id !== entry.id);

    if (!existing && !entry.recurringRuleId && nextRecurringRules.length > 0) {
      const matchedRule = findMatchingSubscription(entry, nextRecurringRules);
      if (matchedRule) {
        const settlement = settleSubscriptionWithEntry(matchedRule, entry);
        // Avoid violating SQLite unique index (recurring_rule_id, date) if catch-up already logged this date.
        const hasSameDateOcc = baseEntries.some(
          (e) => e.recurringRuleId === matchedRule.id && e.date === entry.date,
        );
        if (hasSameDateOcc) {
          baseEntries = baseEntries.filter(
            (e) => !(e.recurringRuleId === matchedRule.id && e.date === entry.date),
          );
        }
        finalEntry = { ...entry, ...settlement.entryPatch };
        if (settlement.rulePatch) {
          nextRecurringRules = nextRecurringRules.map((r) =>
            r.id === matchedRule.id ? { ...r, ...settlement.rulePatch } : r,
          );
          settledNote = ` · Settled ${matchedRule.name} (price updated)`;
        } else {
          settledNote = ` · Settled ${matchedRule.name}`;
        }
      }
    }

    const nextMerchants = upsertMerchantMemory(currentProfile.merchants || [], finalEntry);
    const nextTags = finalEntry.tags?.length
      ? [...new Set([...(currentProfile.tags || []), ...finalEntry.tags])]
      : currentProfile.tags || [];

    let nextPeople = currentProfile.people || [];
    let nextDebts = currentProfile.debts || [];
    let debtNote = '';
    const splitDebt = buildSplitDebtForEntry(finalEntry, nextPeople, nextDebts, randomUUID);
    if (splitDebt) {
      if (splitDebt.person) nextPeople = [...nextPeople, splitDebt.person];
      nextDebts = [splitDebt.debt, ...nextDebts];
      debtNote = ` · ${splitDebt.debt.personName} owes ${formatAmount(
        splitDebt.debt.amount,
        splitDebt.debt.currency,
      )}`;
    }

    const nextProfile = {
      ...currentProfile,
      entries: [finalEntry, ...baseEntries],
      recurringRules: nextRecurringRules,
      merchants: nextMerchants,
      tags: nextTags,
      people: nextPeople,
      debts: nextDebts,
    };
    const nextBook = applyAuto(
      { ...previousBook, profiles: { ...previousBook.profiles, [active]: nextProfile } },
      now,
    );

    if (immediate) {
      setBook(nextBook);
      persist(nextBook);
      return finalEntry;
    }

    pendingCommitRef.current = { previousBook, nextBook, entryId: finalEntry.id };
    setBook(nextBook);
    const label = existing ? 'Updated' : 'Saved';
    setSnackbar({
      message: `${label} ${formatAmount(finalEntry.amount, finalEntry.currency)}${settledNote}${debtNote}`,
      undoLabel: 'Undo',
    });

    undoTimerRef.current = setTimeout(() => {
      flushPendingCommit();
    }, UNDO_WINDOW_MS);

    return finalEntry;
  }

  function deleteEntryWithUndo(id) {
    if (!active || !profile) return;
    if (pendingCommitRef.current) {
      const prevPending = pendingCommitRef.current;
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
      pendingCommitRef.current = null;
      persist(prevPending.nextBook);
    }

    const previousBook = bookRef.current;
    const currentProfile = previousBook.profiles[active];
    const target = currentProfile.entries.find((e) => e.id === id);
    if (!target) return;

    const nextProfile = {
      ...currentProfile,
      entries: currentProfile.entries.filter((e) => e.id !== id),
    };
    const nextBook = applySavings(
      { ...previousBook, profiles: { ...previousBook.profiles, [active]: nextProfile } },
      now,
    );

    pendingCommitRef.current = { previousBook, nextBook, entryId: id };
    setBook(nextBook);
    setSnackbar({
      message: `Deleted ${formatAmount(target.amount, target.currency || currentProfile.currency || 'INR')}`,
      undoLabel: 'Undo',
    });

    undoTimerRef.current = setTimeout(() => {
      flushPendingCommit();
    }, UNDO_WINDOW_MS);
  }

  function undoLastSave() {
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const pending = pendingCommitRef.current;
    pendingCommitRef.current = null;
    setSnackbar(null);
    if (pending) {
      setBook(pending.previousBook);
    }
  }

  function addAccount(name, type = 'bank', currency = profile?.currency || 'INR', openingMinor = 0) {
    const clean = name.trim();
    if (!clean) return null;
    const existingList = profile?.accounts || [];
    if (existingList.some((a) => (typeof a === 'string' ? a : a.name).toLowerCase() === clean.toLowerCase())) {
      return clean;
    }
    const nextAccount = {
      id: randomUUID(),
      name: clean,
      type,
      currency: (currency || profile?.currency || 'INR').toUpperCase(),
      opening: Number.isSafeInteger(openingMinor) ? openingMinor : 0,
      archived: 0,
      position: existingList.length,
    };
    update((data) => {
      const accounts = [...(data.accounts || []), nextAccount];
      return {
        accounts,
        opening: accounts.filter((a) => !a.archived).reduce((sum, a) => sum + (a.opening || 0), 0),
      };
    });
    return clean;
  }

  function updateAccount(id, patch) {
    update((data) => {
      const prev = (data.accounts || []).find((a) => a.id === id);
      if (!prev) return {};
      const nextName = patch.name !== undefined ? patch.name.trim() : prev.name;
      if (!nextName) return {};
      const nextAccounts = (data.accounts || []).map((a) =>
        a.id === id
          ? {
              ...a,
              ...patch,
              name: nextName,
              currency: (patch.currency || a.currency || data.currency || 'INR').toUpperCase(),
              opening:
                patch.opening !== undefined && Number.isSafeInteger(patch.opening)
                  ? patch.opening
                  : a.opening,
            }
          : a,
      );
      const renamed = nextName !== prev.name;
      const nextEntries = renamed
        ? data.entries.map((e) => (e.account === prev.name || e.accountId === id ? { ...e, account: nextName } : e))
        : data.entries;
      const nextTransfers = renamed
        ? (data.transfers || []).map((t) => ({
            ...t,
            fromAccount: t.fromAccountId === id ? nextName : t.fromAccount,
            toAccount: t.toAccountId === id ? nextName : t.toAccount,
          }))
        : data.transfers || [];
      const nextMerchants = renamed
        ? (data.merchants || []).map((m) =>
            m.lastAccount === prev.name ? { ...m, lastAccount: nextName } : m,
          )
        : data.merchants || [];
      return {
        accounts: nextAccounts,
        entries: nextEntries,
        transfers: nextTransfers,
        merchants: nextMerchants,
        opening: nextAccounts.filter((a) => !a.archived).reduce((sum, a) => sum + (a.opening || 0), 0),
      };
    });
  }

  function archiveAccount(id, archived = true) {
    updateAccount(id, { archived: archived ? 1 : 0 });
  }

  function reorderAccounts(fromIndex, toIndex) {
    update((data) => {
      const sorted = [...(data.accounts || [])].sort(
        (a, b) => (a.position ?? 0) - (b.position ?? 0),
      );
      const active = sorted.filter((a) => !a.archived);
      const archived = sorted.filter((a) => a.archived);
      const reordered = reorderItems(active, fromIndex, toIndex);
      return {
        accounts: [
          ...reordered,
          ...archived.map((a, i) => ({ ...a, position: reordered.length + i })),
        ],
      };
    });
  }

  function deleteAccount(id) {
    update((data) => {
      const target = (data.accounts || []).find((a) => a.id === id);
      if (!target) return {};
      const nextAccounts = (data.accounts || []).filter((a) => a.id !== id);
      return {
        accounts: nextAccounts,
        entries: data.entries.map((e) =>
          e.accountId === id || e.account === target.name
            ? { ...e, account: null, accountId: null }
            : e,
        ),
        opening: nextAccounts.filter((a) => !a.archived).reduce((sum, a) => sum + (a.opening || 0), 0),
      };
    });
  }

  function setAccountBalance(accountId, targetBalanceMinor, currentBalanceMinor) {
    const account = (profile?.accounts || []).find((a) => a.id === accountId);
    if (!account) return null;
    const entry = buildAdjustmentEntry({
      id: randomUUID(),
      account,
      targetBalanceMinor,
      currentBalanceMinor,
      date: today,
      nowMs: Date.now(),
      mainCurrency: profile?.currency || 'INR',
    });
    if (!entry) return null;
    update((data) => ({ entries: [entry, ...data.entries] }));
    return entry;
  }

  function addTransfer({ fromAccountId, toAccountId, fromMinor, toMinor, feeMinor = 0, date = today }) {
    const fromAccount = (profile?.accounts || []).find((a) => a.id === fromAccountId);
    const toAccount = (profile?.accounts || []).find((a) => a.id === toAccountId);
    const record = createTransferRecord({
      id: randomUUID(),
      fromAccount,
      toAccount,
      fromMinor,
      toMinor,
      feeMinor,
      date,
      nowMs: Date.now(),
    });
    update((data) => ({ transfers: [record, ...(data.transfers || [])] }));
    return record;
  }

  function deleteTransfer(id) {
    update((data) => ({ transfers: (data.transfers || []).filter((t) => t.id !== id) }));
  }

  function addCategory(name, type = 'expense', opts = null) {
    const clean = name.trim();
    if (!clean) return null;
    const icon = typeof opts === 'string' ? opts : opts?.icon ?? null;
    const color = typeof opts === 'object' && opts ? opts.color ?? null : null;
    const parentId = typeof opts === 'object' && opts ? opts.parentId ?? null : null;
    const existingList = profile?.categories || [];
    if (
      existingList.some(
        (c) =>
          (typeof c === 'string' ? c : c.name).toLowerCase() === clean.toLowerCase() &&
          (typeof c === 'string' ? true : c.type === type),
      )
    ) {
      return clean;
    }
    const nextCat = {
      id: randomUUID(),
      name: clean,
      type,
      parentId,
      icon,
      color,
      position: existingList.length,
    };
    update((data) => ({ categories: [...(data.categories || []), nextCat] }));
    return clean;
  }

  function updateCategory(id, patch) {
    update((data) => {
      const prev = (data.categories || []).find((c) => c.id === id);
      if (!prev) return {};
      const nextName = patch.name !== undefined ? patch.name.trim() : prev.name;
      if (!nextName) return {};
      const nextCategories = (data.categories || []).map((c) =>
        c.id === id ? { ...c, ...patch, name: nextName } : c,
      );
      const renamed = nextName !== prev.name && prev.type === 'expense';
      return {
        categories: nextCategories,
        entries: renamed
          ? data.entries.map((e) =>
              e.categoryId === id || e.category === prev.name ? { ...e, category: nextName } : e,
            )
          : data.entries,
        merchants: renamed
          ? (data.merchants || []).map((m) =>
              m.lastCategory === prev.name ? { ...m, lastCategory: nextName } : m,
            )
          : data.merchants || [],
      };
    });
  }

  function reorderCategories(type, fromIndex, toIndex, parentId = null) {
    update((data) => {
      const all = data.categories || [];
      const siblings = all
        .filter((c) => c.type === type && (c.parentId || null) === (parentId || null))
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      const reordered = reorderItems(siblings, fromIndex, toIndex);
      const posById = new Map(reordered.map((c) => [c.id, c.position]));
      return {
        categories: all.map((c) => (posById.has(c.id) ? { ...c, position: posById.get(c.id) } : c)),
      };
    });
  }

  function deleteCategory(id) {
    update((data) => {
      const target = (data.categories || []).find((c) => c.id === id);
      if (!target) return {};
      return {
        categories: (data.categories || [])
          .filter((c) => c.id !== id)
          .map((c) => (c.parentId === id ? { ...c, parentId: null } : c)),
        entries: data.entries.map((e) =>
          e.categoryId === id || (target.type === 'expense' && e.category === target.name)
            ? { ...e, category: target.type === 'income' ? 'Income' : 'Other', categoryId: null }
            : e,
        ),
      };
    });
  }

  function mergeCategories(sourceId, targetId) {
    update((data) => {
      const sourceCat = (data.categories || []).find((c) => c.id === sourceId);
      const targetCat = (data.categories || []).find((c) => c.id === targetId);
      if (!sourceCat || !targetCat) return {};
      return mergeCategoryInState(data, sourceCat, targetCat);
    });
  }

  function updateBudgetConfig(patch) {
    update((data) => ({
      budgetConfig: {
        ...DEFAULT_BUDGET_CONFIG,
        ...(data.budgetConfig || {}),
        ...patch,
      },
    }));
  }

  function dismissBudgetAlert(alertKey) {
    update((data) => {
      const prev = { ...DEFAULT_BUDGET_CONFIG, ...(data.budgetConfig || {}) };
      return {
        budgetConfig: {
          ...prev,
          seenAlerts: {
            ...(prev.seenAlerts || {}),
            [alertKey]: Date.now(),
          },
        },
      };
    });
  }

  function addRecurringRule(rule) {
    const id = rule.id || randomUUID();
    const record = {
      ...rule,
      id,
      type: rule.income || rule.type === 'income' ? 'income' : 'expense',
      income: rule.income || rule.type === 'income',
      currency: (rule.currency || profile?.currency || 'INR').toUpperCase(),
      intervalCount: Math.max(1, Number.parseInt(rule.intervalCount, 10) || 1),
      lastDayOfMonth: !!rule.lastDayOfMonth,
      active: rule.active === false || rule.active === 0 ? false : true,
    };
    update((data) => ({
      recurringRules: [...(data.recurringRules || []), record],
    }));
    return record;
  }

  function updateRecurringRule(id, patch) {
    update((data) => ({
      recurringRules: (data.recurringRules || []).map((r) => {
        if (r.id !== id) return r;
        const nextIncome =
          patch.income !== undefined
            ? !!patch.income
            : patch.type !== undefined
              ? patch.type === 'income'
              : !!r.income;
        return {
          ...r,
          ...patch,
          type: nextIncome ? 'income' : 'expense',
          income: nextIncome,
          currency: (patch.currency || r.currency || data.currency || 'INR').toUpperCase(),
          intervalCount:
            patch.intervalCount !== undefined
              ? Math.max(1, Number.parseInt(patch.intervalCount, 10) || 1)
              : r.intervalCount || 1,
        };
      }),
    }));
  }

  function deleteRecurringRule(id) {
    update((data) => ({
      recurringRules: (data.recurringRules || []).filter((r) => r.id !== id),
    }));
  }

  function addPerson({ name, note = '' }) {
    const clean = (name || '').trim();
    if (!clean) return null;
    const existing = (profile?.people || []).find(
      (person) => person.name.toLowerCase() === clean.toLowerCase(),
    );
    if (existing) return existing;
    const record = { id: randomUUID(), name: clean, note: note.trim() };
    update((data) => ({ people: [...(data.people || []), record] }));
    return record;
  }

  function deletePerson(id) {
    update((data) => ({
      people: (data.people || []).filter((person) => person.id !== id),
      debts: (data.debts || []).filter((d) => d.personId !== id),
    }));
  }

  function addDebt({ personId, personName, amount, currency, direction = 'owed', dueDate = today, note = '' }) {
    if (!Number.isSafeInteger(amount) || amount <= 0) return null;
    let resolvedPerson = (profile?.people || []).find((p) => p.id === personId);
    const cleanName = (personName || resolvedPerson?.name || '').trim();
    if (!cleanName) return null;
    let newPerson = null;
    if (!resolvedPerson) {
      resolvedPerson = (profile?.people || []).find(
        (p) => p.name.toLowerCase() === cleanName.toLowerCase(),
      );
      if (!resolvedPerson) {
        newPerson = { id: randomUUID(), name: cleanName, note: '' };
        resolvedPerson = newPerson;
      }
    }
    const debt = {
      id: randomUUID(),
      personId: resolvedPerson.id,
      personName: resolvedPerson.name,
      entryId: null,
      currency: (currency || profile?.currency || 'INR').toUpperCase(),
      amount,
      direction: direction === 'owe' ? 'owe' : 'owed',
      dueDate: dueDate || null,
      settledAt: null,
      note: note.trim(),
    };
    update((data) => ({
      people: newPerson ? [...(data.people || []), newPerson] : data.people || [],
      debts: [debt, ...(data.debts || [])],
    }));
    return debt;
  }

  function settleDebt(id) {
    const ts = Date.now();
    update((data) => ({
      debts: (data.debts || []).map((d) => (d.id === id ? settleDebtRecord(d, ts) : d)),
    }));
  }

  function deleteDebt(id) {
    update((data) => ({
      debts: (data.debts || []).filter((d) => d.id !== id),
    }));
  }

  function addInstallmentPlan({ name, totalMinor, paymentCount, startDate = today, currency }) {
    const clean = (name || '').trim();
    if (!clean || !Number.isSafeInteger(totalMinor) || totalMinor <= 0) return null;
    const count = Math.max(1, Math.floor(paymentCount || 1));
    const safeCurrency = (currency || profile?.currency || 'INR').toUpperCase();
    const planId = randomUUID();
    const plan = {
      id: planId,
      entryId: null,
      name: clean,
      totalMinor,
      currency: safeCurrency,
      paymentCount: count,
      startDate,
    };
    const payments = generateInstallmentSchedule({
      planId,
      totalMinor,
      paymentCount: count,
      startDate,
      currency: safeCurrency,
      makeId: randomUUID,
    });
    update((data) => ({
      installmentPlans: [plan, ...(data.installmentPlans || [])],
      installmentPayments: [...(data.installmentPayments || []), ...payments],
    }));
    return plan;
  }

  function markInstallmentPaid(paymentId, accountName = null) {
    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    update((data) => {
      const target = (data.installmentPayments || []).find((pay) => pay.id === paymentId);
      if (!target || target.paidAt) return {};
      const plan = (data.installmentPlans || []).find((pl) => pl.id === target.planId);
      const entryId = randomUUID();
      const entry = {
        id: entryId,
        amount: target.amount,
        currency: target.currency || data.currency || 'INR',
        fxRate: '1',
        mainAmount: target.amount,
        type: 'expense',
        category: 'Bills',
        account: accountName || (data.accounts?.[0]?.name || 'Savings account'),
        merchant: plan?.name || 'Installment',
        note: `${plan?.name || 'Installment'} payment`,
        date: today,
        time: nowDate.getHours() * 60 + nowDate.getMinutes(),
        timestamp: nowMs,
        createdAt: nowMs,
        feeMinor: 0,
        source: 'typed',
      };
      return {
        entries: [entry, ...(data.entries || [])],
        installmentPayments: (data.installmentPayments || []).map((pay) =>
          pay.id === paymentId ? { ...pay, paidAt: nowMs, entryId } : pay,
        ),
      };
    });
  }

  function deleteInstallmentPlan(id) {
    update((data) => ({
      installmentPlans: (data.installmentPlans || []).filter((pl) => pl.id !== id),
      installmentPayments: (data.installmentPayments || []).filter((pay) => pay.planId !== id),
    }));
  }

  function setMainCurrency(code) {
    const safe = String(code || '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(safe)) return;
    update({ currency: safe });
    refreshFxRates(safe, true);
  }

  function importEntries(newEntries = [], { source = 'import', extraPatch = null } = {}) {
    if (!active || !profile || !Array.isArray(newEntries)) {
      return { added: 0, skipped: 0 };
    }
    const mainCurr = (profile.currency || 'INR').toUpperCase();
    const existingSet = buildExistingFingerprintSet(profile.entries || [], mainCurr);
    const seen = new Set();
    const accepted = [];
    let skipped = 0;

    for (const raw of newEntries) {
      const entryCurr = (raw.currency || mainCurr).toUpperCase();
      const hash = computeEntryFingerprint({
        date: raw.date,
        type: raw.category === 'Income' || raw.type === 'income' ? 'income' : 'expense',
        amount: raw.amount,
        currency: entryCurr,
        merchant: raw.merchant,
        note: raw.note,
      });
      if (existingSet.has(hash) || seen.has(hash)) {
        skipped++;
        continue;
      }
      seen.add(hash);
      const resolvedFx =
        entryCurr !== mainCurr
          ? resolveRateForEntry({
              fromCurrency: entryCurr,
              toCurrency: mainCurr,
              date: raw.date,
              fxCache: fxCacheRef.current,
            })
          : null;
      const fxRate = resolvedFx ? resolvedFx.rate : raw.fxRate || '1';
      const mainAmount = resolvedFx
        ? convertMinorAmount(raw.amount, entryCurr, mainCurr, resolvedFx.rate)
        : raw.mainAmount ?? raw.amount;
      accepted.push({
        ...raw,
        id: raw.id || randomUUID(),
        currency: entryCurr,
        mainCurrency: mainCurr,
        fxRate,
        fxEstimated: resolvedFx?.estimated ? true : undefined,
        mainAmount,
        source: raw.source || source,
      });
    }

    if (accepted.length > 0 || extraPatch) {
      update((data) => {
        let nextMerchants = data.merchants || [];
        for (const entry of accepted) {
          nextMerchants = upsertMerchantMemory(nextMerchants, entry);
        }
        const patch = extraPatch ? extraPatch(data) : {};
        return {
          ...patch,
          entries: accepted.length > 0 ? [...accepted, ...(data.entries || [])] : data.entries,
          merchants: accepted.length > 0 ? nextMerchants : data.merchants,
        };
      });
    }
    if (accepted.length > 0 || skipped > 0) {
      setSnackbar({
        message: `Imported ${accepted.length} ${accepted.length === 1 ? 'entry' : 'entries'}${skipped ? ` · skipped ${skipped} duplicates` : ''}`,
      });
      setTimeout(() => setSnackbar((curr) => (curr && !curr.undoLabel ? null : curr)), 4000);
    }
    return { added: accepted.length, skipped };
  }

  function restoreBackup(backupLedger, mode = 'merge') {
    if (!active || !profile || !backupLedger) {
      return { added: 0, skipped: 0 };
    }
    if (mode === 'replace') {
      const prepared = prepareProfile(
        {
          ...backupLedger,
          name: profile.name,
        },
        randomUUID,
      );
      update(() => ({
        ...prepared,
        demo: false,
      }));
      setSnackbar({
        message: `Restored ${prepared.entries.length} entries`,
      });
      setTimeout(() => setSnackbar((curr) => (curr && !curr.undoLabel ? null : curr)), 4000);
      return { added: prepared.entries.length, skipped: 0 };
    }

    const prepared = prepareProfile(backupLedger, randomUUID);
    return importEntries(prepared.entries, {
      source: 'import',
      extraPatch: (data) => {
        const existingAccNames = new Set(
          (data.accounts || []).map((a) => (typeof a === 'string' ? a : a.name).toLowerCase()),
        );
        const extraAccounts = (prepared.accounts || []).filter(
          (a) => a?.name && !existingAccNames.has(a.name.toLowerCase()),
        );
        const existingCatKeys = new Set(
          (data.categories || []).map((c) => `${c.type}:${(c.name || '').toLowerCase()}`),
        );
        const extraCategories = (prepared.categories || []).filter(
          (c) => c?.name && !existingCatKeys.has(`${c.type || 'expense'}:${c.name.toLowerCase()}`),
        );
        const existingBillIds = new Set((data.bills || []).map((b) => b.id));
        const extraBills = (prepared.bills || []).filter((b) => b?.id && !existingBillIds.has(b.id));
        const existingRuleIds = new Set((data.recurringRules || []).map((r) => r.id));
        const extraRules = (prepared.recurringRules || []).filter((r) => r?.id && !existingRuleIds.has(r.id));
        const existingTransferIds = new Set((data.transfers || []).map((t) => t.id));
        const extraTransfers = (prepared.transfers || []).filter((t) => t?.id && !existingTransferIds.has(t.id));

        return {
          accounts: extraAccounts.length ? [...(data.accounts || []), ...extraAccounts] : data.accounts,
          categories: extraCategories.length ? [...(data.categories || []), ...extraCategories] : data.categories,
          bills: extraBills.length ? [...(data.bills || []), ...extraBills] : data.bills,
          recurringRules: extraRules.length ? [...(data.recurringRules || []), ...extraRules] : data.recurringRules,
          transfers: extraTransfers.length ? [...(data.transfers || []), ...extraTransfers] : data.transfers,
          tags: [...new Set([...(data.tags || []), ...(prepared.tags || [])])],
        };
      },
    });
  }

  function persistSettings(next) {
    const normalized = normalizeSettings(next);
    setSettings(normalized);
    settingsRef.current = normalized;
    setAppMeta(SETTINGS_META_KEY, JSON.stringify(normalized)).catch(() => {});
    return normalized;
  }

  function updateSettings(patch) {
    const current = settingsRef.current;
    const next = typeof patch === 'function' ? patch(current) : { ...current, ...patch };
    return persistSettings(next);
  }

  async function enablePasscode(pin) {
    const lockConfig = await createPasscodeLock(pin);
    persistSettings({ ...settingsRef.current, lock: lockConfig });
    setFailedAttempts(0);
    setLockoutUntil(0);
    lastActivityRef.current = Date.now();
    return lockConfig;
  }

  function disablePasscode() {
    persistSettings({
      ...settingsRef.current,
      autoLockMinutes: 0,
      lock: { ...DEFAULT_LOCK_CONFIG },
    });
    setLocked(false);
    setFailedAttempts(0);
    setLockoutUntil(0);
  }

  function lockNow() {
    if (settingsRef.current.lock?.enabled) {
      setLocked(true);
    }
  }

  async function unlockWithPin(pin) {
    const nowMs = Date.now();
    if (lockoutUntil > nowMs) {
      const secs = Math.ceil((lockoutUntil - nowMs) / 1000);
      return { ok: false, error: `Too many tries. Wait ${secs}s.` };
    }
    const ok = await verifyPasscodeLock(pin, settingsRef.current.lock);
    if (ok) {
      setLocked(false);
      setFailedAttempts(0);
      setLockoutUntil(0);
      lastActivityRef.current = Date.now();
      return { ok: true, error: '' };
    }
    const nextAttempts = failedAttempts + 1;
    setFailedAttempts(nextAttempts);
    const waitMs = computeLockCooldownMs(nextAttempts);
    if (waitMs > 0) {
      setLockoutUntil(Date.now() + waitMs);
      return {
        ok: false,
        error: `Incorrect passcode. Locked for ${Math.ceil(waitMs / 1000)}s.`,
      };
    }
    return { ok: false, error: 'Incorrect passcode. Try again.' };
  }

  function clearLedgerEntries() {
    if (!active || !profile) return;
    update(() => ({
      entries: [],
      transfers: [],
      debts: [],
      people: [],
      installmentPlans: [],
      installmentPayments: [],
    }));
    setSnackbar({ message: 'Cleared ledger entries' });
    setTimeout(() => setSnackbar((curr) => (curr && !curr.undoLabel ? null : curr)), 3500);
  }

  const summary = profile ? stats(profile, today) : null;
  return (
    <Store.Provider
      value={{
        profile,
        profiles: book.profiles,
        select,
        update,
        saveDraft,
        deleteEntryWithUndo,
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
        updateBudgetConfig,
        dismissBudgetAlert,
        addRecurringRule,
        updateRecurringRule,
        deleteRecurringRule,
        addPerson,
        deletePerson,
        addDebt,
        settleDebt,
        deleteDebt,
        addInstallmentPlan,
        markInstallmentPaid,
        deleteInstallmentPlan,
        fxCache,
        fxStatus,
        refreshFxRates,
        setMainCurrency,
        importEntries,
        restoreBackup,
        settings,
        updateSettings,
        locked,
        lockNow,
        lockoutUntil,
        enablePasscode,
        disablePasscode,
        unlockWithPin,
        clearLedgerEntries,
        undoLastSave,
        snackbar,
        dismissSnackbar: flushPendingCommit,
        today,
        summary,
      }}
    >
      {children}
    </Store.Provider>
  );
}
