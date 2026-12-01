import React, { memo, useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { DrawerNavigationProp } from '@react-navigation/drawer';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {
  LAB_ORDER_STEPS,
  LabOrder,
  LabOrderRepository,
  canCancelLabOrder,
  formatTaka,
  getFileUrl,
  hasCollectorArrived,
  isLabOrderCollected,
  isLabOrderReportReady,
  labOrderStepAt,
  labOrderStepIndex,
  serverMessageOf,
  showsLabOrderOtp,
  useStores,
} from '@app/core';
import { CustomButton, CustomDialog, fontFamilies } from '@app/ui';
import { useMonthNames } from '../../../hooks/useMonthNames';
import type { DrawerParamList } from '../../../navigation/DrawerNavigator';
import { HomeCollectionStackParamList } from '../../../navigation/HomeCollectionStackNavigator';
import { DetailCard, DetailFacts, DetailHeading, RecordDetailScreen } from '../reports/RecordDetail';
import { formatRecordDate, formatRecordDateTime, formatRecordTime } from '../reports/reportsUi';
import { DONE, HOME_TONE, StatusChip } from './LabOrderCard';
import { ACTIVITY_LABEL_KEY, STEP_LABEL_KEY, activityEvents, orderAddress, orderNumber, slotLabel } from './labOrderUi';
import LabOrderRatingCard from './LabOrderRatingCard';
import LabOrderRescheduleSheet from './LabOrderRescheduleSheet';
import LabOrderTrackingCard from './LabOrderTrackingCard';
import { useLabOrders } from './useLabOrders';

/** The word for an order line's kind — a test's, or a container or instrument billed with it. */
const KIND_KEY: Record<string, string> = {
  pathology: 'homeCollection.kind.pathology',
  radiology: 'homeCollection.kind.radiology',
  instrument: 'homeCollection.kind.instrument',
};

/**
 * The seven steps, top to bottom, each with the time it was reached — the
 * portal's order line. While no collector has accepted, the second step reads
 * "Finding a collector…".
 */
const StepTimeline = memo<{ order: LabOrder; months: string[] }>(function StepTimeline({ order, months }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const done = theme.dark ? DONE.dark[0] : DONE.light[0];
  const now = labOrderStepIndex(order);
  const findingCollector = order?.status === 'requested' || order?.status === 'confirmed';
  const last = LAB_ORDER_STEPS.length - 1;
  return (
    <View>
      {LAB_ORDER_STEPS.map((step, i) => {
        const isDone = i < now;
        const isNow = i === now;
        const at = i <= now ? formatRecordDateTime(labOrderStepAt(order, step?.key), months) : '';
        const label = i === 1 && findingCollector ? t('homeCollection.step.findingCollector') : t(STEP_LABEL_KEY[step?.key] ?? '');
        return (
          <View key={step?.key} style={styles.event}>
            <View style={styles.eventRail}>
              <View
                style={[
                  styles.stepDot,
                  isDone
                    ? { backgroundColor: done, borderColor: done }
                    : isNow
                      ? { backgroundColor: theme.colors.primary, borderColor: theme.colors.primaryContainer }
                      : { backgroundColor: theme.colors.surface, borderColor: theme.colors.outlineVariant },
                ]}
              >
                {isDone ? <Icon name="check" size={9} color={theme.colors.onPrimary} /> : null}
              </View>
              {i < last ? <View style={[styles.eventLine, { backgroundColor: isDone ? done : theme.colors.outlineVariant }]} /> : null}
            </View>
            <View style={[styles.flex, styles.stepBody, i < last && styles.eventBody]}>
              <Text
                style={[
                  styles.stepTitle,
                  {
                    color: isNow || isDone ? theme.colors.onSurface : muted,
                    fontFamily: isNow ? fontFamilies.semibold : fontFamilies.regular,
                  },
                ]}
              >
                {label}
              </Text>
              {at ? <Text style={[styles.eventMeta, { color: muted }]}>{at}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
});

/**
 * One home-collection order, as the portal's order sheet holds it — where it
 * stands, the hospital's note, the collector, where and when, every line with
 * the charge and the total, the bill, and its steps — and, until a collector
 * is on the way, the way to cancel it. At the door it leads with the OTP the
 * patient tells the collector. It opens with the list's copy, then follows the
 * order every 10 s while it is still going, as the portal does; a cancel
 * answers with the order as it now stands.
 */
export const LabOrderDetailScreen = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const months = useMonthNames();
  const insets = useSafeAreaInsets();
  const { toastStore } = useStores();
  const navigation = useNavigation<NativeStackNavigationProp<HomeCollectionStackParamList>>();
  const route = useRoute<RouteProp<HomeCollectionStackParamList, 'LabOrderDetail'>>();
  const orderId = route?.params?.orderId ?? route?.params?.order?.orderId ?? 0;
  const viewModel = useLabOrders(orderId);
  const { replaceOrder } = viewModel;
  const order: LabOrder | null =
    viewModel.orders.find(row => row?.orderId === orderId) ?? route?.params?.order ?? null;
  const [asking, setAsking] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);

  // The collector set out (or the desk moved it on): the order can no longer be moved or
  // called off, so an open sheet or question goes — it must not pop up again later by itself.
  const cancellable = canCancelLabOrder(order);
  useEffect(() => {
    if (!cancellable) {
      setRescheduling(false);
      setAsking(false);
    }
  }, [cancellable]);
  const muted = theme.colors.onSurfaceVariant;
  const [toneInk, toneTint] = theme.dark ? HOME_TONE.dark : HOME_TONE.light;
  const [done, doneTint] = theme.dark ? DONE.dark : DONE.light;
  const warnInk = theme.dark ? '#F5C26B' : '#8A5A00';
  const warnTint = theme.dark ? '#3A2E14' : '#FEF3E0';

  const confirmCancel = useCallback(async () => {
    if (!order?.orderId || isCancelling) return;
    setIsCancelling(true);
    try {
      const updated = await LabOrderRepository.cancel(order?.orderId ?? 0);
      replaceOrder(updated ?? { ...order, status: 'cancelled' });
      setAsking(false);
      // The backend answers with the order and no words of its own.
      toastStore.show(t('homeCollection.cancelled'), 'success');
    } catch (e: any) {
      console.log('cancelLabOrder error ==>', e?.message);
      toastStore.show(serverMessageOf(e) || t('common.somethingWentWrong'), 'error');
    } finally {
      setIsCancelling(false);
    }
  }, [order, isCancelling, toastStore, t, replaceOrder]);

  // The Bills list itself: a bare 'Bills' reopened whatever bill was left open there.
  const openBills = useCallback(
    () =>
      navigation
        ?.getParent?.<DrawerNavigationProp<DrawerParamList>>()
        ?.navigate?.('Bills', { screen: 'BillsList', pop: true }),
    [navigation],
  );

  // The order as the server answered a reschedule or a rating; a re-read when it sent none.
  const applyUpdate = useCallback(
    (updated: LabOrder | null) => {
      if (updated?.orderId) replaceOrder(updated);
      else viewModel?.refresh?.();
    },
    [replaceOrder, viewModel],
  );

  // The Reports tab itself, as the portal links "View my report".
  const openReports = useCallback(
    () =>
      navigation
        ?.getParent?.<DrawerNavigationProp<DrawerParamList>>()
        ?.navigate?.('MainTabs', { screen: 'ReportsTab', params: { screen: 'ReportsHome', pop: true } }),
    [navigation],
  );

  // The prescription the patient sent instead of tests, opened in the app.
  const rxUrl = getFileUrl(order?.rxFileId);
  const openRx = useCallback(() => {
    if (!rxUrl) return;
    navigation.navigate('FileViewer', {
      url: rxUrl,
      filename: order?.rxFileId ?? '',
      title: t('homeCollection.rxAttached'),
      subtitle: orderNumber(order),
      canDownload: true,
      // The stored name may carry no extension: the server says what the file is.
      typeFromServer: true,
    });
  }, [navigation, rxUrl, order, t]);

  const tests = (order?.items ?? []).filter(item => item?.kind !== 'instrument');
  const instruments = (order?.items ?? []).filter(item => item?.kind === 'instrument');
  const activity = activityEvents(order);
  const cancelled = order?.status === 'cancelled';

  return (
    <RecordDetailScreen
      title={t('homeCollection.orderTitle', { number: orderNumber(order) })}
      subtitle={[order?.patientName, formatRecordDateTime(order?.createdAt, months)].filter(Boolean).join(' · ')}
      isLoading={!order && viewModel.isLoading}
      isRefreshing={viewModel.isRefreshing}
      error={order ? null : viewModel.error ?? ''}
      errorFallback={t('homeCollection.openFailed')}
      onRetry={viewModel.retry}
      onRefresh={viewModel.refresh}
      // Opened from the drawer: no tab bar to clear.
      bottomPadding={insets.bottom + 24}
    >
      {order ? (
        <>
          {cancelled ? (
            <View style={[styles.cancelledBanner, { backgroundColor: theme.colors.surfaceVariant }]}>
              <Icon name="cancel" size={16} color={muted} />
              <Text style={[styles.cancelledText, { color: muted }]}>{t('homeCollection.cancelledBanner')}</Text>
            </View>
          ) : null}

          {/* ── On the way: where the collector is ── */}
          {order?.status === 'on_the_way' && !hasCollectorArrived(order) ? <LabOrderTrackingCard order={order} /> : null}

          {/* ── At the door: the collector is here ── */}
          {hasCollectorArrived(order) ? (
            <View style={[styles.arrived, { backgroundColor: doneTint }]}>
              <View style={[styles.arrivedIcon, { backgroundColor: done }]}>
                <Icon name="map-marker-check" size={20} color={theme.dark ? '#0B1F16' : '#FFFFFF'} />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.arrivedTitle, { color: theme.colors.onSurface }]}>{t('homeCollection.arrivedTitle')}</Text>
                <Text style={[styles.arrivedHint, { color: muted }]}>
                  {[formatRecordTime(order?.arrivedAt), t('homeCollection.arrivedHint')].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </View>
          ) : null}

          {/* ── The code the patient tells the collector ── */}
          {showsLabOrderOtp(order) ? (
            <View style={[styles.otp, { backgroundColor: theme.colors.surface, borderColor: theme.colors.primary }]}>
              <View style={styles.flex}>
                <Text style={[styles.otpTitle, { color: theme.colors.onSurface }]}>{t('homeCollection.otpTitle')}</Text>
                <Text style={[styles.otpHint, { color: muted }]}>{t('homeCollection.otpHint')}</Text>
              </View>
              <Text
                selectable
                accessibilityLabel={`${t('homeCollection.otpTitle')}: ${(order?.otp ?? '').split('').join(' ')}`}
                style={[styles.otpCode, { color: theme.colors.primary }]}
              >
                {order?.otp}
              </Text>
            </View>
          ) : null}

          {/* ── Where it stands ── */}
          <DetailCard>
            <View style={styles.heroTop}>
              <View style={[styles.heroIcon, { backgroundColor: toneTint }]}>
                <Icon name="home-heart" size={22} color={toneInk} />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.heroLabel, { color: muted }]}>{t('homeCollection.total')}</Text>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.heroAmount, { color: theme.colors.onSurface }]}
                >
                  {formatTaka(order?.totalAmount)}
                </Text>
              </View>
              <StatusChip order={order} />
            </View>
            {order?.staffNote ? (
              <View style={[styles.note, { backgroundColor: warnTint }]}>
                <Icon name="information-outline" size={16} color={warnInk} />
                <Text style={[styles.noteText, { color: warnInk }]}>
                  <Text style={styles.noteLabel}>{`${t('homeCollection.hospitalNote')}: `}</Text>
                  {order?.staffNote}
                </Text>
              </View>
            ) : null}
            {order?.collectorName && !cancelled ? (
              <View style={[styles.note, { backgroundColor: doneTint }]}>
                <Icon name="account-check-outline" size={18} color={done} />
                <View style={styles.flex}>
                  <Text style={[styles.collectorLabel, { color: done }]}>{t('homeCollection.collector')}</Text>
                  <Text style={[styles.collectorName, { color: theme.colors.onSurface }]}>
                    {order?.collectorName}
                  </Text>
                </View>
              </View>
            ) : null}
          </DetailCard>

          {/* ── Where and when ── */}
          <DetailCard>
            <DetailHeading icon="map-marker-outline">{t('homeCollection.whereWhen')}</DetailHeading>
            <DetailFacts
              facts={[
                { label: t('homeCollection.address'), value: orderAddress(order), wide: true },
                { label: t('homeCollection.phone'), value: order?.phone },
                {
                  label: t('homeCollection.preferredDate'),
                  value: order?.preferredDate ? formatRecordDate(order?.preferredDate, months) : '',
                },
                { label: t('homeCollection.preferredTime'), value: slotLabel(order?.preferredTime, t) },
                {
                  label: t('homeCollection.payment'),
                  value: order?.paymentMethod === 'cash' ? t('homeCollection.cashToCollector') : '',
                },
                // Full width, and last: between two half-width facts it would leave half a row empty.
                { label: t('homeCollection.note'), value: order?.note, wide: true },
              ]}
            />
            {rxUrl ? (
              <Pressable onPress={openRx} accessibilityRole="button" style={styles.bill}>
                <Icon name="file-document-outline" size={15} color={theme.colors.primary} />
                <Text style={[styles.billText, { color: theme.colors.primary }]}>{t('homeCollection.rxAttached')}</Text>
                <Icon name="chevron-right" size={16} color={theme.colors.primary} />
              </Pressable>
            ) : null}
          </DetailCard>

          {/* ── What it is for and what it comes to ── */}
          <DetailCard>
            <DetailHeading icon="flask-outline">
              {t('homeCollection.tests')}
              {tests.length ? ` (${tests.length})` : ''}
            </DetailHeading>
            {[...tests, ...instruments].map((item, index) => (
              <View
                key={`${item?.itemId}-${index}`}
                style={[styles.line, index > 0 && styles.lineDivided, { borderTopColor: theme.colors.outlineVariant }]}
              >
                <View style={styles.flex}>
                  <Text style={[styles.lineName, { color: theme.colors.onSurface }]}>{item?.itemName || '—'}</Text>
                  {KIND_KEY[item?.kind ?? ''] ? (
                    <Text style={[styles.lineKind, { color: muted }]}>{t(KIND_KEY[item?.kind ?? ''])}</Text>
                  ) : null}
                </View>
                <Text style={[styles.lineAmount, { color: theme.colors.onSurface }]}>{formatTaka(item?.price)}</Text>
              </View>
            ))}
            {(order?.homeCollectionFee ?? 0) > 0 ? (
              <View style={[styles.line, styles.lineDivided, { borderTopColor: theme.colors.outlineVariant }]}>
                <Text style={[styles.lineName, styles.flex, { color: theme.colors.onSurface }]}>
                  {t('homeCollection.charge')}
                </Text>
                <Text style={[styles.lineAmount, { color: theme.colors.onSurface }]}>
                  {formatTaka(order?.homeCollectionFee)}
                </Text>
              </View>
            ) : null}
            <View style={[styles.totalRow, { backgroundColor: theme.colors.primaryContainer }]}>
              <Text style={[styles.totalLabel, { color: theme.colors.onPrimaryContainer }]}>{t('homeCollection.total')}</Text>
              <Text style={[styles.totalLabel, { color: theme.colors.onPrimaryContainer }]}>{formatTaka(order?.totalAmount)}</Text>
            </View>
            {order?.billId ? (
              <Pressable onPress={openBills} accessibilityRole="button" style={styles.bill}>
                <Icon name="receipt" size={15} color={theme.colors.primary} />
                <Text style={[styles.billText, { color: theme.colors.primary }]}>
                  {order?.billCode
                    ? t('homeCollection.billLine', { code: order?.billCode })
                    : t('homeCollection.billLineNoCode')}
                </Text>
                <Icon name="chevron-right" size={16} color={theme.colors.primary} />
              </Pressable>
            ) : null}
          </DetailCard>

          {/* ── Its steps, and what else happened — never the staff's notes ── */}
          {!cancelled || activity.length ? (
            <DetailCard>
              <DetailHeading icon="timeline-clock-outline">{t('homeCollection.timeline')}</DetailHeading>
              {!cancelled ? <StepTimeline order={order} months={months} /> : null}
              {activity.length ? (
                <View style={[styles.activity, !cancelled && styles.lineDivided, { borderTopColor: theme.colors.outlineVariant }]}>
                  <Text style={[styles.activityTitle, { color: muted }]}>{t('homeCollection.activity')}</Text>
                  {activity.map((event, index) => (
                    <Text key={`${event?.eventId}-${index}`} style={[styles.eventMeta, { color: muted }]}>
                      {[formatRecordDateTime(event?.createdAt, months), t(ACTIVITY_LABEL_KEY[event?.eventType ?? ''])]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  ))}
                </View>
              ) : null}
            </DetailCard>
          ) : null}

          {isLabOrderReportReady(order) ? (
            <CustomButton icon="file-chart-outline" onPress={openReports} style={styles.cancelButton}>
              {t('homeCollection.viewReport')}
            </CustomButton>
          ) : null}

          {isLabOrderCollected(order) ? <LabOrderRatingCard order={order} onSaved={applyUpdate} /> : null}

          {/* Until the collector sets out: another time, or call it off — the portal's two buttons. */}
          {canCancelLabOrder(order) ? (
            <View style={styles.actions}>
              <CustomButton
                mode="outlined"
                icon="calendar-edit"
                onPress={() => setRescheduling(true)}
                disabled={isCancelling}
                style={styles.cancelButton}
              >
                {t('homeCollection.reschedule')}
              </CustomButton>
              <CustomButton
                mode="outlined"
                icon="cancel"
                onPress={() => setAsking(true)}
                disabled={isCancelling}
                textColor={theme.colors.error}
                style={[styles.cancelButton, { borderColor: theme.colors.error }]}
              >
                {t('homeCollection.cancelOrder')}
              </CustomButton>
            </View>
          ) : null}

          <LabOrderRescheduleSheet
            visible={rescheduling && canCancelLabOrder(order)}
            order={order}
            onClose={() => setRescheduling(false)}
            onRescheduled={applyUpdate}
          />

          <CustomDialog
            visible={asking}
            title={t('homeCollection.cancelTitle')}
            tone="danger"
            icon="close-circle-outline"
            message={t('homeCollection.cancelMessage')}
            confirmText={t('homeCollection.cancelOrder')}
            cancelText={t('common.cancel')}
            loading={isCancelling}
            onConfirm={confirmCancel}
            onDismiss={() => {
              if (!isCancelling) setAsking(false);
            }}
          />
        </>
      ) : null}
    </RecordDetailScreen>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroIcon: {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
  },
  heroAmount: {
    fontFamily: fontFamilies.bold,
    fontSize: 24,
    marginTop: 1,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  noteText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  noteLabel: {
    fontFamily: fontFamilies.semibold,
  },
  collectorLabel: {
    fontFamily: fontFamilies.medium,
    fontSize: 11.5,
  },
  collectorName: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13.5,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  lineDivided: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  lineName: {
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
  },
  lineKind: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
    marginTop: 1,
  },
  lineAmount: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13.5,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 6,
  },
  totalLabel: {
    fontFamily: fontFamilies.bold,
    fontSize: 14.5,
  },
  bill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    marginTop: 2,
  },
  billText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
  },
  event: {
    flexDirection: 'row',
  },
  eventRail: {
    alignItems: 'center',
    width: 14,
  },
  stepDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  eventLine: {
    width: 2,
    flex: 1,
    marginTop: 2,
  },
  eventBody: {
    marginLeft: 10,
    paddingBottom: 12,
  },
  stepBody: {
    marginLeft: 10,
    minHeight: 30,
  },
  stepTitle: {
    fontSize: 13.5,
  },
  activity: {
    gap: 4,
    paddingTop: 10,
    marginTop: 2,
  },
  activityTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
  },
  arrived: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  arrivedIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrivedTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14.5,
  },
  arrivedHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    marginTop: 1,
  },
  otp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  otpTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  otpHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 1,
  },
  otpCode: {
    fontFamily: fontFamilies.bold,
    fontSize: 26,
    letterSpacing: 6,
  },
  eventMeta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 1,
  },
  cancelButton: {
    borderRadius: 12,
    marginTop: 4,
  },
  // Stacked full width: side by side, "Cancel order" was cut off on a narrow phone.
  actions: {
    gap: 8,
  },
  cancelledBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  cancelledText: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
});

export default LabOrderDetailScreen;
