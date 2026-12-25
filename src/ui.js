import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  TextInput,
  ScrollView,
  StyleSheet,
  Modal,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
  Animated,
  Easing,
  AccessibilityInfo,
} from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Defs, RadialGradient, Stop, Rect } from 'react-native-svg';
import Home from '../assets/figma/home.svg';
import History from '../assets/figma/history.svg';
import Insights from '../assets/figma/insights.svg';
import Budgets from '../assets/figma/budgets.svg';
import InsightsOn from '../assets/figma/insights-on.svg';
import BudgetsOn from '../assets/figma/budgets-on.svg';
import Plus from '../assets/figma/plus.svg';
import Back from '../assets/figma/back.svg';
import Add from '../assets/figma/add.svg';
import Next from '../assets/figma/next.svg';
import Down from '../assets/figma/down.svg';
import { money, label, shift } from './money';
import { useBook } from './store';

export const ink = '#111214',
  muted = '#60646c',
  bg = '#f2f2f0',
  green = '#147a3d',
  blue = '#2457c5',
  red = '#b21d3b';
export const row = { flexDirection: 'row', alignItems: 'center' };
export const between = { ...row, justifyContent: 'space-between' };
export const center = { justifyContent: 'center', alignItems: 'center' };
export const card = { backgroundColor: 'white', borderRadius: 26, padding: 16 };
export const shadow = { boxShadow: '0 14px 30px rgba(17,18,20,0.22)' };
export const circle = (size, color = 'white') => ({
  ...center,
  width: size,
  height: size,
  borderRadius: size / 2,
  backgroundColor: color,
});
const figma = { Home, History, Insights, Budgets, InsightsOn, BudgetsOn, Plus, Back, Add, Next, Down };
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
};
export function Icon({ name, size = 18, color = ink }) {
  const Asset = figma[name];
  if (Asset) return <Asset />;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        stroke={color}
        strokeWidth={name === 'Other' ? 3 : 1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={['HomeOn', 'Spark'].includes(name) ? color : 'none'}
      />
    </Svg>
  );
}
export function T({ children, size = 14, font = 'Geist', color = ink, style, ...props }) {
  return (
    <Text
      style={[{ fontFamily: font, fontSize: size, color, includeFontPadding: false }, style]}
      {...props}
    >
      {children}
    </Text>
  );
}
const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
const pressMotion =
  Platform.OS === 'web'
    ? {
        cursor: 'pointer',
        transitionProperty: 'transform, opacity, background-color',
        transitionDuration: '160ms',
        transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
      }
    : null;
