import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { BillsRepository, CollectorJob, formatLongDate, formatTaka, readLocation, useStores } from '@app/core';
import { DrawerNavigationProp } from '@react-navigation/drawer';
import type { DrawerParamList } from '../../navigation/DrawerNavigator';
import { CustomButton, CustomInput, fontFamilies } from '@app/ui';
import Code128Barcode from '../../components/Code128Barcode';
import { useMonthNames } from '../../hooks/useMonthNames';
import type { CollectorStackParamList } from '../../navigation/CollectorStackNavigator';
import { DetailCard, DetailHeading, RecordDetailScreen } from '../patient/reports/RecordDetail';
import { bdInstant } from '../patient/homeCollection/labOrderUi';
import { formatRecordTime } from '../patient/reports/reportsUi';
import { useCollector } from './CollectorContext';
import CollectorInvoiceCard from './CollectorInvoiceCard';
import { COLLECTOR_DONE, COLLECTOR_WARN, openLink } from './CollectorJobRow';
import CollectorRouteMap from './CollectorRouteMap';
import { printTubeLabels } from './tubeLabels';
import {
  cashProblem,
  cashRule,
  checklistFor,
  collectorStatusLabel,
  directionsUrl,
  distanceText,
  isWaitingForDesk,
  jobPhase,
  slotText,
  tubeColour,
  tubeSummary,
  uniqueJobs,
  whoOf,
} from './collectorUi';
import { useCollectorActions } from './useCollectorActions';
import { useCollectorJobs } from './useCollectorJobs';

const STEP_KEYS = ['collector.step.onTheWay', 'collector.step.arrived', 'collector.step.verify', 'collector.step.collect'];

/** "Starts in 25 min", "The slot has started…" — from the visit's day and slot, in Dhaka time. */
const countdown = (job: CollectorJob | null, now: number, t: (key: string, options?: Record<string, unknown>) => string): string => {
  const start = /^(\d{2}:\d{2})/.exec(job?.slot ?? '')?.[1];
  if (!job?.visitDate || !start) return '';
  const at = bdInstant(`${job.visitDate}T${start}:00`);
  if (Number.isNaN(at)) return '';
  const minutes = Math.round((at - now) / 60_000);
  if (minutes <= 0) return t('collector.slotStarted');
  if (minutes < 60) return t('collector.startsInMin', { count: minutes });
  if (minutes < 24 * 60) return t('collector.startsInHours', { h: Math.floor(minutes / 60), m: minutes % 60 });
  return t('collector.startsInDays', { count: Math.round(minutes / (24 * 60)) });
};

/**
 * One visit, as the portal's job screen walks it: before going (the tubes to
 * carry, fasting, the cash), on the way, at the door (the patient's code and
 * the checklist), the collection (tubes, cash, remarks), and after it (the
 * bill, the invoice to send, the tube barcodes) — with "Can't collect" until
 * the sample is taken. The job is followed in the day's list every 10 s.
 */
