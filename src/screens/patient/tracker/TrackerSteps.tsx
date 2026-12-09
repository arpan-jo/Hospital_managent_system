import React, { memo, useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, EasingFunction, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Svg, { Line } from 'react-native-svg';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { fontFamilies, useAppTheme } from '@app/ui';
import { STEP_KEYS, meterOf } from './trackerUi';

/** Made once: a new easing on every render would restart the loops below. */
const SWELL = Easing.out(Easing.quad);
const STEADY = Easing.linear;
const FULL = 1;

/** Runs 0 → 1 over and over while `on`, unless the phone asks for less motion. */
const useLoop = (on: boolean, duration: number, easing: EasingFunction) => {
  const value = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!on) return undefined;
    let alive = true;
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled?.()
      ?.then(reduce => {
        if (!alive || reduce) return;
        loop = Animated.loop(Animated.timing(value, { toValue: 1, duration, easing, useNativeDriver: true }));
        loop.start();
      })
      ?.catch(() => undefined);
    return () => {
      alive = false;
      loop?.stop();
      value.setValue(0);
    };
  }, [on, duration, easing, value]);

  return value;
};

/** A ring that swells and fades behind what is happening now. Sits under a circle of `size`. */
export const Halo = memo<{ size: number; color: string; on: boolean }>(function Halo({ size, color, on }) {
  const loop = useLoop(on, 2000, SWELL);
  const scale = useMemo(() => loop.interpolate({ inputRange: [0, 1], outputRange: [1, 2.1] }), [loop]);
  const opacity = useMemo(() => loop.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }), [loop]);
  if (!on) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { borderRadius: size / 2, backgroundColor: color, opacity, transform: [{ scale }] },
      ]}
    />
  );
});

/** The dot by "Right now": it breathes while the visit is going on today, and stays still otherwise. */
export const LiveDot = memo<{ color: string; on: boolean }>(function LiveDot({ color, on }) {
  const loop = useLoop(on, 2000, STEADY);
  const opacity = useMemo(() => loop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.3, 1] }), [loop]);
  // Still when off: a steady dot says the day, not that it is happening now.
  const shown = on ? opacity : FULL;
  return <Animated.View style={[styles.liveDot, { backgroundColor: color, opacity: shown }]} />;
});

/** How many reports are ready, as a row of cells: a cell a test (a share past `max`). */
export const ReportMeter = memo<{
  ready: number;
  total: number;
  color: string;
  track: string;
  /** Fills the row's width rather than a few short cells. */
  wide?: boolean;
  max?: number;
}>(function ReportMeter({ ready, total, color, track, wide = false, max = 6 }) {
  const { cells, filled } = meterOf(ready, total, max);
  if (!cells) return null;
  return (
    <View style={[styles.meter, wide && styles.meterWide]} importantForAccessibility="no-hide-descendants">
      {Array.from({ length: cells }, (_, index) => (
        <View
          key={index}
          style={[wide ? styles.cellWide : styles.cell, { backgroundColor: index < filled ? color : track }]}
        />
      ))}
    </View>
  );
});

interface TrackerStepsProps {
  /** The step in progress (0–3); 4 = every step done. */
  step: number;
  color: string;
  /** The stage's own icon, worn by the step in progress. */
  icon: string;
  /** The step in progress pulses — only while the visit is going on today. */
  live?: boolean;
  /** Under each label, when that step happened ('' for none). */
  times?: string[];
  size?: 'compact' | 'large';
}

/**
 * The visit's four stops — Doctor, Test taken, In lab, Report ready — on one
 * line, read as progress, not as four buttons: a stop passed is a tick, the
 * stop the patient is at wears the stage's icon, a stop ahead is an empty ring
 * on a dotted line.
 */
