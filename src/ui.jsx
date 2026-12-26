import { useEffect, useRef, useState } from 'react';
import { label, paise, shift } from './money';
import { formatAmount } from './domain/entryDraft';
import { formatEntryTime, groupEntriesByDay } from './domain/ledgerView';
import { ISO_CURRENCIES } from './domain/currency';
import { useBook } from './store';
import { useRouter } from './router';

export const ink = '#111214';
export const muted = '#60646c';
export const bg = '#f2f2f0';
export const green = '#147a3d';
export const blue = '#2457c5';
export const red = '#b21d3b';

export const row = { display: 'flex', flexDirection: 'row', alignItems: 'center' };
export const between = { ...row, justifyContent: 'space-between' };
export const center = { display: 'flex', justifyContent: 'center', alignItems: 'center' };
export const card = { backgroundColor: 'white', borderRadius: 26, padding: 16 };
export const shadow = { boxShadow: '0 14px 30px rgba(17,18,20,0.22)' };
export const circle = (size, color = 'white') => ({
  ...center,
  width: size,
  height: size,
  borderRadius: size / 2,
  backgroundColor: color,
  flexShrink: 0,
});

const figmaIcons = {
  Home: (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ display: 'block' }}>
      <path d="M3.66667 10.0833L11 3.66667L18.3333 10.0833V18.3333H13.75V12.8333H8.25V18.3333H3.66667V10.0833Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#C9CBD1" />
    </svg>
  ),
  History: (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ display: 'block' }}>
      <path d="M3.20833 11C3.20833 15.3003 6.69966 18.7917 11 18.7917C15.3003 18.7917 18.7917 15.3003 18.7917 11C18.7917 6.69966 15.3003 3.20833 11 3.20833C6.69966 3.20833 3.20833 6.69966 3.20833 11Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#C9CBD1" />
      <path d="M11 6.875V11L13.75 12.8333" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#C9CBD1" />
    </svg>
  ),
  Insights: (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ display: 'block' }}>
      <path d="M4.58333 18.3333V10.0833M11 18.3333V3.66667M17.4167 18.3333V12.8333" strokeWidth="2.2" strokeLinecap="round" stroke="#C9CBD1" />
    </svg>
  ),
  InsightsOn: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" style={{ display: 'block' }}>
      <path d="M4.16667 16.6667V9.16667M10 16.6667V3.33333M15.8333 16.6667V11.6667" strokeWidth="2.5" strokeLinecap="round" stroke="#111214" />
    </svg>
  ),
  Budgets: (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" style={{ display: 'block' }}>
      <path d="M3.66667 6.41667L14.6667 3.66667V6.41667M14.6667 11.9167H14.6758M3.66667 6.41667H17.4167C17.9226 6.41667 18.3333 6.82741 18.3333 7.33333V17.4167H4.58333C4.07741 17.4167 3.66667 17.0059 3.66667 16.5V6.41667Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#C9CBD1" />
    </svg>
  ),
  BudgetsOn: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" style={{ display: 'block' }}>
      <path d="M3.33333 5.83333L13.3333 3.33333V5.83333M13.3333 10.8333H13.3417M3.33333 5.83333H15.8333C16.2936 5.83333 16.6667 6.20643 16.6667 6.66667V15.8333H4.16667C3.70643 15.8333 3.33333 15.4602 3.33333 15V5.83333Z" strokeWidth="1.83333" strokeLinecap="round" strokeLinejoin="round" stroke="#111214" />
    </svg>
  ),
  Plus: (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" style={{ display: 'block' }}>
      <path d="M13 5.41667V20.5833M5.41667 13H20.5833" strokeWidth="1.95" strokeLinecap="round" stroke="white" />
    </svg>
  ),
  Back: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" style={{ display: 'block' }}>
      <path d="M12.5 4.16667L6.66667 10L12.5 15.8333" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" stroke="#111214" />
    </svg>
  ),
  Add: (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" style={{ display: 'block' }}>
      <path d="M10 4.16667V15.8333M4.16667 10H15.8333" strokeWidth="1.41667" strokeLinecap="round" stroke="#111214" />
    </svg>
  ),
  Next: (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" style={{ display: 'block' }}>
      <path d="M6.75 3.75L12 9L6.75 14.25" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" stroke="#60646C" />
    </svg>
  ),
  Down: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ display: 'block' }}>
      <path d="M2 4.66667L6 8.66667L8.66667 6L14 11.3333M10 11.3333H14V7.33333" strokeWidth="1.33333" strokeLinecap="round" strokeLinejoin="round" stroke="#147A3D" />
    </svg>
  ),
};

