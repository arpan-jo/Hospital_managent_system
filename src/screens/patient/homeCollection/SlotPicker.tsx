/**
 * Picking a day and a time for a home collection, as the portal offers it:
 * five days from today, the day's capacity slots (morning, then afternoon and
 * evening), or the three fixed windows where the hospital has set up no slots.
 * Shared by the reschedule sheet and the booking.
 */
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { HomeCollectionSlot, fromISODate, to12Hour } from '@app/core';
import { fontFamilies } from '@app/ui';
import { LAB_ORDER_SLOTS, slotReason } from './labOrderUi';

interface DayStripProps {
  /** 'YYYY-MM-DD', today first. */
  days: string[];
  value: string;
  months: string[];
  onPick: (day: string) => void;
}

/** The days to choose from, side by side: "Today", then the weekday, the date and the month. */
export const DayStrip = memo<DayStripProps>(function DayStrip({ days, value, months, onPick }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  return (
    <View style={styles.days}>
      {(days ?? []).map((day, index) => {
        const date = fromISODate(day);
        const active = day === value;
        return (
          <Pressable
            key={day}
            onPress={() => onPick?.(day)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[
              styles.day,
              {
                backgroundColor: active ? theme.colors.primary : theme.colors.surface,
                borderColor: active ? theme.colors.primary : theme.colors.outlineVariant,
              },
            ]}
          >
            <Text numberOfLines={1} style={[styles.dayName, { color: active ? theme.colors.onPrimary : muted }]}>
              {index === 0 ? t('homeCollection.today') : t(`days.${date?.getDay?.() ?? 0}`)}
            </Text>
            <Text style={[styles.dayNumber, { color: active ? theme.colors.onPrimary : theme.colors.onSurface }]}>
              {date?.getDate?.() ?? ''}
            </Text>
            <Text numberOfLines={1} style={[styles.dayMonth, { color: active ? theme.colors.onPrimary : muted }]}>
              {months?.[date?.getMonth?.() ?? -1] ?? ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

interface SlotGridProps {
  slots: HomeCollectionSlot[];
  selectedId: number | null;
  onPick: (slot: HomeCollectionSlot) => void;
}

/**
 * The day's slots in two groups, two to a row. Each says how many places are
 * left (or "Available"), or why it cannot be booked; those are not pressable.
 */
export const SlotGrid = memo<SlotGridProps>(function SlotGrid({ slots, selectedId, onPick }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const rows = (slots ?? []).filter(slot => (slot?.slotId ?? 0) > 0);
  const groups = [
    {
      key: 'morning',
      icon: 'weather-sunny',
      label: t('homeCollection.slotGroup.morning'),
      rows: rows.filter(slot => (slot?.startTime ?? '') < '12:00'),
    },
    {
      key: 'later',
      icon: 'weather-night',
      label: t('homeCollection.slotGroup.later'),
      rows: rows.filter(slot => (slot?.startTime ?? '') >= '12:00'),
    },
  ].filter(group => (group?.rows?.length ?? 0) > 0);

  return (
    <View style={styles.groups}>
      {groups.map(group => (
        <View key={group?.key} style={styles.group}>
          <View style={styles.groupHead}>
            <Icon name={group?.icon} size={14} color={muted} />
            <Text style={[styles.groupLabel, { color: muted }]}>{group?.label}</Text>
          </View>
          <View style={styles.grid}>
            {(group?.rows ?? []).map(slot => {
              const available = !!slot?.available;
              const active = available && slot?.slotId === selectedId;
              const left = slot?.left ?? null;
              const note = !available
                ? slotReason(slot?.reason, t)
                : left !== null
                  ? t('homeCollection.slotLeft', { count: left })
                  : t('homeCollection.slotAvailable');
              return (
                <Pressable
                  key={slot?.slotId}
                  disabled={!available}
                  onPress={() => onPick?.(slot)}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !available, selected: active }}
                  style={[
                    styles.slot,
                    {
                      backgroundColor: !available
                        ? theme.colors.surfaceVariant
                        : active
                          ? theme.colors.primaryContainer
                          : theme.colors.surface,
                      borderColor: active ? theme.colors.primary : theme.colors.outlineVariant,
                    },
                    active && styles.slotActive,
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.slotTime,
                      { color: available ? theme.colors.onSurface : muted },
                      !available && styles.struck,
                    ]}
                  >
                    {`${to12Hour(slot?.startTime ?? '')} – ${to12Hour(slot?.endTime ?? '')}`}
                  </Text>
                  <View style={styles.slotNoteRow}>
                    {active ? <Icon name="check" size={13} color={theme.colors.primary} /> : null}
                    <Text
                      numberOfLines={1}
                      style={[styles.slotNote, { color: active ? theme.colors.primary : muted }]}
                    >
                      {active ? `${t('homeCollection.slotSelected')} · ${note}` : note}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
});

interface FixedWindowsProps {
  value: string;
  onPick: (value: string) => void;
}

/** The three fixed windows, where the hospital has set up no slots. */
export const FixedWindows = memo<FixedWindowsProps>(function FixedWindows({ value, onPick }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  return (
    <View style={styles.windows}>
      {LAB_ORDER_SLOTS.map(option => {
        const active = value === option?.value;
        return (
          <Pressable
            key={option?.value}
            onPress={() => onPick?.(option?.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[
              styles.window,
              {
                backgroundColor: active ? theme.colors.primaryContainer : theme.colors.surface,
                borderColor: active ? theme.colors.primary : theme.colors.outlineVariant,
              },
            ]}
          >
            <Icon name={option?.icon} size={20} color={active ? theme.colors.primary : muted} />
            <Text style={[styles.windowLabel, { color: active ? theme.colors.primary : theme.colors.onSurface }]}>
              {t(option?.labelKey ?? '')}
            </Text>
            <Text style={[styles.windowHint, { color: muted }]}>{t(option?.hintKey ?? '')}</Text>
          </Pressable>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  days: {
    flexDirection: 'row',
    gap: 6,
  },
  day: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 8,
  },
  dayName: {
    fontFamily: fontFamilies.medium,
    fontSize: 11,
  },
  dayNumber: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
    marginVertical: 1,
  },
  dayMonth: {
    fontFamily: fontFamilies.regular,
    fontSize: 10.5,
  },
  groups: {
    gap: 12,
  },
  group: {
    gap: 6,
  },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  groupLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  // A fixed half (as the appointment reschedule sheet has it): a lone slot, or the odd last one, keeps its size.
  slot: {
    width: '48.5%',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 6,
  },
  slotActive: {
    borderWidth: 2,
  },
  slotTime: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  slotNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 2,
  },
  slotNote: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
    flexShrink: 1,
  },
  windows: {
    flexDirection: 'row',
    gap: 8,
  },
  window: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 4,
    gap: 2,
  },
  windowLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  windowHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 11,
  },
});
