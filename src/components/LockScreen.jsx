import { useCallback, useEffect, useState } from 'react';
import { useBook } from '../store';
import { Icon, T, Tap, bg, center, circle, ink, muted, red } from '../ui';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

export default function LockScreen() {
  const { settings, unlockWithPin } = useBook();
  const targetLen = settings.lock?.length === 6 ? 6 : 4;
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const attemptUnlock = useCallback(
    async (candidate) => {
      if (busy || candidate.length !== targetLen) return;
      setBusy(true);
      setError('');
      const res = await unlockWithPin(candidate);
      setBusy(false);
      if (!res.ok) {
        setPin('');
        setError(res.error);
      }
    },
    [busy, targetLen, unlockWithPin],
  );

  const pressDigit = useCallback(
    (digit) => {
      if (busy) return;
      setError('');
      setPin((prev) => {
        if (prev.length >= targetLen) return prev;
        const next = prev + digit;
        if (next.length === targetLen) {
          queueMicrotask(() => attemptUnlock(next));
        }
        return next;
      });
    },
    [busy, targetLen, attemptUnlock],
  );

  const pressDelete = useCallback(() => {
    if (busy) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }, [busy]);

  useEffect(() => {
    const onKey = (e) => {
      if (/^\d$/.test(e.key)) {
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        pressDelete();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pressDigit, pressDelete]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="App locked"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 200,
        backgroundColor: bg,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        gap: 28,
      }}
    >
      <div style={{ ...center, flexDirection: 'column', gap: 10 }}>
        <div style={circle(60, ink)}>
          <Icon name="Lock" size={24} color="white" />
        </div>
        <T font="Title" size={28}>
          Honeypot locked
        </T>
        <T size={13} color={muted}>
          Enter your {targetLen}-digit passcode to continue
        </T>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', gap: 14 }} aria-label={`${pin.length} of ${targetLen} digits entered`}>
          {Array.from({ length: targetLen }, (_, i) => {
            const filled = i < pin.length;
            return (
              <div
                key={i}
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  backgroundColor: filled ? ink : 'transparent',
                  border: `2px solid ${error ? red : ink}`,
                  transition: 'background-color 120ms ease',
                }}
              />
            );
          })}
        </div>
        <div style={{ minHeight: 20, display: 'flex', alignItems: 'center' }}>
          {error ? (
            <T size={12} font="Medium" color={red}>
              {error}
            </T>
          ) : busy ? (
            <T size={12} color={muted}>
              Checking passcode…
            </T>
          ) : null}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 72px)',
          gap: 14,
        }}
      >
        {KEYS.map((key, idx) => {
          if (!key) return <div key={`empty-${idx}`} />;
          if (key === 'del') {
            return (
              <Tap
                key="del"
                label="Backspace"
                disabled={busy || !pin.length}
                onPress={pressDelete}
                style={{ ...circle(72, 'transparent'), opacity: pin.length ? 1 : 0.3 }}
              >
                <Icon name="Delete" size={22} color={ink} />
              </Tap>
            );
          }
          return (
            <Tap
              key={key}
              label={`Digit ${key}`}
              disabled={busy}
              onPress={() => pressDigit(key)}
              style={{
                ...circle(72, 'white'),
                boxShadow: '0 2px 10px rgba(17,18,20,0.06)',
              }}
            >
              <T font="Medium" size={26} style={{ fontVariantNumeric: 'tabular-nums' }}>
                {key}
              </T>
            </Tap>
          );
        })}
      </div>
    </div>
  );
}
