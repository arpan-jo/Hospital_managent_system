import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { to12Hour } from '@app/core';
import { fontFamilies, useAppTheme } from '@app/ui';
import type { TodayMedicinesSummary } from '../myPrescriptions/TodayMedicinesPanel';
import { aiPalette, withAlpha } from '../../../components/ai/aiPalette';

/** A colour a tile or a shortcut wears — each keeps its own, in light and dark alike. */
export type DashboardTone = 'amber' | 'green' | 'rose' | 'brand' | 'violet' | 'pink' | 'orange' | 'teal';

/** [ink, tint] per tone. */
const TONES: Record<Exclude<DashboardTone, 'brand'>, { light: [string, string]; dark: [string, string] }> = {
  amber: { light: ['#B27400', '#FFF4DB'], dark: ['#F5C26B', '#3A2E14'] },
  green: { light: ['#1B8A4B', '#E3F6EA'], dark: ['#6FD3A0', '#173126'] },
  rose: { light: ['#C2255C', '#FDEBF2'], dark: ['#F59BBE', '#3A1C28'] },
  violet: { light: ['#7048E8', '#F0EBFF'], dark: ['#B197FC', '#261E3D'] },
  pink: { light: ['#D6336C', '#FDEBF2'], dark: ['#F59BBE', '#3A1C28'] },
  orange: { light: ['#E8590C', '#FFF0E6'], dark: ['#FFA36B', '#3A2416'] },
  teal: { light: ['#0F7B6C', '#E3F5F2'], dark: ['#5FD3C2', '#16302C'] },
};

/** A tone this file does not know falls back to amber rather than to nothing. */
const useTone = (tone: DashboardTone | undefined): { ink: string; tint: string } => {
  const theme = useAppTheme();
  if (tone === 'brand') return { ink: theme.colors.primary, tint: theme.colors.primaryContainer };
  const pair = TONES[tone as keyof typeof TONES] ?? TONES.amber;
  const [ink, tint] = theme.dark ? pair.dark : pair.light;
  return { ink, tint };
};

export interface AttentionItem {
  key: string;
  label: string;
  value: string;
  icon: string;
  tone: DashboardTone;
  /** The figure in the tone's own colour (money owed) rather than in the text's. */
  toned?: boolean;
  /** The figure on a filled badge, as an unread count. */
  badge?: boolean;
  onPress: () => void;
}

const AttentionRow = ({ item, divided }: { item: AttentionItem; divided: boolean }) => {
  const theme = useAppTheme();
  const { ink, tint } = useTone(item?.tone);
  return (
    <Pressable
      onPress={() => item?.onPress?.()}
      accessibilityRole="button"
      accessibilityLabel={`${item?.label ?? ''}: ${item?.value ?? ''}`}
      style={({ pressed }) => [
        styles.row,
        divided ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.outlineVariant } : null,
        { opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.rowIcon, { backgroundColor: tint }]}>
        <Icon name={item?.icon || 'circle-outline'} size={20} color={ink} />
      </View>
      <Text numberOfLines={2} style={[styles.rowLabel, { color: theme.colors.onSurface }]}>
        {item?.label ?? ''}
      </Text>
      {item?.badge ? (
        <View style={[styles.rowBadge, { backgroundColor: theme.colors.primary }]}>
          <Text style={[styles.rowBadgeText, { color: theme.colors.onPrimary }]}>{item?.value ?? ''}</Text>
        </View>
      ) : (
        <Text numberOfLines={1} style={[styles.rowValue, { color: item?.toned ? ink : theme.colors.onSurface }]}>
          {item?.value ?? ''}
        </Text>
      )}
      <Icon name="chevron-right" size={20} color={theme.colors.onSurfaceVariant} />
    </Pressable>
  );
};

/**
 * What waits on the patient — reports, money owed, messages — one row each,
 * only those that are not nought. The page shows the all-clear line instead
 * when every one is.
 */
export const AttentionRows = memo<{ items: AttentionItem[] }>(function AttentionRows({ items }) {
  const theme = useAppTheme();
  return (
    <View style={[styles.list, { backgroundColor: theme.colors.surface }]}>
      {(items ?? []).map((item, index) => (
        <AttentionRow key={item?.key} item={item} divided={index > 0} />
      ))}
    </View>
  );
});