const paths = {
  HomeOn: 'M4 11 12 4l8 7v9h-5v-6H9v6H4Z',
  HistoryOn: 'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  Food: 'M4 3v5q0 3 3 3t3-3V3M7 3v18M17 3q-4 5-3 10h4v8M18 13V3',
  Travel: 'M4 10l2-5h12l2 5M3 10h18v7H3zM5 17v2M19 17v2M6 13h1m10 0h1',
  Shopping: 'M5 8h14l1 13H4ZM9 10V6a3 3 0 0 1 6 0v4',
  Bills: 'M14 2 4 14h7l-1 8 10-12h-7Z',
  Other: 'M5 12h.2M12 12h.2M19 12h.2',
  Income: 'M19 5 5 19M5 8v11h11',
  Scan: 'M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M3 12h18',
  Bell: 'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4ZM10 20q2 3 4 0',
  Expense: 'M5 19 19 5M6 5h13v13',
  Receipt: 'M5 3h14v18l-3-2-4 2-4-2-3 2ZM9 8h6M9 12h6',
  Forecast: 'M3 18l6-7 4 3 8-10M15 4h6v6',
  Goal: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 12h.1',
  Search: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l6 6',
  Delete: 'M2 12l7-8h13v16H9ZM11 9l6 6m0-6-6 6',
  Flag: 'M5 21V4h14l-2 4 2 4H5',
  Lock: 'M5 10h14v10H5ZM8 10V7a4 4 0 1 1 8 0v3',
  Case: 'M3 8h18v12H3ZM9 8V5h6v3M8 8v12m8-12v12',
  Minus: 'M5 12h14',
  Spark: 'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z',
  Arrow: 'M15 5l-7 7 7 7',
  Check: 'M4 12l5 5L20 6',
  Mic: 'M12 2a3 3 0 0 1 3 3v7a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3ZM5 11a7 7 0 0 0 14 0M12 18v4M8 22h8',
  Upload: 'M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  Download: 'M12 4v12m0 0-4-4m4 4 4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  Settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
  Eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  EyeOff: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A9.7 9.7 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.3M6.5 6.6A17.7 17.7 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6',
  Grid: 'M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z',
};

export function Icon({ name, size = 18, color = ink }) {
  if (figmaIcons[name]) return figmaIcons[name];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ display: 'block', flexShrink: 0 }}>
      <path
        d={paths[name]}
        stroke={color}
        strokeWidth={name === 'Other' ? 3 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={['HomeOn', 'Spark'].includes(name) ? color : 'none'}
      />
    </svg>
  );
}

const fontMap = {
  Geist: { fontFamily: "'Geist', sans-serif", fontWeight: 400 },
  Medium: { fontFamily: "'Geist', sans-serif", fontWeight: 500 },
  Semi: { fontFamily: "'Geist', sans-serif", fontWeight: 600 },
  News: { fontFamily: "'Newsreader', Georgia, serif", fontWeight: 400 },
  Title: { fontFamily: "'Newsreader', Georgia, serif", fontWeight: 500 },
};

export function T({ children, size = 14, font = 'Geist', color = ink, style, numberOfLines, ...props }) {
  const clamp =
    numberOfLines === 1
      ? { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
      : numberOfLines
        ? {
            display: '-webkit-box',
            WebkitLineClamp: numberOfLines,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }
        : null;
  return (
    <span
      style={{
        display: 'inline-block',
        ...fontMap[font],
        fontSize: size,
        color,
        ...clamp,
        ...style,
      }}
      {...props}
    >
      {children}
    </span>
  );
}

export function Tap({ onPress, children, style, label: ariaLabel, disabled, role = 'button', type = 'button', ...props }) {
  return (
    <button
      type={type}
      role={role}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onPress}
      className="hp-tap"
      style={{ display: 'flex', flexDirection: 'column', ...style }}
      {...props}
    >
      {children}
    </button>
  );
}