export const CollectorJobScreen = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const months = useMonthNames();
  const navigation = useNavigation<NativeStackNavigationProp<CollectorStackParamList>>();
  const route = useRoute<RouteProp<CollectorStackParamList, 'CollectorJob'>>();
  const orderId = route?.params?.orderId ?? route?.params?.job?.orderId ?? 0;
  const { me, here, setHere, status } = useCollector();
  const { toastStore } = useStores();

  // Where the phone is, once, for the distance and the route — as the portal reads it when the page opens.
  useEffect(() => {
    if (here) return;
    let live = true;
    readLocation(false)
      .then(found => {
        if (live && found?.ok) setHere({ lat: found.lat, lng: found.lng });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const viewModel = useCollectorJobs();
  const actions = useCollectorActions({ onJob: viewModel.replaceJob, onChanged: viewModel.reload });
  const data = viewModel?.data ?? null;
  // The list's copy shows only until this screen has read the day: a job that
  // is then in no list was cancelled or given to someone else — "not found".
  const readAt = viewModel?.readAt ?? null;
  const job: CollectorJob | null = useMemo(
    () =>
      uniqueJobs(data?.jobs, data?.otherDays, data?.toHandOver, data?.history, data?.open).find(
        row => row?.orderId === orderId,
      ) ?? (readAt === null ? route?.params?.job ?? null : null),
    [data, orderId, route?.params?.job, readAt],
  );

  // The desk unlinked this account: collector mode closes.
  useEffect(() => {
    if (status === 'patient') {
      navigation?.getParent?.<DrawerNavigationProp<DrawerParamList>>()?.navigate?.('MainTabs', { screen: 'DashboardTab' });
    }
  }, [status, navigation]);

  const muted = theme.colors.onSurfaceVariant;
  const [doneInk, doneTint] = theme.dark ? COLLECTOR_DONE.dark : COLLECTOR_DONE.light;
  const [warnInk, warnTint] = theme.dark ? COLLECTOR_WARN.dark : COLLECTOR_WARN.light;
  const phase = jobPhase(job);
  const waiting = isWaitingForDesk(job);
  /** This job's step is out (its spinner). */
  const busy = actions.isBusy(undefined, orderId);
  /** Any step is out, from this screen or another: every button waits — one step at a time. */
  const held = actions.isBusy();

  const [otp, setOtp] = useState('');
  const [ticked, setTicked] = useState<Record<number, boolean>>({});
  const [cash, setCash] = useState('');
  const [remarks, setRemarks] = useState('');
  const [failing, setFailing] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // The cash starts at the order's total, as on the portal; a new step starts its own inputs afresh.
  const amount = job?.amount ?? 0;
  useEffect(() => {
    setCash(cashRule(job) ? String(amount) : '');
  }, [job?.orderId, phase, amount]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setOtp('');
    setTicked({});
  }, [job?.orderId, phase]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const checklist = useMemo(() => checklistFor(me, job, t), [me, job, t]);
  const allTicked = checklist.every((_, index) => ticked[index]);
  const problem = cashProblem(job, cash);
  const rule = cashRule(job);
  const canVerify = allTicked && (!job?.needsOtp || otp.length >= 4) && !held;
  const canCollect = !held && problem === null;

  const leave = useCallback(() => {
    if (navigation?.canGoBack?.()) navigation.goBack();
  }, [navigation]);

  const sendFail = useCallback(async () => {
    if (!job || !failing?.trim()) return;
    const sent = await actions.fail(job, failing.trim());
    if (sent) leave();
  }, [job, failing, actions, leave]);

  const invoiceUrl = job?.billPublicId ? BillsRepository.getInvoicePdfUrl(job.billPublicId) : '';
  const openInvoice = useCallback(() => {
    if (!invoiceUrl) return;
    navigation.navigate('FileViewer', {
      url: invoiceUrl,
      filename: `CashMemo_${job?.billCode || job?.orderId}.pdf`,
      title: t('collector.invoice'),
      subtitle: [job?.billCode, job?.patientName].filter(Boolean).join(' · '),
      canDownload: true,
      fresh: true,
      typeFromServer: true,
    });
  }, [invoiceUrl, navigation, job, t]);

  const route_ = directionsUrl(job, here);
  const labelled = (job?.tubes ?? []).filter(tube => !!tube?.barcode).length;
  const printLabels = useCallback(async () => {
    const printed = await printTubeLabels(job);
    if (!printed) toastStore.show(t('collector.printFailed'), 'error');
  }, [job, toastStore, t]);
  const tests = job?.tests ?? [];

  // ── The one main step button ──
  const action =
    !job || waiting || failing !== null
      ? null
      : phase === 0
        ? { label: t('collector.startGo'), icon: 'motorbike', onPress: () => actions.start(job), disabled: held }
        : phase === 1
          ? { label: t('collector.arrived'), icon: 'map-marker-check', onPress: () => actions.arrive(job), disabled: held }
          : phase === 2
            ? { label: t('collector.verifyStart'), icon: 'shield-check', onPress: () => actions.verify(job, otp), disabled: !canVerify }
            : phase === 3
              ? {
                  label: t('collector.markCollected'),
                  icon: 'test-tube',
                  onPress: () => actions.collect(job, rule ? Number(cash) : null, remarks),
                  disabled: !canCollect,
                }
              : null;

  return (
    <RecordDetailScreen
      title={phase === 3 ? t('collector.labelCollect') : job?.orderCode || t('collector.job')}
      subtitle={[job?.visitDate ? formatLongDate(job.visitDate, months) : '', slotText(job?.slot)].filter(Boolean).join(' · ')}
      isLoading={!job && viewModel?.isLoading}
      isRefreshing={!!viewModel?.isRefreshing}
      error={job ? null : viewModel?.error ?? ''}
      errorFallback={t('collector.jobNotFound')}
      onRetry={viewModel.retry}
      onRefresh={viewModel.refresh}
      bottomPadding={insets.bottom + 24}
      // The step's one button stays in reach under the scroll (and above the keyboard while typing).
      footer={
        action ? (
          <CustomButton
            icon={action.icon}
            onPress={action.onPress}
            disabled={action.disabled}
            loading={busy && !actions.isBusy('fail')}
            style={styles.mainButton}
          >
            {action.label}
          </CustomButton>
        ) : null
      }
    >
      {job ? (
        <>
          {/* ── Who and where ── */}
          <DetailCard>
            <View style={styles.headRow}>
              <View style={styles.flex}>
                <Text style={[styles.who, { color: theme.colors.onSurface }]}>{whoOf(job)}</Text>
                <Text style={[styles.meta, { color: muted }]}>
                  {[[job?.address, job?.landmark].filter(Boolean).join(', '), job?.zoneName, distanceText(here, job)]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: phase === 4 && !waiting ? doneTint : waiting ? warnTint : theme.colors.primaryContainer }]}>
                <Text style={[styles.pillText, { color: phase === 4 && !waiting ? doneInk : waiting ? warnInk : theme.colors.primary }]}>
                  {collectorStatusLabel(job, t)}
                </Text>
              </View>
            </View>
            {job?.note ? <Text style={[styles.meta, { color: muted }]}>{`${t('collector.patientNote')}: ${job.note}`}</Text> : null}
            {phase < 4 ? (
              <View style={styles.stack}>
                {job?.phone ? (
                  <CustomButton
                    mode="contained-tonal"
                    icon="phone"
                    onPress={() => openLink(`tel:${job.phone}`)}
                    buttonColor={theme.colors.primaryContainer}
                    textColor={theme.colors.onPrimaryContainer}
                    style={styles.stackButton}
                  >
                    {t('collector.callPatient')}
                  </CustomButton>
                ) : null}
                {route_ ? (
                  <CustomButton
                    mode="contained-tonal"
                    icon="navigation-variant-outline"
                    onPress={() => openLink(route_)}
                    buttonColor={theme.colors.primaryContainer}
                    textColor={theme.colors.onPrimaryContainer}
                    style={styles.stackButton}
                  >
                    {t('collector.navigate')}
                  </CustomButton>
                ) : null}
              </View>
            ) : null}
          </DetailCard>

          {waiting ? (
            <View style={[styles.notice, { backgroundColor: warnTint }]}>
              <Icon name="account-clock-outline" size={18} color={warnInk} />
              <Text style={[styles.noticeText, { color: warnInk }]}>{t('collector.waitingDeskHint')}</Text>
            </View>
          ) : null}

          {/* ── The steps ── */}
          {!waiting && phase < 4 ? (
            <View
              style={[
                styles.steps,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.outlineVariant },
              ]}
            >
              {STEP_KEYS.map((key, index) => {
                const isDone = index < phase;
                const isNow = index === phase;
                return (
                  <View key={key} style={styles.step}>
                    <View
                      style={[
                        styles.stepBar,
                        { backgroundColor: isDone ? doneInk : isNow ? theme.colors.primary : theme.colors.outlineVariant },
                      ]}
                    />
                    <Text
                      numberOfLines={1}
                      style={[styles.stepText, { color: isNow ? theme.colors.primary : isDone ? theme.colors.onSurface : muted }]}
                    >
                      {t(key)}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          {/* ── Before going ── */}
          {!waiting && phase === 0 ? (
            <DetailCard>
              <DetailHeading icon="bag-personal-outline">{t('collector.beforeYouGo')}</DetailHeading>
              {countdown(job, now, t) ? (
                <Text style={[styles.strongText, { color: theme.colors.primary }]}>{countdown(job, now, t)}</Text>
              ) : null}
              <Text style={[styles.meta, { color: muted }]}>
                {`${t('collector.carryTubes')}: ${tubeSummary(job) || t('collector.asTestsNeed')}`}
              </Text>
              {(job?.fasting ?? []).length ? (
                <Text style={[styles.meta, { color: warnInk }]}>{`${t('collector.fasting')}: ${(job?.fasting ?? []).join('; ')}`}</Text>
              ) : null}
              <Text style={[styles.meta, { color: muted }]}>
                {rule
                  ? `${t('collector.cashToCollect')}: ${formatTaka(rule.max)}${
                      rule.min !== null ? ` · ${t('collector.minimum', { amount: formatTaka(rule.min), pct: rule.percent ?? 0 })}` : ''
                    }`
                  : (job?.billDue ?? 0) > 0
                    ? `${t('collector.payment')}: ${t('collector.due')} ${formatTaka(job?.billDue ?? 0)}`
                    : `${t('collector.payment')}: ${t('collector.paid')}`}
              </Text>
            </DetailCard>
          ) : null}

          {/* ── The way there, before going and on the way ── */}
          {!waiting && (phase === 0 || phase === 1) ? <CollectorRouteMap job={job} here={here} mapsUrl={route_} /> : null}

          {/* ── At the door: arrived, the code and the checklist ── */}
          {!waiting && phase >= 2 && phase < 4 && job?.arrivedAt ? (
            <View style={[styles.notice, { backgroundColor: doneTint }]}>
              <Icon name="map-marker-check" size={18} color={doneInk} />
              <Text style={[styles.noticeText, { color: doneInk }]}>
                {t('collector.arrivedAt', { time: formatRecordTime(job.arrivedAt) })}
              </Text>
            </View>
          ) : null}
          {!waiting && phase === 2 ? (
            <DetailCard>
              {job?.needsOtp ? (
                <>
                  <DetailHeading icon="numeric">{t('collector.enterOtp')}</DetailHeading>
                  <CustomInput
                    label={t('collector.otp')}
                    value={otp}
                    onChangeText={text => setOtp(String(text ?? '').replace(/\D/g, '').slice(0, 6))}
                    keyboardType="numeric"
                    compact
                  />
                  <Text style={[styles.meta, styles.otpHelp, { color: muted }]}>{t('collector.otpHelp')}</Text>
                </>
              ) : null}
              <DetailHeading icon="clipboard-check-outline">{t('collector.checklistTitle')}</DetailHeading>
              {checklist.map((line, index) => (
                <Pressable
                  key={`${index}-${line}`}
                  onPress={() => setTicked(previous => ({ ...previous, [index]: !previous[index] }))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: !!ticked[index] }}
                  style={styles.checkRow}
                >
                  <Icon
                    name={ticked[index] ? 'checkbox-marked' : 'checkbox-blank-outline'}
                    size={22}
                    color={ticked[index] ? theme.colors.primary : muted}
                  />
                  <Text style={[styles.checkText, { color: theme.colors.onSurface }]}>{line}</Text>
                </Pressable>
              ))}
            </DetailCard>
          ) : null}

          {/* ── Collecting: the tubes, the cash, remarks ── */}
          {!waiting && phase === 3 ? (
            <DetailCard>
              <DetailHeading icon="test-tube">{t('collector.tubes')}</DetailHeading>
              {(job?.tubes ?? []).length ? (
                (job?.tubes ?? []).map((tube, index) => (
                  <View key={`${tube?.tubeId}-${index}`} style={styles.tube}>
                    <View style={[styles.tubeBar, { backgroundColor: tubeColour(tube?.container) }]} />
                    <View style={styles.flex}>
                      <Text style={[styles.strongText, { color: theme.colors.onSurface }]}>
                        {[t('collector.tubeN', { n: index + 1 }), tube?.container, tube?.sampleType].filter(Boolean).join(' · ')}
                      </Text>
                      <Text style={[styles.meta, { color: muted }]}>{tube?.tests ?? ''}</Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={[styles.meta, { color: muted }]}>{t('collector.noTubes')}</Text>
              )}
              {rule ? (
                <>
                  <CustomInput
                    label={t('collector.cashCollected', { due: formatTaka(rule.max) })}
                    value={cash}
                    onChangeText={text => setCash(String(text ?? '').replace(/[^\d.]/g, ''))}
                    keyboardType="numeric"
                    compact
                    style={styles.input}
                  />
                  {problem === 'above' ? (
                    <Text style={[styles.meta, { color: theme.colors.error }]}>
                      {t('collector.moreThanTotal', { amount: formatTaka(rule.max) })}
                    </Text>
                  ) : null}
                  {rule.min !== null ? (
                    <Text style={[styles.meta, { color: problem === 'below' ? theme.colors.error : muted }]}>
                      {problem === 'below'
                        ? t('collector.belowMinimum', { amount: formatTaka(rule.min), pct: rule.percent ?? 0 })
                        : t('collector.minimum', { amount: formatTaka(rule.min), pct: rule.percent ?? 0 })}
                    </Text>
                  ) : null}
                </>
              ) : null}
              <CustomInput
                label={t('collector.remarks')}
                value={remarks}
                onChangeText={text => setRemarks(String(text ?? '').slice(0, 500))}
                placeholder={t('collector.remarksPlaceholder')}
                compact
                style={styles.input}
              />
              <Text style={[styles.meta, { color: muted }]}>{t('collector.collectNote')}</Text>
            </DetailCard>
          ) : null}

          {/* ── After: the bill, the invoice, the barcodes ── */}
          {!waiting && phase === 4 ? (
            <>
              <View style={[styles.notice, { backgroundColor: doneTint }]}>
                <Icon name="check-circle" size={18} color={doneInk} />
                <Text style={[styles.noticeText, { color: doneInk }]}>
                  {[
                    collectorStatusLabel(job, t),
                    job?.collectedAt ? formatRecordTime(job.collectedAt) : '',
                    job?.cashCollected !== null ? `${t('collector.cash')} ${formatTaka(job?.cashCollected ?? 0)}` : '',
                    job?.billCode ? `${t('collector.bill')} ${job.billCode}` : '',
                    job?.handoverAt ? t('collector.handedOverShort') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              {job?.billPublicId ? (
                <CollectorInvoiceCard
                  job={job}
                  invoiceUrl={invoiceUrl}
                  smsBusy={actions.isBusy('sms', job?.orderId)}
                  disabled={held}
                  onSendSms={() => {
                    actions.sendSms(job);
                  }}
                  onViewPdf={openInvoice}
                />
              ) : null}
              {/* Only with tubes, as on the portal: an order without any (a prescription order, tests with no
                  container, the desk's verify without OTP) gets no barcodes to wait for. */}
              {(job?.tubes ?? []).length > 0 ? (
                <DetailCard>
                  <DetailHeading icon="barcode">{t('collector.tubeLabels')}</DetailHeading>
                  {(job?.tubes ?? []).some(tube => !!tube?.barcode) ? (
                    (job?.tubes ?? [])
                      .filter(tube => !!tube?.barcode)
                      .map((tube, index) => (
                        <View key={`${tube?.tubeId}-${index}`} style={styles.label}>
                          <Code128Barcode value={tube?.barcode} height={46} align="center" />
                          <Text style={[styles.labelText, { color: theme.colors.onSurface }]}>
                            {`${job?.billCode || job?.orderCode}/${tube?.barcode}`}
                          </Text>
                          <Text style={[styles.meta, { color: muted }]}>
                            {[tube?.container, tube?.tests].filter(Boolean).join(' · ')}
                          </Text>
                        </View>
                      ))
                  ) : (
                    <Text style={[styles.meta, { color: warnInk }]}>{t('collector.noBarcode')}</Text>
                  )}
                  {labelled > 0 ? (
                    <CustomButton icon="printer" onPress={printLabels} style={styles.input}>
                      {t('collector.printLabels', { count: labelled })}
                    </CustomButton>
                  ) : null}
                </DetailCard>
              ) : null}
            </>
          ) : null}

          {/* ── What is to be collected ── */}
          <DetailCard>
            <DetailHeading icon="flask-outline">
              {phase === 4 ? t('collector.tests') : t('collector.testsToCollect')}
              {tests.length ? ` (${tests.length})` : ''}
            </DetailHeading>
            {tests.length ? (
              tests.map((name, index) => (
                <Text key={`${index}-${name}`} style={[styles.testLine, { color: theme.colors.onSurface }]}>
                  {`• ${name}`}
                </Text>
              ))
            ) : (
              <Text style={[styles.meta, { color: muted }]}>{job?.hasPrescription ? t('collector.perPrescription') : '—'}</Text>
            )}
          </DetailCard>

          {/* ── Can't collect ── */}
          {!waiting && phase < 4 ? (
            failing === null ? (
              <CustomButton
                mode="outlined"
                icon="close-octagon-outline"
                onPress={() => setFailing('')}
                disabled={held}
                textColor={theme.colors.error}
                style={[styles.input, { borderColor: theme.colors.error }]}
              >
                {t('collector.cantCollect')}
              </CustomButton>
            ) : (
              <DetailCard>
                <DetailHeading icon="close-octagon-outline">{t('collector.whyCantCollect')}</DetailHeading>
                <CustomInput
                  label={t('collector.reason')}
                  value={failing}
                  onChangeText={text => setFailing(String(text ?? '').slice(0, 300))}
                  placeholder={t('collector.failPlaceholder')}
                  compact
                />
                <View style={styles.stack}>
                  <CustomButton
                    onPress={sendFail}
                    disabled={held || !failing.trim()}
                    loading={actions.isBusy('fail', job?.orderId)}
                    buttonColor={theme.colors.error}
                    style={styles.stackButton}
                  >
                    {t('collector.sendBack')}
                  </CustomButton>
                  <CustomButton mode="text" onPress={() => setFailing(null)} disabled={held} style={styles.stackButton}>
                    {t('common.back')}
                  </CustomButton>
                </View>
              </DetailCard>
            )
          ) : null}
        </>
      ) : null}
    </RecordDetailScreen>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  who: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
  },
  meta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    marginTop: 2,
  },
  /** Room between the OTP's help line and the checklist heading under it. */
  otpHelp: {
    marginBottom: 14,
  },
  strongText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13.5,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  pillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11.5,
  },
  buttons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  flexButton: {
    flex: 1,
    borderRadius: 12,
  },
  stack: {
    gap: 8,
    marginTop: 10,
  },
  // The stack's gap spaces them: CustomButton's own 8 dp margins on top of it made it 24.
  stackButton: {
    borderRadius: 12,
    marginVertical: 0,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noticeText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
  },
  steps: {
    flexDirection: 'row',
    gap: 6,
    padding: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  step: {
    flex: 1,
    gap: 4,
  },
  stepBar: {
    height: 4,
    borderRadius: 2,
  },
  stepText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
  },
  // 11 + 22 (the box) + 11: a 44 dp row to tick.
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
  },
  checkText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
  },
  tube: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  tubeBar: {
    width: 6,
    alignSelf: 'stretch',
    borderRadius: 3,
  },
  input: {
    marginTop: 8,
    borderRadius: 12,
  },
  label: {
    alignItems: 'center',
    gap: 2,
    paddingVertical: 8,
  },
  labelText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12.5,
  },
  testLine: {
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    paddingVertical: 2,
  },
  // In the pinned footer, whose padding spaces it.
  mainButton: {
    borderRadius: 12,
    marginVertical: 0,
  },
});

export default CollectorJobScreen;