export function Tap({ onPress, children, style, label, disabled, ...props }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        style,
        pressMotion,
        {
          opacity: disabled ? 0.45 : pressed ? 0.86 : 1,
          transform: [{ scale: !disabled && pressed ? 0.97 : 1 }],
        },
      ]}
      {...props}
    >
      {children}
    </Pressable>
  );
}
export function Button({ children, light, style, ...props }) {
  return (
    <Tap
      style={[
        center,
        { height: 54, borderRadius: 30, backgroundColor: light ? bg : ink, paddingHorizontal: 12 },
        style,
      ]}
      {...props}
    >
      <T size={15} font="Medium" color={light ? ink : 'white'}>
        {children}
      </T>
    </Tap>
  );
}
export function Field({ title, style, ...props }) {
  return (
    <View style={{ gap: 6 }}>
      {title && (
        <T size={13} color={muted}>
          {title}
        </T>
      )}
      <TextInput
        accessibilityLabel={title || props.placeholder}
        placeholderTextColor={muted}
        maxLength={64}
        style={[
          {
            backgroundColor: '#f4f5f7',
            borderRadius: 14,
            padding: 13,
            fontFamily: 'Geist',
            fontSize: 16,
            color: ink,
            minHeight: 48,
          },
          style,
        ]}
        {...props}
      />
    </View>
  );
}
export function Sheet({ title, onClose, children }) {
  const insets = useSafeAreaInsets();
  const closingRef = useRef(false);
  const [backdrop] = useState(() => new Animated.Value(0));
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.parallel([
      Animated.timing(backdrop, { toValue: 1, duration: 220, easing: easeOut, useNativeDriver }),
      Animated.timing(progress, { toValue: 1, duration: 260, easing: easeOut, useNativeDriver }),
    ]).start();
  }, [backdrop, progress]);
  function dismiss() {
    if (closingRef.current) return;
    closingRef.current = true;
    Animated.parallel([
      Animated.timing(backdrop, { toValue: 0, duration: 160, easing: easeOut, useNativeDriver }),
      Animated.timing(progress, { toValue: 0, duration: 170, easing: easeOut, useNativeDriver }),
    ]).start(() => {
      onClose?.();
    });
  }
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [64, 0] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] });
  return (
    <Modal transparent animationType="none" onRequestClose={dismiss}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, justifyContent: 'flex-end' }}
      >
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: '#11121466', opacity: backdrop },
          ]}
        >
          <Pressable accessibilityLabel="Dismiss" onPress={dismiss} style={StyleSheet.absoluteFill} />
        </Animated.View>
        <Animated.View
          style={{
            backgroundColor: 'white',
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            width: '100%',
            maxWidth: 500,
            alignSelf: 'center',
            maxHeight: '92%',
            opacity: progress,
            transform: [{ translateY }, { scale }],
          }}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 22, paddingBottom: Math.max(insets.bottom, 22), gap: 14 }}
          >
            <View style={between}>
              <T font="Title" size={26}>
                {title}
              </T>
              <Tap label="Close" onPress={dismiss} style={circle(38, bg)}>
                <T size={22}>×</T>
              </Tap>
            </View>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function Segments({ options, value, onChange, dark = false }) {
  const [trackWidth, setTrackWidth] = useState(0);
  const selectedIndex = Math.max(0, options.indexOf(value));
  const thumbX = useState(() => new Animated.Value(0))[0];
  const pad = 3;
  const itemWidth = trackWidth > pad * 2 ? (trackWidth - pad * 2) / Math.max(1, options.length) : 0;
  useEffect(() => {
    if (!itemWidth) return;
    Animated.timing(thumbX, {
      toValue: selectedIndex * itemWidth,
      duration: 210,
      easing: easeOut,
      useNativeDriver,
    }).start();
  }, [selectedIndex, itemWidth, thumbX]);
  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - trackWidth) > 0.5) {
          thumbX.setValue(selectedIndex * ((w - pad * 2) / Math.max(1, options.length)));
          setTrackWidth(w);
        }
      }}
      style={[
        row,
        {
          position: 'relative',
          backgroundColor: dark ? '#ffffffaa' : '#e9e9e7',
          borderRadius: 30,
          padding: pad,
        },
      ]}
    >
      {itemWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: pad,
            top: pad,
            bottom: pad,
            width: itemWidth,
            borderRadius: 26,
            backgroundColor: dark ? ink : 'white',
            transform: [{ translateX: thumbX }],
          }}
        />
      )}
      {options.map((option) => (
        <Tap
          key={option}
          onPress={() => onChange(option)}
          accessibilityState={{ selected: value === option }}
          style={[
            center,
            {
              height: dark ? 44 : 38,
              flex: 1,
              paddingHorizontal: 14,
              borderRadius: 26,
              backgroundColor:
                itemWidth === 0 && value === option ? (dark ? ink : 'white') : 'transparent',
            },
          ]}
        >
          <T size={dark ? 13 : 12} font="Medium" color={dark && value === option ? 'white' : ink}>
            {option}
          </T>
        </Tap>
      ))}
    </View>
  );
}
export function Glow({ id, x, y, r, color, opacity = 1 }) {
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id={id} cx={x} cy={y} rx={r} ry={r} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={'url(#' + id + ')'} />
    </Svg>
  );
}
const orbPresets = [
  { color: '#ffffff', minOp: 0.24, maxOp: 0.42, sizeRatio: 0.85, ix: 0.85, iy: 0.14 },
  { color: '#e6f0ff', minOp: 0.2, maxOp: 0.36, sizeRatio: 0.78, ix: 0.16, iy: 0.24 },
  { color: '#ffffff', minOp: 0.16, maxOp: 0.32, sizeRatio: 0.68, ix: 0.52, iy: 0.42 },
];
const useNativeDriver = Platform.OS !== 'web';
const betweenRand = (min, max) => min + Math.random() * (max - min);
export function FloatingGlows({ prefix = 'orb', radius = 30 }) {
  const [size, setSize] = useState({ width: 360, height: 260 });
  const boundsRef = useRef(size);
  const [orbs] = useState(() =>
    orbPresets.map((preset) => ({
      preset,
      x: new Animated.Value(preset.ix * 360),
      y: new Animated.Value(preset.iy * 260),
      scale: new Animated.Value(1),
      opacity: new Animated.Value((preset.minOp + preset.maxOp) / 2),
    })),
  );
  useEffect(() => {
    let active = true;
    let reduced = false;
    const animations = new Map();
    const stopAll = () => {
      for (const anim of animations.values()) anim.stop();
      animations.clear();
    };
    const drift = (index) => {
      if (!active || reduced) return;
      const orb = orbs[index];
      const { width, height } = boundsRef.current;
      const duration = Math.round(betweenRand(3600, 6200));
      const padX = Math.min(24, width * 0.08);
      const targetX = betweenRand(padX, Math.max(padX, width - padX));
      const targetY = betweenRand(-height * 0.06, height * 0.62);
      const targetScale = betweenRand(0.9, 1.32);
      const targetOpacity = betweenRand(orb.preset.minOp, orb.preset.maxOp);
      const easing = Easing.inOut(Easing.sin);
      const anim = Animated.parallel([
        Animated.timing(orb.x, { toValue: targetX, duration, easing, useNativeDriver }),
        Animated.timing(orb.y, { toValue: targetY, duration, easing, useNativeDriver }),
        Animated.timing(orb.scale, { toValue: targetScale, duration, easing, useNativeDriver }),
        Animated.timing(orb.opacity, { toValue: targetOpacity, duration, easing, useNativeDriver }),
      ]);
      animations.set(index, anim);
      anim.start(({ finished }) => {
        if (finished && active && !reduced) drift(index);
      });
    };
    const startAll = () => {
      orbs.forEach((_, i) => drift(i));
    };
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (!active) return;
        reduced = !!value;
        if (!reduced) startAll();
      })
      .catch(() => {
        if (active) startAll();
      });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      reduced = !!value;
      if (reduced) {
        stopAll();
        const { width, height } = boundsRef.current;
        orbs.forEach((orb) => {
          orb.x.setValue(orb.preset.ix * width);
          orb.y.setValue(orb.preset.iy * height);
          orb.scale.setValue(1);
          orb.opacity.setValue((orb.preset.minOp + orb.preset.maxOp) / 2);
        });
      } else {
        startAll();
      }
    });
    return () => {
      active = false;
      stopAll();
      sub.remove();
    };
  }, [orbs]);
  function onLayout(event) {
    const { width, height } = event.nativeEvent.layout;
    if (!width || !height) return;
    boundsRef.current = { width, height };
    setSize((prev) =>
      Math.abs(prev.width - width) > 2 || Math.abs(prev.height - height) > 2 ? { width, height } : prev,
    );
  }
  const base = Math.max(size.width, size.height);
  return (
    <View
      pointerEvents="none"
      onLayout={onLayout}
      style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}
    >
      {orbs.map((orb, i) => {
        const d = Math.round(base * orb.preset.sizeRatio);
        const gradId = prefix + '-glow-' + i;
        return (
          <Animated.View
            key={gradId}
            style={{
              position: 'absolute',
              left: -d / 2,
              top: -d / 2,
              width: d,
              height: d,
              opacity: orb.opacity,
              transform: [{ translateX: orb.x }, { translateY: orb.y }, { scale: orb.scale }],
            }}
          >
            <Svg width={d} height={d}>
              <Defs>
                <RadialGradient id={gradId} cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor={orb.preset.color} stopOpacity={1} />
                  <Stop offset="0.45" stopColor={orb.preset.color} stopOpacity={0.38} />
                  <Stop offset="1" stopColor={orb.preset.color} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect width={d} height={d} fill={'url(#' + gradId + ')'} />
            </Svg>
          </Animated.View>
        );
      })}
    </View>
  );
}
export const tabs = ['Home', 'Insights', 'History', 'Budgets'];
export function back() {
  if (router.canGoBack()) router.back();
  else router.replace('/home');
}
const tabLabelWidths = {
  Home: { compact: 46, regular: 52 },
  Insights: { compact: 56, regular: 64 },
  History: { compact: 52, regular: 60 },
  Budgets: { compact: 56, regular: 64 },
};
export function FloatingNav({ activeTab, visible }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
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
  const targetX = pad + activeIdx * (inactiveW + gap);
  const targetW = activeWidths[activeIdx];
  const bottom = Math.max(20, insets.bottom);

  const [show] = useState(() => new Animated.Value(visible ? 1 : 0));
  const [pillX] = useState(() => new Animated.Value(targetX));
  const [pillW] = useState(() => new Animated.Value(targetW));
  const [weights] = useState(() =>
    tabs.map((_, i) => new Animated.Value(i === activeIdx ? 1 : 0)),
  );
  const reducedRef = useRef(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) reducedRef.current = !!value;
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      reducedRef.current = !!value;
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (reducedRef.current) {
      show.setValue(visible ? 1 : 0);
      return;
    }
    Animated.spring(show, {
      toValue: visible ? 1 : 0,
      stiffness: visible ? 320 : 380,
      damping: visible ? 28 : 34,
      mass: 0.9,
      useNativeDriver,
    }).start();
  }, [visible, show]);

  useEffect(() => {
    if (reducedRef.current) {
      pillX.setValue(targetX);
      pillW.setValue(targetW);
      weights.forEach((w, i) => w.setValue(i === activeIdx ? 1 : 0));
      return;
    }
    const spring = { stiffness: 360, damping: 32, mass: 0.88, useNativeDriver: false };
    Animated.parallel([
      Animated.spring(pillX, { toValue: targetX, ...spring }),
      Animated.spring(pillW, { toValue: targetW, ...spring }),
      ...weights.map((w, i) =>
        Animated.spring(w, { toValue: i === activeIdx ? 1 : 0, ...spring }),
      ),
    ]).start();
  }, [activeIdx, targetX, targetW, pillX, pillW, weights]);

  const translateY = show.interpolate({ inputRange: [0, 1], outputRange: [28, 0] });
  const scale = show.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] });
  return (
    <Animated.View
      pointerEvents={visible ? 'box-none' : 'none'}
      style={[
        row,
        {
          position: 'absolute',
          bottom,
          alignSelf: 'center',
          gap: outerGap,
          opacity: show,
          transform: [{ translateY }, { scale }],
          zIndex: 20,
        },
      ]}
    >
      <View
        style={[
          row,
          shadow,
          {
            position: 'relative',
            backgroundColor: ink,
            padding: pad,
            gap,
            borderRadius: 36,
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: pad,
            height: slotHeight,
            left: pillX,
            width: pillW,
            borderRadius: slotHeight / 2,
            backgroundColor: 'white',
          }}
        />
        {tabs.map((name, i) => {
          const selected = i === activeIdx;
          const labelW = tabLabelWidths[name][compact ? 'compact' : 'regular'];
          const slotW = weights[i].interpolate({
            inputRange: [0, 1],
            outputRange: [inactiveW, activeWidths[i]],
          });
          const labelBoxW = weights[i].interpolate({
            inputRange: [0, 1],
            outputRange: [0, labelW],
          });
          const labelGap = weights[i].interpolate({
            inputRange: [0, 1],
            outputRange: [0, compact ? 5 : 6],
          });
          const labelOpacity = weights[i].interpolate({
            inputRange: [0, 0.35, 1],
            outputRange: [0, 0, 1],
          });
          const labelShift = weights[i].interpolate({
            inputRange: [0, 1],
            outputRange: [-6, 0],
          });
          const iconScale = weights[i].interpolate({
            inputRange: [0, 1],
            outputRange: [1, 1.05],
          });
          return (
            <Animated.View
              key={name}
              style={{
                width: slotW,
                height: slotHeight,
                borderRadius: slotHeight / 2,
                overflow: 'hidden',
              }}
            >
              <Pressable
                accessibilityRole="tab"
                accessibilityLabel={name}
                accessibilityState={{ selected }}
                onPress={() => {
                  if (!selected) router.replace('/' + name.toLowerCase());
                }}
                style={({ pressed }) => [
                  row,
                  center,
                  pressMotion,
                  {
                    width: '100%',
                    height: '100%',
                    opacity: pressed ? 0.78 : 1,
                    transform: [{ scale: pressed ? 0.94 : 1 }],
                  },
                ]}
              >
                <Animated.View style={{ transform: [{ scale: iconScale }] }}>
                  <Icon name={name + (selected ? 'On' : '')} size={20} />
                </Animated.View>
                {showLabel && (
                  <Animated.View
                    pointerEvents="none"
                    style={{
                      width: labelBoxW,
                      marginLeft: labelGap,
                      opacity: labelOpacity,
                      overflow: 'hidden',
                      transform: [{ translateX: labelShift }],
                    }}
                  >
                    <T size={compact ? 12 : 13} font="Semi" numberOfLines={1}>
                      {name}
                    </T>
                  </Animated.View>
                )}
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
      <Tap
        label="Add expense"
        style={[circle(fabSize, ink), shadow]}
        onPress={() => router.push('/entry')}
      >
        <Icon name="Plus" />
      </Tap>
    </Animated.View>
  );
}
export function Page({ title, action, children, gap = 10, detail = false }) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(20, insets.bottom);
  const [enter] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active) return;
        if (reduced) {
          enter.setValue(1);
          return;
        }
        Animated.timing(enter, {
          toValue: 1,
          duration: detail ? 240 : 210,
          easing: easeOut,
          useNativeDriver,
        }).start();
      })
      .catch(() => {
        if (active) enter.setValue(1);
      });
    return () => {
      active = false;
    };
  }, [enter, detail]);
  const opacity = enter.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] });
  const translateY = enter.interpolate({ inputRange: [0, 1], outputRange: [detail ? 10 : 6, 0] });
  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          width: '100%',
          maxWidth: 520,
          alignSelf: 'center',
          paddingHorizontal: 12,
          paddingTop: Math.max(insets.top, 48),
          paddingBottom: bottom + (detail ? 16 : 86),
        }}
      >
        <Animated.View style={{ gap, opacity, transform: [{ translateY }] }}>
          <View style={[between, { height: detail ? 44 : 48, paddingHorizontal: 4 }]}>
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
            {action || (detail ? <View style={{ width: 44 }} /> : null)}
          </View>
          {children}
        </Animated.View>
      </ScrollView>
    </View>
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
    <View style={circle(size, fill)}>
      <Icon name={name} color={color} size={size * 0.46} />
    </View>
  );
}
export function Transaction({ entry, latest = false }) {
  const { today } = useBook();
  const income = entry.category === 'Income';
  const relative =
    entry.date === today ? 'today' : entry.date === shift(today, -1) ? 'yesterday' : label(entry.date);
  const time =
    (Math.floor(entry.time / 60) % 12 || 12) +
    ':' +
    String(entry.time % 60).padStart(2, '0') +
    (entry.time >= 720 ? ' PM' : ' AM');
  return (
    <Tap
      onPress={() => router.push({ pathname: '/entry', params: { id: entry.id } })}
      style={[
        row,
        {
          minHeight: latest ? 62 : 58,
          backgroundColor: 'white',
          borderRadius: 20,
          paddingHorizontal: 14,
          gap: 12,
        },
      ]}
    >
      <Badge name={entry.category ?? 'Other'} />
      <View style={{ flex: 1 }}>
        <T numberOfLines={1} font="Medium">
          {entry.note || entry.category || 'Uncategorized'}
        </T>
        <T size={12} color={muted}>
          {latest ? 'Latest' : entry.category ?? 'Uncategorized'} · {relative}
          {latest ? ', ' + time : ''}
        </T>
      </View>
      <T size={13} font="Semi" color={income ? green : ink}>
        {income ? '+' : '−'}
        {money(entry.amount)}
      </T>
    </Tap>
  );
}
