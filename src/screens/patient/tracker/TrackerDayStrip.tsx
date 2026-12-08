import React, { useCallback, useEffect, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { TrackerVisitDay, toISODate } from '@app/core';
import { fontFamilies } from '@app/ui';
import { useMonthNames } from '../../../hooks/useMonthNames';
import { dayText, dayTileOf, hasOpenReports, trackerTone } from './trackerUi';

const TILE = 60;
const GAP = 10;

interface TrackerDayStripProps {
  /** Newest first. */
  days: TrackerVisitDay[];
  selected: string;
  onSelect: (day: string) => void;
}

/**
 * Every day the patient came, side by side — a tap shows that day on the same
 * screen. A dot marks a day with a report still to collect.
 */
export const TrackerDayStrip = ({ days, selected, onSelect }: TrackerDayStripProps) => {
  const theme = useTheme();
  const { t } = useTranslation();
  const months = useMonthNames();
  const listRef = useRef<FlatList<TrackerVisitDay>>(null);
  const today = toISODate(new Date());
  const index = days.findIndex(day => day?.date === selected);
  const open = trackerTone('waiting', theme.dark).color;

  // Keep the chosen day in view (it is not the first one when a coming day is ahead of it).
  useEffect(() => {
    if (index > 0) listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
  }, [index]);

  const renderItem = useCallback(
    ({ item }: { item: TrackerVisitDay }) => {
      const on = item?.date === selected;
      const tile = dayTileOf(item?.date, today, months, t);
      const main = on ? theme.colors.onPrimary : theme.colors.onSurface;
      const soft = on ? theme.colors.onPrimary : theme.colors.onSurfaceVariant;
      return (
        <Pressable
          onPress={() => onSelect(item?.date)}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
          accessibilityLabel={dayText(item?.date, today, months, t)}
          style={({ pressed }) => [
            styles.tile,
            {
              backgroundColor: on ? theme.colors.primary : theme.colors.surface,
              borderColor: on ? theme.colors.primary : theme.colors.outlineVariant,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <Text style={[styles.top, { color: soft }]} numberOfLines={1}>
            {tile.top}
          </Text>
          <Text style={[styles.day, { color: main }]}>{tile.day}</Text>
          <Text style={[styles.month, { color: soft }]} numberOfLines={1}>
            {tile.month}
          </Text>
          {hasOpenReports(item) ? <View style={[styles.dot, { backgroundColor: on ? theme.colors.onPrimary : open }]} /> : null}
        </Pressable>
      );
    },
    [selected, today, months, t, theme, open, onSelect],
  );

  return (
    <FlatList
      ref={listRef}
      horizontal
      data={days}
      keyExtractor={(item, position) => item?.date || String(position)}
      renderItem={renderItem}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
      getItemLayout={(_, position) => ({ length: TILE + GAP, offset: (TILE + GAP) * position, index: position })}
      accessibilityLabel={t('tracker.visitDays')}
      style={styles.list}
    />
  );
};

const styles = StyleSheet.create({
  list: {
    flexGrow: 0,
  },
  strip: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 8,
    gap: GAP,
  },
  tile: {
    width: TILE,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  top: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  day: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    lineHeight: 26,
  },
  month: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  dot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 4,
  },
});

export default TrackerDayStrip;
