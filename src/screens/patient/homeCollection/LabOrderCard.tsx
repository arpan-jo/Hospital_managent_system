import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { LAB_ORDER_STEPS, LabOrder, formatTaka, hasCollectorArrived, labOrderStepIndex } from '@app/core';
import { fontFamilies } from '@app/ui';
import { formatRecordDate, formatRecordDateTime } from '../reports/reportsUi';
import { orderNumber, orderTitle, slotLabel, statusLabel } from './labOrderUi';

/** Done steps in green, the current one in the brand colour — as on the portal. */
export const DONE = { light: ['#1B8A4B', '#E6F6EC'], dark: ['#6FD3A0', '#173126'] } as const;
/** The home-collection teal, in light and dark. */
export const HOME_TONE = { light: ['#0F7B6C', '#E3F5F2'], dark: ['#5FD3C2', '#16302C'] } as const;

/**
 * Where the order stands, as a pill — green once the report is ready, grey
 * when cancelled, the brand colour while it is going.
 */
export const StatusChip = memo<{ order: LabOrder }>(function StatusChip({ order }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const status = order?.status ?? '';
  const [doneInk, doneTint] = theme.dark ? DONE.dark : DONE.light;
  const [ink, tint] =
    status === 'cancelled'
      ? [theme.colors.onSurfaceVariant, theme.colors.surfaceVariant]
      : status === 'report_ready' || status === 'completed'
        ? [doneInk, doneTint]
        : [theme.colors.primary, theme.colors.primaryContainer];
  return (
    <View style={[styles.chip, { backgroundColor: tint }]}>
      {status === 'cancelled' ? <Icon name="cancel" size={12} color={ink} /> : null}
      <Text numberOfLines={1} style={[styles.chipText, { color: ink }]}>
        {statusLabel(order, t)}
      </Text>
    </View>
  );
});

/** The seven steps as short bars: done in green, the current one in the brand colour. */
export const StepBar = memo<{ order: LabOrder }>(function StepBar({ order }) {
  const theme = useTheme();
  const index = labOrderStepIndex(order);
  const done = theme.dark ? DONE.dark[0] : DONE.light[0];
  return (
    <View style={styles.bars}>
      {LAB_ORDER_STEPS.map((step, i) => (
        <View
          key={step?.key}
          style={[
            styles.bar,
            { backgroundColor: i < index ? done : i === index ? theme.colors.primary : theme.colors.outlineVariant },
          ]}
        />
      ))}
    </View>
  );
});

interface LabOrderCardProps {
  order: LabOrder;
  months: string[];
  onOpen: (order: LabOrder) => void;
}

/** One order on the list: its tests, when, for whom, what it comes to, who collects, and where it stands. */
export const LabOrderCard = memo<LabOrderCardProps>(function LabOrderCard({ order, months, onOpen }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const cancelled = order?.status === 'cancelled';
  const [toneInk, toneTint] = theme.dark ? HOME_TONE.dark : HOME_TONE.light;
  const slot = slotLabel(order?.preferredTime, t);
  const when = order?.preferredDate
    ? [formatRecordDate(order?.preferredDate, months), slot].filter(Boolean).join(' · ')
    : formatRecordDateTime(order?.createdAt, months);
  const meta = [orderNumber(order), when, order?.patientName, formatTaka(order?.totalAmount)].filter(Boolean).join(' · ');
  const [done, doneTint] = theme.dark ? DONE.dark : DONE.light;
  // On the way and not at the door yet: the order can be followed — the portal says so first.
  const live = order?.status === 'on_the_way' && !hasCollectorArrived(order);

  return (
    <Pressable
      onPress={() => onOpen(order)}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.colors.surface, opacity: pressed ? 0.92 : cancelled ? 0.85 : 1 },
        live && { borderWidth: 1.5, borderColor: done },
      ]}
    >
      {live ? (
        <View style={[styles.live, { backgroundColor: doneTint }]}>
          <View style={[styles.liveDot, { backgroundColor: done }]} />
          <Text numberOfLines={1} style={[styles.liveText, { color: done }]}>
            {t('homeCollection.liveOnTheWay', { name: order?.collectorName || t('homeCollection.yourCollector') })}
          </Text>
        </View>
      ) : null}
      <View style={styles.cardTop}>
        <View style={[styles.icon, { backgroundColor: cancelled ? theme.colors.surfaceVariant : toneTint }]}>
          <Icon name="home-heart" size={22} color={cancelled ? muted : toneInk} />
        </View>
        <View style={styles.flex}>
          <Text numberOfLines={1} style={[styles.title, { color: theme.colors.onSurface }]}>
            {orderTitle(order) || t('homeCollection.prescriptionOrder')}
          </Text>
          {meta ? (
            <Text numberOfLines={3} style={[styles.meta, { color: muted }]}>
              {meta}
            </Text>
          ) : null}
          {order?.collectorName && !cancelled ? (
            <View style={styles.collector}>
              <Icon name="account-check-outline" size={13} color={done} />
              <Text numberOfLines={1} style={[styles.collectorText, { color: done }]}>
                {order?.collectorName}
              </Text>
            </View>
          ) : null}
        </View>
        <Icon name="chevron-right" size={20} color={muted} />
      </View>
      <View style={[styles.cardFoot, { borderTopColor: theme.colors.outlineVariant }]}>
        {cancelled ? null : <StepBar order={order} />}
        <StatusChip order={order} />
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 1,
  },
  chipText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11.5,
  },
  bars: {
    flex: 1,
    flexDirection: 'row',
    gap: 3,
  },
  bar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  card: {
    borderRadius: 18,
    padding: 14,
    elevation: 2,
    shadowColor: '#0B1030',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
    maxWidth: '100%',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  liveText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    flexShrink: 1,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  icon: {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
  meta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    marginTop: 2,
  },
  collector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  collectorText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
  },
  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 12,
    paddingTop: 10,
  },
});

export default LabOrderCard;