export function Button({ children, light, style, ...props }) {
  return (
    <Tap
      style={{
        ...center,
        width: '100%',
        height: 54,
        borderRadius: 30,
        backgroundColor: light ? bg : ink,
        paddingLeft: 12,
        paddingRight: 12,
        ...style,
      }}
      {...props}
    >
      <T size={15} font="Medium" color={light ? ink : 'white'}>
        {children}
      </T>
    </Tap>
  );
}

export function Field({ title, style, onChangeText, onChange, maxLength = 64, type = 'text', ...props }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
      {title && (
        <T size={13} color={muted}>
          {title}
        </T>
      )}
      <input
        aria-label={title || props.placeholder}
        type={type}
        maxLength={maxLength}
        onChange={(e) => {
          onChangeText?.(e.target.value);
          onChange?.(e);
        }}
        style={{
          width: '100%',
          backgroundColor: '#f4f5f7',
          border: 'none',
          borderRadius: 14,
          padding: 13,
          fontFamily: "'Geist', sans-serif",
          fontSize: 16,
          color: ink,
          minHeight: 48,
          ...style,
        }}
        {...props}
      />
    </div>
  );
}

export function Sheet({ title, onClose, children }) {
  const [closing, setClosing] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  });

  function dismiss() {
    if (closing) return;
    setClosing(true);
    timerRef.current = setTimeout(() => {
      onClose?.();
    }, 170);
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
        alignItems: 'center',
      }}
    >
      <div
        onClick={dismiss}
        aria-label="Dismiss"
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: '#11121466',
          animation: `${closing ? 'hpBackdropOut' : 'hpBackdropIn'} ${closing ? 160 : 220}ms cubic-bezier(0.23, 1, 0.32, 1) forwards`,
        }}
      />
      <div
        className="hp-scroll"
        style={{
          position: 'relative',
          backgroundColor: 'white',
          borderTopLeftRadius: 32,
          borderTopRightRadius: 32,
          width: '100%',
          maxWidth: 500,
          maxHeight: '92%',
          padding: 22,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          animation: `${closing ? 'hpSheetOut' : 'hpSheetIn'} ${closing ? 170 : 260}ms cubic-bezier(0.23, 1, 0.32, 1) forwards`,
        }}
      >
        <div style={between}>
          <T font="Title" size={26}>
            {title}
          </T>
          <Tap label="Close" onPress={dismiss} style={circle(38, bg)}>
            <T size={22}>×</T>
          </Tap>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Segments({ options, value, onChange, dark = false }) {
  const selectedIndex = Math.max(0, options.indexOf(value));
  const pad = 3;
  const pct = 100 / Math.max(1, options.length);
  return (
    <div
      style={{
        ...row,
        position: 'relative',
        backgroundColor: dark ? '#ffffffaa' : '#e9e9e7',
        borderRadius: 30,
        padding: pad,
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: pad,
          bottom: pad,
          left: pad,
          width: `calc((100% - ${pad * 2}px) * ${pct / 100})`,
          borderRadius: 26,
          backgroundColor: dark ? ink : 'white',
          transform: `translateX(${selectedIndex * 100}%)`,
          transition: 'transform 210ms cubic-bezier(0.23, 1, 0.32, 1)',
          pointerEvents: 'none',
        }}
      />
      {options.map((option) => (
        <Tap
          key={option}
          onPress={() => onChange(option)}
          aria-selected={value === option}
          style={{
            ...center,
            position: 'relative',
            zIndex: 1,
            height: dark ? 44 : 38,
            flex: 1,
            paddingLeft: 14,
            paddingRight: 14,
            borderRadius: 26,
          }}
        >
          <T size={dark ? 13 : 12} font="Medium" color={dark && value === option ? 'white' : ink}>
            {option}
          </T>
        </Tap>
      ))}
    </div>
  );
}

