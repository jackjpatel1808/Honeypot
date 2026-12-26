import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  buildWidgetSnapshots,
  computeLockCooldownMs,
  createPasscodeLock,
  isValidPasscode,
  maskAmountText,
  normalizeSettings,
  reorderWidgets,
  verifyPasscodeLock,
} from './settings.js';

test('normalizeSettings fills defaults, rejects invalid values, and preserves widget order', () => {
  const s = normalizeSettings({
    hideAmounts: true,
    autoLockMinutes: 99,
    weekStart: 'mon',
    widgets: [{ id: 'goal_progress', enabled: false }, { id: 'bogus', enabled: true }],
    lock: { enabled: true, salt: 'short', hash: 'bad' },
  });
  assert.equal(s.hideAmounts, true);
  assert.equal(s.autoLockMinutes, 0);
  assert.equal(s.weekStart, 'mon');
  assert.equal(s.widgets[0].id, 'goal_progress');
  assert.equal(s.widgets[0].enabled, false);
  assert.equal(s.widgets.length, DEFAULT_SETTINGS.widgets.length);
  assert.equal(s.lock.enabled, false);
});

test('reorderWidgets moves items cleanly without mutation', () => {
  const initial = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const moved = reorderWidgets(initial, 2, 0);
  assert.deepEqual(
    moved.map((x) => x.id),
    ['c', 'a', 'b'],
  );
  assert.deepEqual(
    initial.map((x) => x.id),
    ['a', 'b', 'c'],
  );
});

test('maskAmountText and computeLockCooldownMs behave deterministically', () => {
  assert.equal(maskAmountText('₹1,250', false), '₹1,250');
  assert.equal(maskAmountText('₹1,250', true), '••••');
  assert.equal(computeLockCooldownMs(0), 0);
  assert.equal(computeLockCooldownMs(4), 0);
  assert.equal(computeLockCooldownMs(5), 30000);
  assert.equal(computeLockCooldownMs(6), 60000);
  assert.equal(computeLockCooldownMs(20), 300000);
});

test('PBKDF2 passcode hash and verify round-trip securely', async () => {
  assert.equal(isValidPasscode('1234'), true);
  assert.equal(isValidPasscode('123456'), true);
  assert.equal(isValidPasscode('123'), false);
  assert.equal(isValidPasscode('abcd'), false);

  const lock = await createPasscodeLock('2468');
  assert.equal(lock.enabled, true);
  assert.equal(lock.length, 4);
  assert.notEqual(lock.hash, '2468');
  assert.equal(await verifyPasscodeLock('2468', lock), true);
  assert.equal(await verifyPasscodeLock('9999', lock), false);
});

test('buildWidgetSnapshots aggregates safe-to-spend, bills, quick add, and goal data', () => {
  const snap = buildWidgetSnapshots({
    profile: {
      currency: 'INR',
      bills: [{ id: 'b1', name: 'Internet', date: '2026-12-27', amount: 99900, income: false }],
      recurringRules: [],
      entries: [],
      goal: { name: 'Goa trip', target: 6000000, currency: 'INR', next: '2027-01-02' },
    },
    summary: { safe: 140000, budget: 500000, spent: 360000, days: 7, saved: 3000000 },
    today: '2026-12-24',
  });

  assert.equal(snap.safe_to_spend.dailyAllowance, 20000);
  assert.equal(snap.safe_to_spend.percentUsed, 72);
  assert.equal(snap.quick_add.actions.length, 4);
  assert.equal(snap.upcoming_bills.items[0].name, 'Internet');
  assert.equal(snap.goal_progress.percent, 50);
  assert.equal(snap.goal_progress.hasGoal, true);
});
