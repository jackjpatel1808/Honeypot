import { useEffect, useRef, useState } from 'react';
import { T, center, between, row, ink, muted, blue, red, green, bg } from './ui';
import { label, money, colors, sum, categories as defaultCategories } from './money';
import { formatAmount } from './domain/entryDraft';

export function Ring({ fraction, size = 54, color = 'white', track = '#ffffff55', stroke = 5 }) {
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const dash = length * Math.min(1, Math.max(0, fraction));
  return (
    <div style={{ ...center, position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ position: 'absolute', inset: 0 }}>
        <circle cx={size / 2} cy={size / 2} r={radius} stroke={track} fill="none" strokeWidth={stroke} />
        {fraction > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={color}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${length}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <T font="Semi" size={size * 0.22} color={color === 'white' ? 'white' : ink}>
        {Math.round(fraction * 100)}%
      </T>
    </div>
  );
}

export function Stripe({ id, orange = false }) {
  return (
    <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, display: 'block' }}>
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" width="5.657" height="5.657">
          <rect width="5.657" height="5.657" fill={orange ? '#f8bd92' : '#7db1da'} />
          <path
            d="M-3 3L3 -3M-3 8.657L8.657 -3M2.657 8.657L8.657 2.657"
            stroke={orange ? '#ee7a35' : '#1f74b8'}
            strokeWidth="2"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

const barColors = ['#cfe1ef', '#a9cce4', '#e1e9ef', '#e1e9ef', '#cfe1ef', '#cfe1ef', '#a9cce4'];

export function Bars({ week, small = false, initialSelected, currency }) {
  const fmt = currency ? (v) => formatAmount(v, currency) : money;
  const fallback = initialSelected ?? Math.min(week.length - 1, small ? 4 : week.length - 1);
  const [pinned, setPinned] = useState(fallback);
  const [hovered, setHovered] = useState(null);
  const active = Math.min(week.length - 1, Math.max(0, hovered ?? pinned));
  const max = Math.max(1, ...week.map((d) => d.amount));
  const barArea = small ? 90 : 120;
  const pillHeight = small ? 18 : 22;
  const labelHeight = small ? 0 : 22;
  const topPad = pillHeight + 6;
  return (
    <div
      style={{
        ...row,
        gap: small ? 6 : 8,
        height: topPad + barArea + labelHeight,
        paddingTop: topPad,
        alignItems: 'flex-end',
        width: '100%',
      }}
    >
      {week.map(({ date, amount, axisLabel }, i) => {
        const isActive = active === i;
        const barHeight = Math.max(3, Math.round((amount / max) * barArea));
        const edgeStyle =
          i === 0
            ? { left: 0 }
            : i === week.length - 1
              ? { right: 0 }
              : { left: '50%', transform: 'translateX(-50%)' };
        const bottomLabel = axisLabel || label(date, { weekday: 'short' });
        return (
          <button
            key={date}
            type="button"
            aria-label={`${axisLabel || label(date)} ${fmt(amount)}`}
            aria-pressed={isActive}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered((prev) => (prev === i ? null : prev))}
            onClick={() => setPinned(i)}
            className="hp-tap"
            style={{
              flex: 1,
              minWidth: 0,
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 6,
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '100%',
                height: barHeight,
                display: 'flex',
                alignItems: 'center',
                overflow: 'visible',
              }}
            >
              {isActive && (
                <div
                  style={{
                    ...center,
                    ...edgeStyle,
                    position: 'absolute',
                    bottom: barHeight + 6,
                    borderRadius: 11,
                    backgroundColor: ink,
                    height: pillHeight,
                    paddingLeft: 7,
                    paddingRight: 7,
                    minWidth: 46,
                    zIndex: 4,
                    pointerEvents: 'none',
                  }}
                >
                  <T size={10} font="Semi" numberOfLines={1} color="white">
                    {fmt(amount)}
                  </T>
                </div>
              )}
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: barHeight,
                  borderRadius: small ? 10 : 13,
                  overflow: 'hidden',
                  opacity: isActive ? 1 : 0.62,
                  backgroundColor: barColors[i % 7],
                }}
              >
                {isActive && <Stripe id={small ? 'intro' : 'selected'} />}
              </div>
            </div>
            {!small && (
              <T
                color={isActive ? ink : muted}
                font={isActive ? 'Semi' : 'Geist'}
                size={12}
                numberOfLines={1}
                style={{ lineHeight: '16px' }}
              >
                {bottomLabel}
              </T>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function BudgetGauge({ percent, budget, spent, currency }) {
  const fmt = currency ? (v) => formatAmount(v, currency) : money;
  const [active, setActive] = useState(false);
  const stops = Math.round(Math.min(100, percent) * 0.28);
  const actualSpent = spent ?? Math.round((budget * percent) / 100);
  const left = budget - actualSpent;
  return (
    <div
      onMouseEnter={() => setActive(true)}
      onMouseLeave={() => setActive(false)}
      onTouchStart={() => setActive(true)}
      onTouchEnd={() => setActive(false)}
      style={{
        position: 'relative',
        margin: '0 auto',
        width: 260,
        height: 132,
        cursor: 'pointer',
      }}
    >
      <svg width={260} height={132} style={{ display: 'block', pointerEvents: 'none' }}>
        <defs>
          <linearGradient id="budget" x1="0%" x2="100%" y1="0%" y2="0%">
            <stop offset="0" stopColor={active ? '#9f4005' : '#b4500f'} />
            <stop offset="1" stopColor={active ? '#f98f32' : '#f6a45c'} />
          </linearGradient>
        </defs>
        {Array.from({ length: 28 }, (_, i) => {
          const a = Math.PI * (1 - i / 27);
          const lit = i < stops;
          return (
            <line
              key={i}
              x1={130 + 85 * Math.cos(a)}
              x2={130 + (active && lit ? 119 : 115) * Math.cos(a)}
              y1={124 - 85 * Math.sin(a)}
              y2={124 - (active && lit ? 119 : 115) * Math.sin(a)}
              strokeWidth={active && lit ? 7 : 6}
              stroke={lit ? 'url(#budget)' : '#ecedef'}
            />
          );
        })}
      </svg>
      <div
        style={{
          ...center,
          flexDirection: 'column',
          position: 'absolute',
          bottom: 0,
          width: '100%',
          pointerEvents: 'none',
        }}
      >
        <T font="Semi" size={active ? 26 : 32} numberOfLines={1} style={{ lineHeight: '36px' }}>
          {active ? fmt(Math.abs(left)) : percent + '%'}
        </T>
        <T
          color={active ? (left < 0 ? red : green) : muted}
          font={active ? 'Medium' : 'Geist'}
          size={12}
          style={{ lineHeight: '16px' }}
        >
          {active ? (left < 0 ? 'over budget' : 'left of ' + fmt(budget)) : 'of ' + fmt(budget)}
        </T>
      </div>
    </div>
  );
}

function sliceAt(x, y, used) {
  const spent = sum(used);
  if (!spent) return null;
  const dx = x - 98;
  const dy = y - 98;
  const dist = Math.hypot(dx, dy);
  if (dist < 46 || dist > 98) return null;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  let rel = (angle + 80) % 360;
  if (rel < 0) rel += 360;
  const visible = used.filter(Boolean).length;
  const circ = 2 * Math.PI * 76;
  const room = Math.max(0, circ - visible * 26);
  const gapDeg = (26 * 180) / (Math.PI * 76);
  const pxToDeg = 180 / (Math.PI * 76);
  let cursor = 0;
  for (let i = 0; i < used.length; i++) {
    const amount = used[i];
    if (!amount) continue;
    const lenDeg = (room * amount * pxToDeg) / spent;
    const end = cursor + lenDeg + gapDeg;
    if (rel >= cursor && rel < end) return i;
    cursor = end;
  }
  return null;
}

export function SpendingRing({
  used,
  budget,
  names = defaultCategories,
  activeIndex,
  onActiveChange,
}) {
  const [localActive, setLocalActive] = useState(null);
  const active = activeIndex !== undefined ? activeIndex : localActive;
  const setActive = (next) => {
    if (onActiveChange) onActiveChange(next);
    else setLocalActive(next);
  };
  const spent = sum(used);
  const visible = used.filter(Boolean).length;
  const room = Math.max(0, 2 * Math.PI * 76 - visible * 26);
  const selectedAmount = active !== null && active >= 0 ? used[active] : null;
  const selectedName = active !== null && active >= 0 ? names[active] : null;
  const selectedShare = selectedAmount && spent ? Math.round((selectedAmount / spent) * 100) : 0;

  return (
    <div
      style={{ ...center, position: 'relative', height: 196, width: 196, cursor: 'pointer' }}
      role="img"
      aria-label={
        selectedName
          ? `${selectedName} ${money(selectedAmount)}, ${selectedShare}% of spent`
          : `${money(spent)} of ${money(budget)}`
      }
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setActive(sliceAt(e.clientX - rect.left, e.clientY - rect.top, used));
      }}
      onMouseLeave={() => setActive(null)}
    >
      <svg width={196} height={196} style={{ display: 'block', pointerEvents: 'none' }}>
        <circle
          cx={98}
          cy={98}
          r={57}
          stroke="#dddfe3"
          strokeWidth={7}
          fill="none"
          strokeDasharray="1.5 4.5"
        />
        {!spent && <circle cx={98} cy={98} r={76} stroke="#ecedef" strokeWidth={22} fill="none" />}
        {used.map((amount, i) => {
          if (!amount) return null;
          const preceding = used.slice(0, i).filter(Boolean);
          const arc = (room * sum(preceding)) / spent + 26 * preceding.length;
          const start = -80 + (arc * 180) / (Math.PI * 76);
          const length = (room * amount) / spent;
          const isActive = active === i;
          return (
            <circle
              key={i}
              cx={98}
              cy={98}
              r={76}
              fill="none"
              stroke={colors[i % colors.length]}
              strokeLinecap="round"
              strokeWidth={isActive ? 26 : 22}
              opacity={active === null || isActive ? 1 : 0.35}
              strokeDasharray={`${length} 500`}
              transform={`rotate(${start} 98 98)`}
              style={{ transition: 'opacity 180ms ease, stroke-width 180ms ease' }}
            />
          );
        })}
      </svg>
      <div
        style={{
          ...center,
          flexDirection: 'column',
          position: 'absolute',
          inset: 0,
          paddingLeft: 32,
          paddingRight: 32,
          gap: 2,
          pointerEvents: 'none',
        }}
      >
        {selectedName ? (
          <>
            <div style={{ ...row, gap: 5 }}>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: colors[active % colors.length],
                }}
              />
              <T size={12} font="Medium" color={muted} numberOfLines={1}>
                {selectedName}
              </T>
            </div>
            <T size={22} font="Semi" numberOfLines={1}>
              {money(selectedAmount)}
            </T>
            <T size={11} color={muted}>
              {selectedShare}% of spent
            </T>
          </>
        ) : (
          <>
            <T size={24} font="Semi" numberOfLines={1}>
              {money(spent)}
            </T>
            <T size={12} color={muted}>
              of {money(budget)}
            </T>
          </>
        )}
      </div>
    </div>
  );
}

export function Ticks({ value, color = blue, count = 55, height = 12 }) {
  const filled = Math.round(value * count);
  return (
    <div style={{ ...row, height, gap: 3, width: '100%' }}>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          style={{
            flex: 1,
            height,
            backgroundColor: i < filled ? color : '#e3e6e9',
          }}
        />
      ))}
    </div>
  );
}