export function Glow({ id, x, y, r, color, opacity = 1 }) {
  return (
    <svg
      width="100%"
      height="100%"
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <defs>
        <radialGradient id={id} cx={x} cy={y} rx={r} ry={r} r={r} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={color} stopOpacity={opacity} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

const orbConfigs = [
  { color: '#ffffff', size: '85%', left: '42%', top: '-32%', anim: 'hpOrb0 9s ease-in-out infinite' },
  { color: '#e6f0ff', size: '78%', left: '-24%', top: '-12%', anim: 'hpOrb1 11s ease-in-out infinite' },
  { color: '#ffffff', size: '68%', left: '16%', top: '12%', anim: 'hpOrb2 13s ease-in-out infinite' },
];

export function FloatingGlows({ prefix = 'orb', radius = 30 }) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: radius,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      {orbConfigs.map((orb, i) => (
        <div
          key={`${prefix}-${i}`}
          className="hp-orb"
          style={{
            position: 'absolute',
            left: orb.left,
            top: orb.top,
            width: orb.size,
            aspectRatio: '1 / 1',
            borderRadius: '50%',
            background: `radial-gradient(circle, ${orb.color} 0%, ${orb.color}61 45%, transparent 72%)`,
            animation: orb.anim,
          }}
        />
      ))}
    </div>
  );
}

export const tabs = ['Home', 'Insights', 'History', 'Budgets'];

const tabLabelWidths = {
  Home: { compact: 46, regular: 52 },
  Insights: { compact: 56, regular: 64 },
  History: { compact: 52, regular: 60 },
  Budgets: { compact: 56, regular: 64 },
};

export function FloatingNav({ activeTab, visible }) {
  const { replace, push } = useRouter();
  const [width, setWidth] = useState(() => window.innerWidth);

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const tiny = width < 340;
  const compact = width < 375;
  const showLabel = !tiny;
  const pad = compact ? 6 : 8;
  const gap = tiny ? 2 : compact ? 3 : 4;
  const fabSize = tiny ? 54 : compact ? 58 : 64;
  const outerGap = compact ? 8 : 10;
  const inactiveW = tiny ? 40 : compact ? 42 : 48;
  const slotHeight = compact ? 44 : 48;
  const activeWidths = tabs.map((name) => {
    if (!showLabel) return tiny ? 52 : inactiveW + 8;
    const labelW = tabLabelWidths[name][compact ? 'compact' : 'regular'];
    return (compact ? 32 : 42) + labelW;
  });
  const activeIdx = Math.max(0, tabs.indexOf(activeTab));
  const pillX = pad + activeIdx * (inactiveW + gap);
  const pillW = activeWidths[activeIdx];

  return (
    <div
      style={{
        ...row,
        position: 'fixed',
        bottom: 20,
        left: '50%',
        transform: `translateX(-50%) translateY(${visible ? 0 : 28}px) scale(${visible ? 1 : 0.95})`,
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? 'auto' : 'none',
        gap: outerGap,
        zIndex: 20,
        transition: 'transform 260ms cubic-bezier(0.23, 1, 0.32, 1), opacity 220ms ease',
      }}
    >
      <div
        style={{
          ...row,
          ...shadow,
          position: 'relative',
          backgroundColor: ink,
          padding: pad,
          gap,
          borderRadius: 36,
        }}
      >
        <div
          style={{
            position: 'absolute',
            top: pad,
            height: slotHeight,
            left: pillX,
            width: pillW,
            borderRadius: slotHeight / 2,
            backgroundColor: 'white',
            transition: 'left 280ms cubic-bezier(0.23, 1, 0.32, 1), width 280ms cubic-bezier(0.23, 1, 0.32, 1)',
            pointerEvents: 'none',
          }}
        />
        {tabs.map((name, i) => {
          const selected = i === activeIdx;
          const labelW = tabLabelWidths[name][compact ? 'compact' : 'regular'];
          return (
            <button
              key={name}
              type="button"
              role="tab"
              aria-label={name}
              aria-selected={selected}
              onClick={() => {
                if (activeTab !== name) replace('/' + name.toLowerCase());
              }}
              className="hp-tap"
              style={{
                ...row,
                ...center,
                position: 'relative',
                zIndex: 1,
                width: selected ? activeWidths[i] : inactiveW,
                height: slotHeight,
                borderRadius: slotHeight / 2,
                overflow: 'hidden',
                transition: 'width 280ms cubic-bezier(0.23, 1, 0.32, 1)',
              }}
            >
              <span
                style={{
                  display: 'flex',
                  transform: `scale(${selected ? 1.05 : 1})`,
                  transition: 'transform 240ms cubic-bezier(0.23, 1, 0.32, 1)',
                }}
              >
                <Icon name={name + (selected ? 'On' : '')} size={20} />
              </span>
              {showLabel && (
                <span
                  style={{
                    width: selected ? labelW : 0,
                    marginLeft: selected ? (compact ? 5 : 6) : 0,
                    opacity: selected ? 1 : 0,
                    overflow: 'hidden',
                    transform: `translateX(${selected ? 0 : -6}px)`,
                    transition:
                      'width 260ms cubic-bezier(0.23, 1, 0.32, 1), opacity 200ms ease, margin-left 260ms ease, transform 240ms ease',
                  }}
                >
                  <T size={compact ? 12 : 13} font="Semi" numberOfLines={1}>
                    {name}
                  </T>
                </span>
              )}
            </button>
          );
        })}
      </div>
      <Tap
        label="Add expense"
        style={{ ...circle(fabSize, ink), ...shadow }}
        onPress={() => push('/entry')}
      >
        <Icon name="Plus" />
      </Tap>
    </div>
  );
}

