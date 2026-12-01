import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler } from 'react-native';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { ActivityIndicator, Switch, Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { DrawerNavigationProp } from '@react-navigation/drawer';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { CollectorJob, formatLongDate, formatTaka, toISODate } from '@app/core';
import { CustomButton, CustomDialog, fontFamilies } from '@app/ui';
import LiveMap, { LiveMapPoint } from '../../components/LiveMap';
import ScreenHeader from '../../components/ScreenHeader';
import { useFocusedStatusBar } from '../../hooks/useFocusedStatusBar';
import { useMonthNames } from '../../hooks/useMonthNames';
import type { CollectorStackParamList, CollectorTab } from '../../navigation/CollectorStackNavigator';
import type { DrawerParamList } from '../../navigation/DrawerNavigator';
import RecordState from '../patient/reports/RecordState';
import { formatRecordTime } from '../patient/reports/reportsUi';
import { useCollector } from './CollectorContext';
import { NewJobCard, OpenJobCard } from './CollectorJobCards';
import CollectorJobRow, { COLLECTOR_DONE, COLLECTOR_WARN, openLink } from './CollectorJobRow';
import {
  HANDOVER_LIMIT_MIN,
  VisitGroup,
  dayCounts,
  directionsUrl,
  distanceText,
  doneJobs,
  handoverSummary,
  jobsWaitingForDesk,
  newJobs,
  shortCode,
  slotText,
  visitsAhead,
} from './collectorUi';
import { useCollectorActions } from './useCollectorActions';
import { useCollectorJobs } from './useCollectorJobs';

const TABS: { key: CollectorTab; icon: string; labelKey: string }[] = [
  { key: 'jobs', icon: 'format-list-checks', labelKey: 'collector.tab.jobs' },
  { key: 'route', icon: 'map-marker-path', labelKey: 'collector.tab.route' },
  { key: 'handover', icon: 'cash-fast', labelKey: 'collector.tab.handover' },
  { key: 'me', icon: 'account-cog-outline', labelKey: 'collector.tab.me' },
];

const GROUP_KEY: Record<VisitGroup, string> = {
  onTheWay: 'collector.group.onTheWay',
  missed: 'collector.group.missed',
  today: 'collector.group.today',
  tomorrow: 'collector.group.tomorrow',
  later: 'collector.group.later',
  noDate: 'collector.group.noDate',
};

/** Earlier jobs shown before "Show more", as on the portal. */
const EARLIER_SHOWN = 10;

/**
 * Collector mode, as the portal's collector page: who I am and whether on
 * duty, my day in numbers, and four tabs — the jobs (new ones to accept, the
 * visits ahead, open ones to take, what was collected), the day's route, the
 * handover of samples and cash, and me.
 */
export const CollectorHomeScreen = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const months = useMonthNames();
  const navigation = useNavigation<NativeStackNavigationProp<CollectorStackParamList>>();
  const route = useRoute<RouteProp<CollectorStackParamList, 'CollectorHome'>>();
  const { me, here, status, showPatientMenu } = useCollector();
  const viewModel = useCollectorJobs();
  const actions = useCollectorActions({ onJob: viewModel.replaceJob, onChanged: viewModel.reload });
  const [tab, setTab] = useState<CollectorTab>(route?.params?.tab ?? 'jobs');
  const [showAllEarlier, setShowAllEarlier] = useState(false);
  const [confirmingHandover, setConfirmingHandover] = useState(false);
  useFocusedStatusBar(theme.dark ? 'light-content' : 'dark-content');

  // A menu row asks for a tab.
  const askedTab = route?.params?.tab;
  const askedAt = route?.params?.openedAt;
  useEffect(() => {
    if (askedTab) setTab(askedTab);
  }, [askedTab, askedAt]);

  // The open tab is kept in the route, so the menu lights the right row.
  useEffect(() => {
    if (route?.params?.tab !== tab) navigation?.setParams?.({ tab });
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // The desk unlinked this account: collector mode closes, as the portal's menu does.
  useEffect(() => {
    if (status === 'patient') {
      navigation?.getParent?.<DrawerNavigationProp<DrawerParamList>>()?.navigate?.('MainTabs', { screen: 'DashboardTab' });
    }
  }, [status, navigation]);

  // Back from a collector's own screen leaves the app — the patient's pages are not theirs
  // unless they opened the patient menu (the portal sends a collector back to /collector).
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (status !== 'collector' || showPatientMenu) return false;
        BackHandler.exitApp();
        return true;
      });
      return () => subscription?.remove?.();
    }, [status, showPatientMenu]),
  );

  const muted = theme.colors.onSurfaceVariant;
  const [doneInk, doneTint] = theme.dark ? COLLECTOR_DONE.dark : COLLECTOR_DONE.light;
  const [warnInk, warnTint] = theme.dark ? COLLECTOR_WARN.dark : COLLECTOR_WARN.light;
  const data = viewModel?.data ?? null;
  const today = toISODate(new Date());

  const fresh = useMemo(() => newJobs(data), [data]);
  const ahead = useMemo(() => visitsAhead(data, today), [data, today]);
  const waiting = useMemo(() => jobsWaitingForDesk(data), [data]);
  const done = useMemo(() => doneJobs(data, today), [data, today]);
  const handover = useMemo(() => handoverSummary(data), [data]);
  const counts = useMemo(() => dayCounts(data), [data]);
  const todaysVisits = useMemo(
    () => (data?.jobs ?? []).filter(job => ['assigned', 'on_the_way'].includes(job?.status ?? '')),
    [data],
  );

  const openJob = useCallback(
    (job: CollectorJob) => {
      if (job?.orderId) navigation.navigate('CollectorJob', { orderId: job.orderId, job });
    },
    [navigation],
  );

  const claim = useCallback(
    async (job: CollectorJob) => {
      const taken = await actions.claim(job);
      if (taken?.orderId) openJob(taken);
    },
    [actions, openJob],
  );

  const openProfile = useCallback(
    () =>
      navigation
        ?.getParent?.<DrawerNavigationProp<DrawerParamList>>()
        ?.navigate?.('MainTabs', { screen: 'ProfileTab', params: { screen: 'ProfileMain', pop: true } }),
    [navigation],
  );

  const confirmHandover = useCallback(async () => {
    const result = await actions.handover();
    if (result) setConfirmingHandover(false);
  }, [actions]);

  // The mapped name is '' (never null) when the record has none: '?' then, not an empty circle.
  const initials = (me?.name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .map(word => word.charAt(0))
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const zones = me?.zones ? me.zones : t('collector.allZones');

  const sectionTitle = (text: string, count?: number) => (
    <Text style={[styles.sectionTitle, { color: theme.colors.onSurface }]}>
      {text}
      {count !== undefined ? <Text style={[styles.sectionCount, { color: muted }]}>{`  ${count}`}</Text> : null}
    </Text>
  );

  const dutySwitch = (
    <View style={styles.duty}>
      <Text style={[styles.dutyText, { color: me?.onDuty ? doneInk : muted }]}>
        {me?.onDuty ? t('collector.onDuty') : t('collector.offDuty')}
      </Text>
      <Switch
        value={!!me?.onDuty}
        onValueChange={value => {
          actions.setDuty(value);
        }}
        // Any step out (here or on a job screen) holds the switch: one step at a time.
        disabled={actions.isBusy()}
        color={doneInk}
      />
    </View>
  );

  // ── The tabs ──
  const jobsTab = (
    <>
      {fresh.length ? (
        <View style={styles.section}>
          {sectionTitle(t('collector.newJobs'), fresh.length)}
          {fresh.map(job => (
            <NewJobCard
              key={`new-${job?.orderId}`}
              job={job}
              months={months}
              distance={distanceText(here, job)}
              busy={actions.isBusy(undefined, job?.orderId)}
              disabled={actions.isBusy()}
              onAccept={actions.accept}
              onReject={actions.reject}
            />
          ))}
        </View>
      ) : null}

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          {sectionTitle(t('collector.toVisit'), ahead.length)}
          <Pressable onPress={viewModel.refresh} hitSlop={8} accessibilityRole="button" style={styles.checked}>
            {viewModel?.isRefreshing ? (
              <ActivityIndicator size={12} color={theme.colors.primary} />
            ) : (
              <Icon name="refresh" size={14} color={theme.colors.primary} />
            )}
            <Text style={[styles.checkedText, { color: theme.colors.primary }]}>
              {viewModel?.readAt
                ? t('collector.checkedAt', { time: formatRecordTime(new Date(viewModel.readAt).toISOString()) })
                : t('collector.refresh')}
            </Text>
          </Pressable>
        </View>
        {ahead.length ? (
          ahead.map((row, index) => (
            <View key={`ahead-${row?.job?.orderId}`} style={styles.rowGap}>
              {index === 0 ||
              ahead[index - 1]?.group !== row?.group ||
              ((row?.group === 'later' || row?.group === 'missed') && ahead[index - 1]?.job?.visitDate !== row?.job?.visitDate) ? (
                <Text style={[styles.groupLabel, { color: row?.group === 'missed' ? warnInk : muted }]}>
                  {row?.group === 'later' || row?.group === 'missed'
                    ? `${t(GROUP_KEY[row.group])}${row?.job?.visitDate ? ` · ${formatLongDate(row.job.visitDate, months)}` : ''}`
                    : t(GROUP_KEY[row?.group ?? 'noDate'])}
                </Text>
              ) : null}
              <CollectorJobRow job={row.job} months={months} missed={row?.group === 'missed'} onOpen={openJob} />
            </View>
          ))
        ) : !fresh.length ? (
          <View style={[styles.empty, { backgroundColor: theme.colors.surface }]}>
            <View style={[styles.emptyIcon, { backgroundColor: doneTint }]}>
              <Icon name="check" size={20} color={doneInk} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.emptyTitle, { color: theme.colors.onSurface }]}>{t('collector.nothingToVisit')}</Text>
              <Text style={[styles.emptyHint, { color: muted }]}>
                {me?.onDuty ? t('collector.jobsAppear') : t('collector.turnOnDuty')}
              </Text>
            </View>
          </View>
        ) : null}
      </View>

      {waiting.length ? (
        <View style={styles.section}>
          {sectionTitle(t('collector.waitingDesk'), waiting.length)}
          {waiting.map(job => (
            <CollectorJobRow key={`wait-${job?.orderId}`} job={job} months={months} onOpen={openJob} />
          ))}
        </View>
      ) : null}

      {(data?.open?.length ?? 0) > 0 ? (
        <View style={styles.section}>
          {sectionTitle(t('collector.openJobs'), data?.open?.length ?? 0)}
          <Text style={[styles.hint, { color: muted }]}>{t('collector.openHint')}</Text>
          {(data?.open ?? []).map(job => (
            <OpenJobCard
              key={`open-${job?.orderId}`}
              job={job}
              months={months}
              distance={distanceText(here, job)}
              busy={actions.isBusy('claim', job?.orderId)}
              disabled={actions.isBusy()}
              onClaim={claim}
            />
          ))}
        </View>
      ) : null}

      {done.today.length ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            {sectionTitle(t('collector.collectedToday'), done.today.length)}
            {handover.orders > 0 ? (
              <Pressable onPress={() => setTab('handover')} hitSlop={8} accessibilityRole="button">
                <Text style={[styles.checkedText, { color: theme.colors.primary }]}>
                  {t('collector.toHandOverCount', { count: handover.orders })}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {done.today.map(job => (
            <CollectorJobRow key={`today-${job?.orderId}`} job={job} months={months} done onOpen={openJob} />
          ))}
        </View>
      ) : null}

      {done.earlier.length ? (
        <View style={styles.section}>
          {sectionTitle(t('collector.previousJobs'), done.earlier.length)}
          {(showAllEarlier ? done.earlier : done.earlier.slice(0, EARLIER_SHOWN)).map(job => (
            <CollectorJobRow key={`earlier-${job?.orderId}`} job={job} months={months} done onOpen={openJob} />
          ))}
          {!showAllEarlier && done.earlier.length > EARLIER_SHOWN ? (
            <CustomButton mode="text" onPress={() => setShowAllEarlier(true)}>
              {t('collector.showMore', { count: done.earlier.length })}
            </CustomButton>
          ) : null}
        </View>
      ) : null}
    </>
  );

  const pinnedVisits = todaysVisits.filter(
    job => job?.lat !== null && job?.lat !== undefined && job?.lng !== null && job?.lng !== undefined,
  );
  const pinned = pinnedVisits.length;
  const routePoints: LiveMapPoint[] = [
    ...pinnedVisits.map(job => ({
      id: job?.orderId,
      lat: job?.lat ?? 0,
      lng: job?.lng ?? 0,
      label: [job?.patientName || job?.orderCode, slotText(job?.slot)].filter(Boolean).join(' · '),
      tone: 'brand' as const,
    })),
    ...(here ? [{ lat: here.lat, lng: here.lng, label: t('map.you'), tone: 'emerald' as const }] : []),
  ];
  const routeTab = (
    <View style={styles.section}>
      <LiveMap points={routePoints} showRecenter={routePoints.length > 0} height={360} />
      {sectionTitle(t('collector.todaysRoute'), todaysVisits.length)}
      {todaysVisits.length && pinned < todaysVisits.length ? (
        <Text style={[styles.hint, { color: muted }]}>
          {pinned ? t('collector.someUnpinned', { count: todaysVisits.length - pinned }) : t('collector.noPins')}
        </Text>
      ) : null}
      {todaysVisits.length ? (
        todaysVisits.map(job => (
          <Pressable
            key={`route-${job?.orderId}`}
            onPress={() => openJob(job)}
            accessibilityRole="button"
            style={[styles.routeRow, { backgroundColor: theme.colors.surface }]}
          >
            <Icon
              name="map-marker"
              size={22}
              color={job?.lat !== null && job?.lng !== null ? theme.colors.primary : theme.colors.outline}
            />
            <View style={styles.flex}>
              <Text numberOfLines={1} style={[styles.routeName, { color: theme.colors.onSurface }]}>
                {job?.patientName || '—'}
              </Text>
              <Text numberOfLines={2} style={[styles.hint, { color: muted }]}>
                {[slotText(job?.slot), [job?.address, job?.landmark].filter(Boolean).join(', '), distanceText(here, job)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            {/* The round button of the jobs list: a full-size one cut the address off. */}
            {directionsUrl(job, here) ? (
              <Pressable
                onPress={() => openLink(directionsUrl(job, here))}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('collector.navigate')}
                style={[styles.iconButton, { backgroundColor: theme.colors.primaryContainer }]}
              >
                <Icon name="navigation-variant-outline" size={18} color={theme.colors.primary} />
              </Pressable>
            ) : null}
          </Pressable>
        ))
      ) : (
        <Text style={[styles.hint, { color: muted }]}>{t('collector.noVisitsToday')}</Text>
      )}
    </View>
  );

  const oldest = handover.oldestMinutes;
  const handoverTab = (
    <>
      <View style={styles.section}>
        {sectionTitle(t('collector.samplesToHandOver'))}
        <Text style={[styles.hint, { color: muted }]}>
          {t('collector.tubesAndOrders', {
            tubes: t('collector.tubeCount', { count: handover.tubes }),
            orders: t('collector.orderCount', { count: handover.orders }),
          })}
        </Text>
        {oldest !== null ? (
          <View style={[styles.notice, { backgroundColor: oldest > HANDOVER_LIMIT_MIN ? theme.colors.errorContainer : warnTint }]}>
            <Icon
              name="timer-sand"
              size={16}
              color={oldest > HANDOVER_LIMIT_MIN ? theme.colors.onErrorContainer : warnInk}
            />
            <Text
              style={[styles.noticeText, { color: oldest > HANDOVER_LIMIT_MIN ? theme.colors.onErrorContainer : warnInk }]}
            >
              {t('collector.oldestSample', {
                ago: oldest < 60 ? t('collector.minutes', { count: oldest }) : t('collector.hoursMinutes', { h: Math.floor(oldest / 60), m: oldest % 60 }),
              })}
            </Text>
          </View>
        ) : null}
        {(data?.toHandOver ?? []).length ? (
          (data?.toHandOver ?? []).map(job => (
            <Pressable
              key={`ho-${job?.orderId}`}
              onPress={() => openJob(job)}
              accessibilityRole="button"
              style={[styles.routeRow, { backgroundColor: theme.colors.surface }]}
            >
              <Icon name="test-tube" size={20} color={theme.colors.primary} />
              <View style={styles.flex}>
                <Text style={[styles.routeName, { color: theme.colors.onSurface }]}>
                  {[shortCode(job), job?.patientName].filter(Boolean).join(' · ')}
                </Text>
                <Text style={[styles.hint, { color: muted }]}>
                  {[t('collector.tubeCount', { count: Math.max(1, job?.tubes?.length ?? 0) }), formatRecordTime(job?.collectedAt)]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </Pressable>
          ))
        ) : (
          <Text style={[styles.hint, { color: muted }]}>{t('collector.nothingToHandOver')}</Text>
        )}
      </View>

      <View style={[styles.cashCard, { backgroundColor: theme.colors.surface }]}>
        <Text style={[styles.hint, { color: muted }]}>{t('collector.cashInHand')}</Text>
        <Text style={[styles.cashAmount, { color: handover.cash > 0 ? warnInk : theme.colors.onSurface }]}>
          {formatTaka(handover.cash)}
        </Text>
        <Text style={[styles.hint, { color: muted }]}>
          {[
            t('collector.paidCashToday', { count: counts.paidCash }),
            t('collector.paidNoCash', { count: counts.paidNoCash }),
            t('collector.handedOverToday', { count: counts.handedOver }),
          ].join(' · ')}
        </Text>
        <View style={styles.stats}>
          {[
            { key: 'visits', label: t('collector.visitsToday'), value: counts.visits },
            { key: 'collected', label: t('collector.collected'), value: counts.collected },
            { key: 'left', label: t('collector.left'), value: counts.left },
          ].map(stat => (
            <View key={stat.key} style={[styles.stat, { borderColor: theme.colors.outlineVariant }]}>
              <Text style={[styles.statValue, { color: theme.colors.onSurface }]}>{stat.value}</Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={[styles.statLabel, { color: muted }]}
              >
                {stat.label}
              </Text>
            </View>
          ))}
        </View>
        <Text style={[styles.hint, { color: muted }]}>{t('collector.handoverHint')}</Text>
        {handover.orders > 0 ? (
          <CustomButton
            icon="hand-coin-outline"
            onPress={() => setConfirmingHandover(true)}
            disabled={actions.isBusy()}
            style={styles.handoverButton}
          >
            {t('collector.handOverButton', {
              tubes: t('collector.tubeCount', { count: handover.tubes }),
              cash: formatTaka(handover.cash),
            })}
          </CustomButton>
        ) : null}
      </View>

      <CustomDialog
        visible={confirmingHandover}
        title={t('collector.handoverTitle')}
        icon="hand-coin-outline"
        message={`${t('collector.handoverConfirm')}\n\n${t('collector.handoverTable', {
          orders: handover.orders,
          tubes: handover.tubes,
          cash: formatTaka(handover.cash),
        })}\n\n${t('collector.handoverDeposit')}`}
        confirmText={t('collector.handoverOk')}
        cancelText={t('common.cancel')}
        loading={actions.isBusy('handover')}
        onConfirm={confirmHandover}
        onDismiss={() => {
          if (!actions.isBusy('handover')) setConfirmingHandover(false);
        }}
      />
    </>
  );

  const meTab = (
    <View style={[styles.cashCard, { backgroundColor: theme.colors.surface }]}>
      <Text style={[styles.routeName, { color: theme.colors.onSurface }]}>{me?.name || '—'}</Text>
      <Text style={[styles.hint, { color: muted }]}>{`${t('collector.phlebotomist')} · ${zones}`}</Text>
      {dutySwitch}
      <Text style={[styles.hint, { color: muted }]}>{t('collector.dutyFootnote')}</Text>
      <CustomButton mode="outlined" icon="account-circle-outline" onPress={openProfile} style={styles.handoverButton}>
        {t('drawer.profile')}
      </CustomButton>
    </View>
  );

  const stats = [
    { key: 'assigned', label: t('collector.assigned'), value: String(data?.jobs?.length ?? 0), tab: 'jobs' as CollectorTab, icon: 'format-list-checks' },
    { key: 'collected', label: t('collector.collected'), value: String(done.today.length), tab: 'handover' as CollectorTab, icon: 'check-circle-outline' },
    { key: 'cash', label: t('collector.cashInHand'), value: formatTaka(data?.cashInHand ?? 0), tab: 'handover' as CollectorTab, icon: 'cash' },
  ];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ScreenHeader title={t('collector.title')} subtitle={t('collector.subtitle')} leading="menu" />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={!!viewModel?.isRefreshing}
            onRefresh={viewModel.refresh}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
      >
        {/* ── Who and the day in numbers ── */}
        <View style={[styles.hero, { backgroundColor: theme.colors.surface }]}>
          <View style={styles.heroTop}>
            <View style={[styles.avatar, { backgroundColor: theme.colors.primary }]}>
              <Text style={[styles.avatarText, { color: theme.colors.onPrimary }]}>{initials}</Text>
            </View>
            <View style={styles.flex}>
              <Text numberOfLines={1} style={[styles.name, { color: theme.colors.onSurface }]}>
                {me?.name || '—'}
              </Text>
              <Text numberOfLines={1} style={[styles.hint, { color: muted }]}>
                {`${t('collector.phlebotomist')} · ${zones}`}
              </Text>
            </View>
          </View>
          {dutySwitch}
          <View style={styles.stats}>
            {stats.map(stat => (
              <Pressable
                key={stat.key}
                onPress={() => setTab(stat.tab)}
                accessibilityRole="button"
                style={[styles.stat, { borderColor: theme.colors.outlineVariant }]}
              >
                <Icon name={stat.icon} size={16} color={theme.colors.primary} />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.statValue, { color: stat.key === 'cash' && (data?.cashInHand ?? 0) > 0 ? warnInk : theme.colors.onSurface }]}
                >
                  {stat.value}
                </Text>
                {/* "Cash in hand" shrinks a little to fit a narrow phone, not cut short. */}
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={[styles.statLabel, { color: muted }]}
                >
                  {stat.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* ── The tabs, as the app's page tabs: the open one filled with the brand colour ── */}
        <View
          style={[styles.tabs, { backgroundColor: theme.colors.surface, borderColor: theme.colors.outlineVariant }]}
        >
          {TABS.map(item => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setTab(item.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.tab, active && { backgroundColor: theme.colors.primary }]}
              >
                <Icon name={item.icon} size={16} color={active ? theme.colors.onPrimary : muted} />
                <Text numberOfLines={1} style={[styles.tabText, { color: active ? theme.colors.onPrimary : muted }]}>
                  {t(item.labelKey)}
                </Text>
                {item.key === 'handover' && handover.orders > 0 ? (
                  <View style={[styles.tabBadge, { backgroundColor: warnInk }]}>
                    <Text style={[styles.tabBadgeText, { color: theme.colors.surface }]}>{handover.orders}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {viewModel?.isLoading && !data ? (
          <RecordState loading />
        ) : viewModel?.error !== null && !data ? (
          <RecordState
            isError
            title={viewModel?.error || t('collector.loadFailed')}
            actionLabel={t('common.retry')}
            onAction={viewModel.retry}
          />
        ) : tab === 'jobs' ? (
          jobsTab
        ) : tab === 'route' ? (
          routeTab
        ) : tab === 'handover' ? (
          handoverTab
        ) : (
          meTab
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

/** The lift of the app's cards (the record screens' DetailCard). */
const cardShadow: ViewStyle = {
  elevation: 1,
  shadowColor: '#0B1030',
  shadowOpacity: 0.06,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 4,
    gap: 14,
  },
  hero: {
    borderRadius: 18,
    padding: 14,
    gap: 10,
    ...cardShadow,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
  },
  name: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
  },
  duty: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  dutyText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  stats: {
    flexDirection: 'row',
    gap: 8,
  },
  stat: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  statValue: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
  },
  statLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
  },
  tabs: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 10,
    paddingVertical: 8,
    gap: 2,
  },
  tabText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11.5,
  },
  tabBadge: {
    position: 'absolute',
    top: 3,
    right: 8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  tabBadgeText: {
    fontFamily: fontFamilies.bold,
    fontSize: 10,
  },
  section: {
    gap: 8,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
  sectionCount: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
  },
  checked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  checkedText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12.5,
  },
  rowGap: {
    gap: 6,
  },
  groupLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12.5,
    marginTop: 2,
  },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    padding: 14,
    ...cardShadow,
  },
  emptyIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  emptyHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    marginTop: 1,
  },
  hint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    padding: 12,
    ...cardShadow,
  },
  /** The 38 dp round button of the jobs list's rows. */
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeName: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  noticeText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
  },
  cashCard: {
    borderRadius: 16,
    padding: 14,
    gap: 6,
    ...cardShadow,
  },
  cashAmount: {
    fontFamily: fontFamilies.bold,
    fontSize: 24,
  },
  handoverButton: {
    borderRadius: 12,
    marginTop: 6,
  },
});

export default CollectorHomeScreen;