export function BudgetLineChart({ forecast, currency = 'INR', showReset = true }) {
  const containerRef = useRef(null);
  const [width, setWidth] = useState(334);
  const [hovered, setHovered] = useState(null);
  const [pinned, setPinned] = useState(null);

  useEffect(() => {
    const sync = () => {
      if (containerRef.current) setWidth(containerRef.current.clientWidth || 334);
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  const series = forecast?.series || [];
  if (!series.length) return null;

  const totalDays = series.length;
  const max = Math.max(
    forecast.limitMinor || 0,
    ...series.map((pt) => pt.value),
    1,
  );
  const floor = Math.min(0, forecast.projectedEndMinor || 0, ...series.map((pt) => pt.value));
  const span = Math.max(1, max - floor);
  const padX = 8;
  const plotW = Math.max(100, width - padX * 2);
  const y = (v) => 16 + (130 * (max - v)) / span;
  const x = (i) => padX + (plotW * i) / Math.max(1, totalDays - 1);

  const mapped = series.map((pt) => ({ ...pt, cx: x(pt.i), cy: y(pt.value) }));
  const actual = mapped.filter((pt) => !pt.isProjected);
  const projected = mapped.filter((pt) => pt.isProjected);
  const lastActual = actual.at(-1) || mapped[0];
  const lastPoint = mapped.at(-1);
  const zeroY = y(0);

  const activeIdx = hovered ?? pinned;
  const activePt = activeIdx !== null ? mapped[activeIdx] : null;
  const resetZoneX = Math.max(0, width - 66);

  const fmt = (v) => `${v < 0 ? '−' : ''}${formatAmount(Math.abs(v), currency)}`;
  const pillText = activePt
    ? `${label(activePt.date)} · ${fmt(activePt.value)}`
    : `${forecast.projectedEndMinor < 0 ? 'Short ' : 'End '}${fmt(forecast.projectedEndMinor)}`;
  const pillW = Math.min(width, Math.max(96, pillText.length * 6.5 + 18));
  const pillAnchor = activePt ? activePt.cx : lastPoint.cx - 24;
  const pillLeft = Math.max(0, Math.min(width - pillW, pillAnchor - pillW / 2));
  const pillTop = activePt
    ? Math.max(2, activePt.cy - 34)
    : Math.max(38, Math.min(126, lastPoint.cy + 10));

  const projectedPath = projected.length
    ? `M${lastActual.cx} ${lastActual.cy} L${projected.map((pt) => `${pt.cx} ${pt.cy}`).join(' L')}`
    : '';

  return (
    <div ref={containerRef} style={{ marginTop: 10, position: 'relative', width: '100%' }}>
      <div style={{ height: 164, position: 'relative' }}>
        <svg width={width} height={164} style={{ display: 'block' }}>
          {[16, 81, 146].map((n) => (
            <line key={n} x1={0} x2={width} y1={n} y2={n} stroke="#ecedef" />
          ))}
          {floor < 0 && (
            <line
              x1={0}
              x2={width}
              y1={zeroY}
              y2={zeroY}
              stroke="#b21d3b44"
              strokeDasharray="4 4"
            />
          )}
          {showReset && <rect x={resetZoneX} y={0} width={58} height={158} rx={14} fill="#fcede4" />}
          {actual.length > 0 && (
            <path
              d={`M${padX} ${y(forecast.limitMinor)} L${actual.map((pt) => `${pt.cx} ${pt.cy}`).join(' L')}`}
              fill="none"
              stroke={blue}
              strokeWidth={3}
              strokeLinejoin="round"
            />
          )}
          {projectedPath && (
            <>
              <path
                d={projectedPath}
                stroke={blue}
                opacity={0.1}
                strokeWidth={20}
                strokeLinecap="round"
                fill="none"
              />
              <path
                d={projectedPath}
                stroke={forecast.projectedEndMinor < 0 ? red : blue}
                fill="none"
                strokeDasharray="1 7"
                strokeLinecap="round"
                strokeWidth={3}
              />
            </>
          )}
          {activePt && (
            <line
              x1={activePt.cx}
              x2={activePt.cx}
              y1={12}
              y2={150}
              stroke="#11121433"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}
          <circle cx={lastActual.cx} cy={lastActual.cy} r={6} fill="white" stroke={blue} strokeWidth={3} />
          {projected.length > 0 && (
            <circle
              cx={lastPoint.cx}
              cy={lastPoint.cy}
              r={6}
              fill={forecast.projectedEndMinor < 0 ? red : '#ee7a35'}
              stroke="white"
              strokeWidth={3}
            />
          )}
          {activePt && (
            <circle
              cx={activePt.cx}
              cy={activePt.cy}
              r={7}
              fill={activePt.isProjected ? (forecast.projectedEndMinor < 0 ? red : '#ee7a35') : blue}
              stroke="white"
              strokeWidth={3}
            />
          )}
        </svg>

        <div style={{ ...row, position: 'absolute', inset: 0 }}>
          {mapped.map((pt) => (
            <button
              key={pt.date}
              type="button"
              aria-label={`${label(pt.date)} ${fmt(pt.value)}`}
              onMouseEnter={() => setHovered(pt.i)}
              onMouseLeave={() => setHovered((prev) => (prev === pt.i ? null : prev))}
              onClick={() => setPinned((prev) => (prev === pt.i ? null : pt.i))}
              className="hp-tap"
              style={{ flex: 1, height: '100%' }}
            />
          ))}
        </div>

        {showReset && !activePt && (
          <T
            style={{
              position: 'absolute',
              top: 4,
              right: 12,
              padding: '3px 10px',
              borderRadius: 16,
              backgroundColor: bg,
              pointerEvents: 'none',
            }}
            size={11}
            font="Medium"
          >
            Reset
          </T>
        )}

        <T
          color="white"
          font="Medium"
          size={11}
          numberOfLines={1}
          style={{
            position: 'absolute',
            left: pillLeft,
            top: pillTop,
            backgroundColor: ink,
            borderRadius: 16,
            padding: '4px 9px',
            pointerEvents: 'none',
          }}
        >
          {pillText}
        </T>
      </div>

      <div style={{ ...between, position: 'relative', marginTop: 4 }}>
        <T size={11} color={muted}>
          {label(forecast.period.start)}
        </T>
        <T
          style={{
            position: 'absolute',
            left: `${Math.max(17, Math.min(70, (lastActual.cx / width) * 100 - 5))}%`,
          }}
          size={11}
          color={muted}
        >
          Today
        </T>
        <T size={11} color="#b4500f">
          {label(forecast.period.end)}
        </T>
      </div>
    </div>
  );
}