/**
 * In place of the rows when every figure is nought: one line saying nothing
 * waits on the patient.
 */
export const AllClearRow = memo(function AllClearRow() {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { ink, tint } = useTone('green');
  return (
    <View style={[styles.allClear, { backgroundColor: theme.colors.surface }]}>
      <View style={[styles.allClearIcon, { backgroundColor: tint }]}>
        <Icon name="check-circle-outline" size={20} color={ink} />
      </View>
      <Text style={[styles.allClearText, { color: theme.colors.onSurfaceVariant }]}>
        {t('dashboard.allClear')}
      </Text>
    </View>
  );
});

/**
 * Today's medicines in a line near the top: how many doses are taken and the
 * next one due. A tap goes down to the full list on the same page.
 */
export const MedicinesSummaryCard = memo<{
  summary: TodayMedicinesSummary | null;
  onPress: () => void;
  /** A row inside another card (the Visit Tracker's) rather than a card of its own. */
  embedded?: boolean;
}>(
  function MedicinesSummaryCard({ summary, onPress, embedded = false }) {
    const theme = useAppTheme();
    const { t } = useTranslation();
    const brand = useTone('brand');
    const green = useTone('green');
    const total = Math.max(0, Number(summary?.total) || 0);
    if (!summary || total <= 0) return null;
    const taken = Math.min(total, Math.max(0, Number(summary?.taken) || 0));
    const allTaken = taken >= total;
    const tone = allTaken ? green : brand;
    const line = allTaken
      ? t('dashboard.medsAllTaken', { count: total })
      : t('todayMedicines.takenOf', { taken, count: total });
    const next = allTaken
      ? ''
      : summary?.next
        ? t('dashboard.medsNext', {
            slot: t(`todayMedicines.slot.${summary.next.slot}`),
            time: to12Hour(summary.next.time),
          })
        : t('dashboard.medsLeft', { count: total - taken });
    return (
      <Pressable
        onPress={() => onPress?.()}
        accessibilityRole="button"
        accessibilityLabel={[t('dashboard.todayMedicines'), line, next].filter(Boolean).join(', ')}
        style={({ pressed }) => [
          styles.medsCard,
          embedded ? styles.medsRow : { backgroundColor: theme.colors.surface },
          { opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <View style={[styles.medsIcon, { backgroundColor: tone.tint }]}>
          <Icon name={allTaken ? 'check-all' : 'pill'} size={22} color={tone.ink} />
        </View>
        <View style={styles.flex}>
          <Text numberOfLines={1} style={[styles.medsTitle, { color: theme.colors.onSurface }]}>
            {t('dashboard.todayMedicines')}
          </Text>
          <Text
            numberOfLines={1}
            style={[styles.medsLine, { color: allTaken ? green.ink : theme.colors.onSurfaceVariant }]}
          >
            {line}
          </Text>
          {next ? (
            <Text numberOfLines={1} style={[styles.medsNext, { color: brand.ink }]}>
              {next}
            </Text>
          ) : null}
        </View>
        <Icon name="chevron-down" size={22} color={theme.colors.onSurfaceVariant} />
      </Pressable>
    );
  },
);

export interface QuickActionItem {
  key: string;
  label: string;
  icon: string;
  tone?: DashboardTone;
  onPress: () => void;
}

export interface PromoItem extends QuickActionItem {
  hint: string;
  /** The brand wash, or the home-collection teal. */
  wash: 'brand' | 'teal';
}

/** A wide card on a wash: the two things one books from home. */
const PromoCard = ({ item }: { item: PromoItem }) => {
  const theme = useAppTheme();
  const palette = aiPalette(theme);
  const teal = theme.dark
    ? { base: '#0B5A50', gradient: 'linear-gradient(135deg, #0B5A50 0%, #0F7B6C 100%)' }
    : { base: '#0F7B6C', gradient: 'linear-gradient(135deg, #0F7B6C 0%, #12B886 100%)' };
  const wash = item?.wash === 'teal' ? teal : { base: palette.base, gradient: palette.gradient };
  const ink = item?.wash === 'teal' ? '#FFFFFF' : palette.onGradient;

  return (
    <Pressable
      onPress={() => item?.onPress?.()}
      accessibilityRole="button"
      accessibilityLabel={item?.label}
      style={({ pressed }) => [
        styles.promo,
        { backgroundColor: wash.base, experimental_backgroundImage: wash.gradient, opacity: pressed ? 0.92 : 1 },
      ]}
    >
      {/* The action's own icon, large and faint, as the card's art. */}
      <View pointerEvents="none" style={styles.promoArt}>
        <Icon name={item?.icon || 'stethoscope'} size={86} color={withAlpha(ink, 0.12)} />
      </View>
      <View style={[styles.promoIcon, { backgroundColor: withAlpha(ink, 0.18) }]}>
        <Icon name={item?.icon || 'stethoscope'} size={20} color={ink} />
      </View>
      <Text numberOfLines={2} style={[styles.promoLabel, { color: ink }]}>
        {item?.label ?? ''}
      </Text>
      <Text numberOfLines={2} style={[styles.promoHint, { color: withAlpha(ink, 0.82) }]}>
        {item?.hint ?? ''}
      </Text>
      <View style={[styles.promoGo, { backgroundColor: withAlpha(ink, 0.18) }]}>
        <Icon name="arrow-right" size={16} color={ink} />
      </View>
    </Pressable>
  );
};

/** A shortcut: a soft square in its own colour, its name under it. */
const Shortcut = ({ item }: { item: QuickActionItem }) => {
  const theme = useAppTheme();
  const { ink, tint } = useTone(item?.tone ?? 'brand');
  return (
    <Pressable
      onPress={() => item?.onPress?.()}
      accessibilityRole="button"
      accessibilityLabel={item?.label}
      style={({ pressed }) => [styles.shortcut, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={[styles.shortcutIcon, { backgroundColor: tint }]}>
        <Icon name={item?.icon || 'circle-outline'} size={24} color={ink} />
      </View>
      <Text numberOfLines={2} style={[styles.shortcutLabel, { color: theme.colors.onSurface }]}>
        {item?.label ?? ''}
      </Text>
    </Pressable>
  );
};

/**
 * The quick ways in, as a row of shortcuts. Cards on a wash above it are for
 * ordering a home collection, while that is on (booking has its own ways in:
 * the next-appointment card, the header's search and the Find Doctors tab).
 */
export const QuickActions = memo<{ primaries: PromoItem[]; items: QuickActionItem[] }>(function QuickActions({
  primaries,
  items,
}) {
  const theme = useAppTheme();
  return (
    <View style={styles.actions}>
      {primaries?.length ? (
        <View style={styles.promos}>
          {primaries?.map(item => (
            <PromoCard key={item?.key} item={item} />
          ))}
        </View>
      ) : null}
      <View style={[styles.shortcuts, { backgroundColor: theme.colors.surface }]}>
        {(items ?? []).map(item => (
          <Shortcut key={item?.key} item={item} />
        ))}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  allClear: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  allClearIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allClearText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
  },
  medsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  medsIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medsTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
  medsLine: {
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    marginTop: 1,
  },
  medsNext: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12.5,
    marginTop: 1,
  },
  medsRow: {
    borderRadius: 0,
    paddingHorizontal: 0,
  },
  list: {
    borderRadius: 22,
    paddingHorizontal: 14,
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  rowIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
  rowValue: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
  },
  rowBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBadgeText: {
    fontFamily: fontFamilies.bold,
    fontSize: 12.5,
  },
  actions: {
    gap: 12,
  },
  promos: {
    flexDirection: 'row',
    gap: 12,
  },
  promo: {
    flex: 1,
    borderRadius: 22,
    padding: 14,
    minHeight: 150,
    overflow: 'hidden',
  },
  promoArt: {
    position: 'absolute',
    right: -14,
    bottom: -14,
  },
  promoIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoLabel: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
    marginTop: 12,
  },
  promoHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
  },
  promoGo: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  shortcuts: {
    flexDirection: 'row',
    borderRadius: 22,
    paddingVertical: 14,
    paddingHorizontal: 6,
  },
  shortcut: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  shortcutIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 11.5,
    lineHeight: 15,
    textAlign: 'center',
    marginTop: 7,
  },
});