export const TrackerSteps = memo<TrackerStepsProps>(function TrackerSteps({
  step,
  color,
  icon,
  live = false,
  times,
  size = 'compact',
}) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const large = size === 'large';
  const dot = large ? 24 : 22;
  const now = large ? 32 : 30;
  const idle = theme.dark ? 'rgba(255,255,255,0.24)' : '#C9CFE0';
  // Light on the stage colours of the light theme; the dark theme's are pale, so dark there.
  const onTone = theme.dark ? theme.colors.background : '#FFFFFF';
  const muted = theme.colors.onSurfaceVariant;
  const reached = Math.min(Math.max(step, 0), 3);

  return (
    <View>
      <View style={{ height: now }}>
        <View style={[styles.track, { top: now / 2 - 1 }]}>
          <Svg width="100%" height={2}>
            <Line x1="0" y1="1" x2="100%" y2="1" stroke={idle} strokeWidth={2} strokeDasharray="4 4" />
          </Svg>
        </View>
        {reached > 0 ? (
          <View style={[styles.solid, { top: now / 2 - 2, width: `${reached * 25}%`, backgroundColor: color }]} />
        ) : null}
        <View style={[styles.row, { height: now }]}>
          {STEP_KEYS.map((key, index) => {
            const done = step === 4 || index < step;
            const current = !done && index === step;
            return (
              <View key={key} style={styles.stop}>
                {done ? (
                  <View style={[styles.circle, { width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color }]}>
                    <Icon name="check-bold" size={large ? 14 : 13} color={onTone} />
                  </View>
                ) : current ? (
                  <View style={{ width: now, height: now }}>
                    <Halo size={now} color={color} on={live} />
                    <View style={[styles.circle, { width: now, height: now, borderRadius: now / 2, backgroundColor: color }]}>
                      <Icon name={icon} size={large ? 18 : 16} color={onTone} />
                    </View>
                  </View>
                ) : (
                  <View
                    style={[
                      styles.circle,
                      styles.ahead,
                      { width: dot, height: dot, borderRadius: dot / 2, borderColor: idle, backgroundColor: theme.colors.surface },
                    ]}
                  />
                )}
              </View>
            );
          })}
        </View>
      </View>
      <View style={[styles.row, styles.labels]}>
        {STEP_KEYS.map((key, index) => {
          const done = step === 4 || index < step;
          const current = !done && index === step;
          const time = times?.[index] ?? '';
          return (
            <View key={key} style={styles.stop}>
              <Text
                numberOfLines={2}
                style={[
                  large ? styles.labelLarge : styles.label,
                  { color: current ? color : done ? theme.colors.onSurface : muted },
                  current && styles.labelNow,
                ]}
              >
                {t(key)}
              </Text>
              {time ? (
                <Text numberOfLines={2} style={[styles.time, { color: current ? color : muted }]}>
                  {time}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  meter: {
    flexDirection: 'row',
    gap: 3,
  },
  meterWide: {
    gap: 4,
  },
  cell: {
    width: 14,
    height: 6,
    borderRadius: 3,
  },
  cellWide: {
    flex: 1,
    height: 6,
    borderRadius: 3,
  },
  /** From the first stop's middle to the last one's: each stop sits in the middle of a quarter. */
  track: {
    position: 'absolute',
    left: '12.5%',
    right: '12.5%',
    height: 2,
  },
  solid: {
    position: 'absolute',
    left: '12.5%',
    height: 4,
    borderRadius: 2,
  },
  row: {
    flexDirection: 'row',
  },
  stop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ahead: {
    borderWidth: 2,
  },
  labels: {
    marginTop: 8,
    alignItems: 'flex-start',
  },
  /**
   * The whole cell wide, not shrunk to the words: shrunk, Android drew a label
   * that only just fits ("রিপোর্ট রেডি" at 360dp) on two lines in a box sized
   * for one, and the second word was cut off.
   */
  label: {
    alignSelf: 'stretch',
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
    lineHeight: 15,
    textAlign: 'center',
    paddingHorizontal: 2,
  },
  labelLarge: {
    alignSelf: 'stretch',
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
    paddingHorizontal: 2,
  },
  labelNow: {
    fontFamily: fontFamilies.semibold,
  },
  time: {
    alignSelf: 'stretch',
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
    lineHeight: 15,
    marginTop: 2,
    textAlign: 'center',
  },
});

export default TrackerSteps;
