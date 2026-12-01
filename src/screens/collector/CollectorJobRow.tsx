import React, { memo } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { CollectorJob, formatTaka, fromISODate } from '@app/core';
import { fontFamilies } from '@app/ui';
import { formatRecordTime } from '../patient/reports/reportsUi';
import { collectorStatusLabel, directionsUrl, isWaitingForDesk, slotText, whoOf } from './collectorUi';

/** Green for done, amber for a missed day, the brand colour while it is going. */
export const COLLECTOR_DONE = { light: ['#1B8A4B', '#E6F6EC'], dark: ['#6FD3A0', '#173126'] } as const;
export const COLLECTOR_WARN = { light: ['#8A5A00', '#FEF3E0'], dark: ['#F5C26B', '#3A2E14'] } as const;

/** Opens a phone link; a phone that cannot is told nothing — the button only offers. */
export const openLink = (url: string) => {
  if (!url) return;
  Linking.openURL(url).catch((error: any) => console.log('open link error ==>', error?.message));
};

interface CollectorJobRowProps {
  job: CollectorJob;
  months: string[];
  /** Past its day and still not visited. */
  missed?: boolean;
  /** A collected one: a tick, when, the bill, and whether it waits for handover. */
  done?: boolean;
  onOpen: (job: CollectorJob) => void;
}

/**
 * One job on the collector's list, as the portal's row: the day, who, where
 * it stands, the time and area, fasting and how it is paid — with a call and
 * the way there while it is still to visit.
 */
export const CollectorJobRow = memo<CollectorJobRowProps>(function CollectorJobRow({ job, months, missed, done, onOpen }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const [doneInk, doneTint] = theme.dark ? COLLECTOR_DONE.dark : COLLECTOR_DONE.light;
  const [warnInk, warnTint] = theme.dark ? COLLECTOR_WARN.dark : COLLECTOR_WARN.light;
  const onTheWay = job?.status === 'on_the_way';
  const waiting = isWaitingForDesk(job);
  const date = job?.visitDate ? fromISODate(job.visitDate) : null;
  // As the portal says it: a cash order reads "Cash ৳…", anything else "Paid".
  const paid = job?.paymentMethod === 'cash' ? `${t('collector.cash')} ${formatTaka(job?.amount)}` : t('collector.paid');
  const doneLine = done
    ? [
        job?.collectedAt ? t('collector.collectedAt', { time: formatRecordTime(job?.collectedAt) }) : '',
        job?.billCode ? `${t('collector.bill')} ${job?.billCode}` : '',
        job?.status === 'collected' && !job?.handoverAt ? t('collector.toHandOver') : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const route = !done && !waiting ? directionsUrl(job) : '';

  return (
    <Pressable
      onPress={() => onOpen?.(job)}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: theme.colors.surface,
          borderColor: onTheWay ? theme.colors.primary : 'transparent',
          opacity: pressed ? 0.92 : 1,
        },
      ]}
    >
      {done ? (
        <View style={[styles.badge, { backgroundColor: doneTint }]}>
          <Icon name="check" size={20} color={doneInk} />
        </View>
      ) : (
        <View
          style={[
            styles.badge,
            {
              backgroundColor: onTheWay ? theme.colors.primary : missed ? warnTint : theme.colors.primaryContainer,
            },
          ]}
        >
          <Text style={[styles.badgeDay, { color: onTheWay ? theme.colors.onPrimary : missed ? warnInk : theme.colors.primary }]}>
            {date ? date.getDate() : '—'}
          </Text>
          <Text style={[styles.badgeMonth, { color: onTheWay ? theme.colors.onPrimary : missed ? warnInk : muted }]}>
            {date ? months?.[date.getMonth()] ?? '' : ''}
          </Text>
        </View>
      )}
      <View style={styles.flex}>
        <View style={styles.titleRow}>
          <Text numberOfLines={1} style={[styles.who, { color: theme.colors.onSurface }]}>
            {whoOf(job)}
          </Text>
        </View>
        <View style={styles.metaRow}>
          <View style={[styles.pill, { backgroundColor: done ? doneTint : waiting ? warnTint : theme.colors.primaryContainer }]}>
            <Text style={[styles.pillText, { color: done ? doneInk : waiting ? warnInk : theme.colors.primary }]}>
              {collectorStatusLabel(job, t)}
            </Text>
          </View>
          {job?.slot ? (
            <View style={styles.inline}>
              <Icon name="clock-outline" size={12} color={muted} />
              <Text style={[styles.meta, { color: muted }]}>{slotText(job?.slot)}</Text>
            </View>
          ) : null}
          {job?.zoneName ? (
            <View style={styles.inline}>
              <Icon name="map-marker-outline" size={12} color={muted} />
              <Text style={[styles.meta, { color: muted }]}>{job?.zoneName}</Text>
            </View>
          ) : null}
          {!done && (job?.fasting?.length ?? 0) > 0 ? (
            <Text style={[styles.meta, styles.strong, { color: warnInk }]}>{t('collector.fasting')}</Text>
          ) : null}
          {!done ? <Text style={[styles.meta, styles.strong, { color: muted }]}>{paid}</Text> : null}
        </View>
        {doneLine ? <Text style={[styles.meta, { color: muted }]}>{doneLine}</Text> : null}
      </View>
      {job?.phone ? (
        <Pressable
          onPress={() => openLink(`tel:${job.phone}`)}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('collector.call')}
          style={[styles.iconButton, { backgroundColor: doneTint }]}
        >
          <Icon name="phone" size={18} color={doneInk} />
        </Pressable>
      ) : null}
      {route ? (
        <Pressable
          onPress={() => openLink(route)}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('collector.navigate')}
          style={[styles.iconButton, { backgroundColor: theme.colors.primaryContainer }]}
        >
          <Icon name="navigation-variant-outline" size={18} color={theme.colors.primary} />
        </Pressable>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 12,
    elevation: 2,
    shadowColor: '#0B1030',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  badge: {
    width: 46,
    height: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDay: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
  },
  badgeMonth: {
    fontFamily: fontFamilies.medium,
    fontSize: 10.5,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  who: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 14.5,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 3,
    marginTop: 4,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
  },
  meta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
  },
  strong: {
    fontFamily: fontFamilies.semibold,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default CollectorJobRow;