export function Page({ title, action, children, gap = 10, detail = false }) {
  const { back } = useRouter();
  return (
    <div style={{ minHeight: '100vh', width: '100%', backgroundColor: bg }}>
      <div
        className={detail ? 'hp-detail-enter' : 'hp-page-enter'}
        style={{
          width: '100%',
          maxWidth: 520,
          margin: '0 auto',
          paddingLeft: 12,
          paddingRight: 12,
          paddingTop: 24,
          paddingBottom: detail ? 36 : 106,
          display: 'flex',
          flexDirection: 'column',
          gap,
        }}
      >
        <div style={{ ...between, height: detail ? 44 : 48, paddingLeft: 4, paddingRight: 4 }}>
          {detail && (
            <Tap label="Back" style={circle(44)} onPress={back}>
              <Icon name="Back" />
            </Tap>
          )}
          {typeof title === 'string' ? (
            <T size={detail ? 22 : 30} font="Title">
              {title}
            </T>
          ) : (
            title
          )}
          {action || (detail ? <div style={{ width: 44 }} /> : null)}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Badge({ name, size = 38 }) {
  const [color, fill] = {
    Food: ['#965423', '#fceee1'],
    Travel: ['#345788', '#e4edff'],
    Shopping: ['#753985', '#f3e6fa'],
    Bills: ['#896112', '#fff2cc'],
    Income: [green, '#e4f3e9'],
    Goal: [green, '#e4f3e9'],
  }[name] || [muted, bg];
  return (
    <div style={circle(size, fill)}>
      <Icon name={name} color={color} size={size * 0.46} />
    </div>
  );
}

export function Transaction({ entry, latest = false, showTime = false, semantic = false, onDelete }) {
  const { today } = useBook();
  const { push } = useRouter();
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startXRef = useRef(0);
  const movedRef = useRef(false);

  const income = entry.category === 'Income' || entry.type === 'income';
  const relative =
    entry.date === today ? 'today' : entry.date === shift(today, -1) ? 'yesterday' : label(entry.date);
  const time = formatEntryTime(entry.time);
  const displayName = entry.merchant || entry.note || entry.category || 'Uncategorized';
  const fxTag = entry.fxEstimated ? 'est. FX' : '';
  const subtitle = showTime
    ? [entry.category ?? 'Uncategorized', time, entry.account, fxTag].filter(Boolean).join(' · ')
    : `${latest ? 'Latest' : entry.category ?? 'Uncategorized'} · ${relative}${latest ? ', ' + time : ''}${fxTag ? ' · ' + fxTag : ''}`;
  const amountColor = income ? green : semantic ? red : ink;

  function onPointerDown(e) {
    if (!onDelete) return;
    startXRef.current = e.clientX;
    movedRef.current = false;
    setDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e) {
    if (!dragging || !onDelete) return;
    const dx = e.clientX - startXRef.current;
    if (Math.abs(dx) > 6) movedRef.current = true;
    setOffset(Math.max(-130, Math.min(0, dx)));
  }

  function onPointerUp() {
    if (!dragging || !onDelete) return;
    setDragging(false);
    if (offset <= -104) {
      setOffset(0);
      onDelete(entry.id);
    } else if (offset <= -44) {
      setOffset(-76);
    } else {
      setOffset(0);
    }
  }

  const rowContent = (
    <Tap
      onPress={() => {
        if (movedRef.current) {
          movedRef.current = false;
          return;
        }
        if (offset < 0) {
          setOffset(0);
          return;
        }
        push({ pathname: '/entry', params: { id: entry.id } });
      }}
      style={{
        ...row,
        position: 'relative',
        zIndex: 1,
        width: '100%',
        minHeight: latest ? 62 : 58,
        backgroundColor: 'white',
        borderRadius: 20,
        paddingLeft: 14,
        paddingRight: 14,
        gap: 12,
        transform: `translateX(${offset}px)`,
        transition: dragging ? 'none' : 'transform 180ms cubic-bezier(0.23, 1, 0.32, 1)',
        touchAction: onDelete ? 'pan-y' : 'auto',
      }}
    >
      <Badge name={entry.icon ?? entry.category ?? 'Other'} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
        <T numberOfLines={1} font="Medium" style={{ maxWidth: '100%' }}>
          {displayName}
        </T>
        <T size={12} color={muted} numberOfLines={1} style={{ maxWidth: '100%' }}>
          {subtitle}
        </T>
      </div>
      <T
        size={13}
        font="Semi"
        color={amountColor}
        style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}
      >
        {income ? '+' : '−'}
        {formatAmount(entry.amount, entry.currency || 'INR')}
      </T>
    </Tap>
  );

  if (!onDelete) return rowContent;

  return (
    <div
      style={{ position: 'relative', borderRadius: 20, overflow: 'hidden', backgroundColor: red }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <Tap
        label="Delete entry"
        onPress={() => {
          setOffset(0);
          onDelete(entry.id);
        }}
        style={{
          ...center,
          position: 'absolute',
          right: 0,
          top: 0,
          bottom: 0,
          width: 76,
          backgroundColor: red,
        }}
      >
        <T size={12} font="Semi" color="white">
          Delete
        </T>
      </Tap>
      {rowContent}
    </div>
  );
}

export function DayGroupedLog({ entries, mainCurrency = 'INR', onDelete, emptyText = 'No entries found.' }) {
  const { today } = useBook();
  const groups = groupEntriesByDay(entries, mainCurrency);

  if (!groups.length) {
    return (
      <T color={muted} style={{ margin: 12 }}>
        {emptyText}
      </T>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {groups.map((group) => {
        const heading =
          group.date === today
            ? 'Today'
            : group.date === shift(today, -1)
              ? 'Yesterday'
              : label(group.date);
        const netColor = group.netMinor > 0 ? green : group.netMinor < 0 ? red : muted;
        return (
          <div key={group.date} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ ...between, paddingLeft: 6, paddingRight: 6 }}>
              <T size={12} font="Semi" color={muted}>
                {heading}
              </T>
              <T
                size={12}
                font="Semi"
                color={netColor}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {group.netMinor > 0 ? '+' : group.netMinor < 0 ? '−' : ''}
                {formatAmount(Math.abs(group.netMinor), mainCurrency)}
              </T>
            </div>
            {group.entries.map((e) => (
              <Transaction key={e.id} entry={e} showTime semantic onDelete={onDelete} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function LogFilterSheet({
  filters,
  accounts = [],
  categories = [],
  tags = [],
  onApply,
  onClear,
}) {
  const [account, setAccount] = useState(filters.account || '');
  const [category, setCategory] = useState(filters.category || '');
  const [tag, setTag] = useState(filters.tag || '');
  const [minText, setMinText] = useState(
    filters.minMinor !== null && filters.minMinor !== undefined
      ? String(filters.minMinor / 100)
      : '',
  );
  const [maxText, setMaxText] = useState(
    filters.maxMinor !== null && filters.maxMinor !== undefined
      ? String(filters.maxMinor / 100)
      : '',
  );

  function chip(labelText, active, onPress) {
    return (
      <Tap
        key={labelText}
        onPress={onPress}
        style={{
          height: 32,
          paddingLeft: 12,
          paddingRight: 12,
          borderRadius: 16,
          backgroundColor: active ? ink : '#f4f5f7',
          ...row,
          flexShrink: 0,
        }}
      >
        <T size={12} font="Medium" color={active ? 'white' : ink}>
          {labelText}
        </T>
      </Tap>
    );
  }

  function apply() {
    const minMinor = minText.trim() ? paise(minText.trim()) : null;
    const maxMinor = maxText.trim() ? paise(maxText.trim()) : null;
    onApply({
      account,
      category,
      tag,
      minMinor: minMinor === null ? null : minMinor,
      maxMinor: maxMinor === null ? null : maxMinor,
    });
  }

  return (
    <>
      {accounts.length > 0 && (
        <>
          <T size={12} color={muted}>
            Account
          </T>
          <div className="hp-scroll-x" style={{ ...row, gap: 6 }}>
            {chip('All', !account, () => setAccount(''))}
            {accounts.map((a) => chip(a, account === a, () => setAccount(account === a ? '' : a)))}
          </div>
        </>
      )}

      {categories.length > 0 && (
        <>
          <T size={12} color={muted}>
            Category
          </T>
          <div className="hp-scroll-x" style={{ ...row, gap: 6 }}>
            {chip('All', !category, () => setCategory(''))}
            {categories.map((c) => chip(c, category === c, () => setCategory(category === c ? '' : c)))}
          </div>
        </>
      )}

      {tags.length > 0 && (
        <>
          <T size={12} color={muted}>
            Tag
          </T>
          <div className="hp-scroll-x" style={{ ...row, gap: 6 }}>
            {chip('All', !tag, () => setTag(''))}
            {tags.map((t) => chip('#' + t, tag === t, () => setTag(tag === t ? '' : t)))}
          </div>
        </>
      )}

      <T size={12} color={muted}>
        Amount range
      </T>
      <div style={{ ...row, gap: 8 }}>
        <div style={{ flex: 1 }}>
          <Field
            placeholder="Min"
            inputMode="decimal"
            value={minText}
            onChangeText={setMinText}
          />
        </div>
        <div style={{ flex: 1 }}>
          <Field
            placeholder="Max"
            inputMode="decimal"
            value={maxText}
            onChangeText={setMaxText}
          />
        </div>
      </div>

      <div style={{ ...between, gap: 8 }}>
        <Button light style={{ flex: 1 }} onPress={onClear}>
          Clear
        </Button>
        <Button style={{ flex: 1 }} onPress={apply}>
          Apply filters
        </Button>
      </div>
    </>
  );
}

export function Snackbar({ message, actionLabel, onAction }) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        ...between,
        ...shadow,
        position: 'fixed',
        bottom: 94,
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'calc(100% - 24px)',
        maxWidth: 460,
        backgroundColor: ink,
        borderRadius: 24,
        padding: '12px 12px 12px 18px',
        gap: 12,
        zIndex: 90,
        animation: 'hpSheetIn 200ms cubic-bezier(0.23, 1, 0.32, 1) both',
      }}
    >
      <T size={13} font="Medium" color="white" numberOfLines={1} style={{ flex: 1 }}>
        {message}
      </T>
      {actionLabel && (
        <Tap
          onPress={onAction}
          style={{
            backgroundColor: 'white',
            borderRadius: 18,
            padding: '7px 14px',
            flexShrink: 0,
          }}
        >
          <T size={12} font="Semi" color={ink}>
            {actionLabel}
          </T>
        </Tap>
      )}
    </div>
  );
}

export function CurrencyPickerSheet({ value, onSelect }) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const filtered = ISO_CURRENCIES.filter((c) =>
    `${c.code} ${c.name} ${c.symbol}`.toLowerCase().includes(needle),
  );
  return (
    <>
      <Field placeholder="Search all ISO currencies (e.g. USD, EUR, JPY)" value={query} onChangeText={setQuery} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 320, overflowY: 'auto' }}>
        {filtered.map((c) => (
          <Button key={c.code} light={c.code !== value} onPress={() => onSelect(c.code)}>
            {c.symbol} · {c.code} — {c.name}
          </Button>
        ))}
        {filtered.length === 0 && (
          <T size={13} color={muted} style={{ textAlign: 'center', padding: 12 }}>
            No matching currency.
          </T>
        )}
      </div>
    </>
  );
}
