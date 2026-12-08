import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { ActivityIndicator, Text } from 'react-native-paper';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { DrawerActions, useFocusEffect, useNavigation } from '@react-navigation/native';
import { DrawerNavigationProp } from '@react-navigation/drawer';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {
  AppointmentSummary,
  TrackerPerson,
  dayPeriod,
  formatTaka,
  getFileUrl,
  greetingName,
  toISODate,
  useStores,
} from '@app/core';
import { CustomAvatar, CustomButton, fontFamilies, useAppTheme } from '@app/ui';
import { aiPalette, withAlpha } from '../../../components/ai/aiPalette';
import NotificationBell from '../../../components/NotificationBell';
import { useFocusedStatusBar } from '../../../hooks/useFocusedStatusBar';
import { useSignOut } from '../../../hooks/useSignOut';
import { useRefreshUnreadNotifications } from '../../../hooks/useUnreadNotifications';
import { DrawerParamList } from '../../../navigation/DrawerNavigator';
import { TAB_BAR_CLEARANCE } from '../../../navigation/tabBarLayout';
import TodayMedicinesPanel, { TodayMedicinesSummary } from '../myPrescriptions/TodayMedicinesPanel';
import TodayQueueCard from '../appointments/TodayQueueCard';
import { useTodayQueue } from '../appointments/useTodayQueue';
import { trackerCardOf } from '../tracker/trackerUi';
import { useTrackerPeople } from '../tracker/useTrackerPeople';
import {
  AllClearRow,
  AttentionItem,
  AttentionRows,
  MedicinesSummaryCard,
  PromoItem,
  QuickActionItem,
  QuickActions,
} from './DashboardTiles';
import NextAppointmentCard from './NextAppointmentCard';
import { useDashboard } from './useDashboard';
import VisitTrackerCard from './VisitTrackerCard';

/** How far the next-appointment card reaches up over the header. */
const OVERLAP = 56;

/** Scrolled this far, the greeting is gone from under the status bar. */
const BAR_AFTER = 120;

/** A heading over one part of the page, with an optional link at its end. */
const SectionTitle = ({ children, action, onAction }: { children: string; action?: string; onAction?: () => void }) => {
  const theme = useAppTheme();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.sectionTitle, { color: theme.colors.onSurface }]}>{children}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
          <Text style={[styles.sectionAction, { color: theme.colors.primary }]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

/**
 * Home — the portal's patient dashboard, laid out for a phone: a greeting and
 * the way to a doctor on the brand wash, the next visit floating over it,
 * today's queue, the Visit Tracker with today's medicines in a line, what
 * waits on the patient (reports, money owed, messages — only what is not
 * nought), the quick ways in, and today's medicines in short. Every figure is
 * the one the portal works out, from the same lists.
 */
export const PatientDashboard = observer(() => {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const { authStore, profileStore } = useStores();
  const viewModel = useDashboard();
  // Only the session-ended banner below signs out here — ended elsewhere, not by
  // this patient's Logout, so their follow-up reminders stay.
  const signOut = useSignOut({ keepReminders: true });

  /**
   * When every read failed, the banner says why and what helps: an ended
   * session (a bare 403 — this app, like the portal, does not sign out on it)
   * needs a log out and a fresh sign-in; no connection or any other failure, a retry.
   */
  const failureKind = viewModel?.failure ?? 'other';
  const failureView =
    failureKind === 'session'
      ? {
          icon: 'account-lock-outline',
          text: t('common.sessionEndedRelogin'),
          action: t('profile.logoutButton'),
          onAction: signOut,
        }
      : failureKind === 'offline'
        ? { icon: 'wifi-off', text: t('dashboard.loadFailed'), action: t('common.retry'), onAction: viewModel?.retry }
        : {
            icon: 'alert-circle-outline',
            text: t('dashboard.loadFailedRetry'),
            action: t('common.retry'),
            onAction: viewModel?.retry,
          };
  const queue = useTodayQueue();
  const tracker = useTrackerPeople();
  const palette = aiPalette(theme);
  const ink = palette.onGradient;
  // Light text over the wash, in light and dark alike.
  useFocusedStatusBar('light-content');

  /** Everything this page opens lives on the drawer, the tabs among it. */
  const drawer = useCallback(
    () => navigation.getParent<DrawerNavigationProp<DrawerParamList>>(),
    [navigation],
  );

  // The bell lives on this screen too: its count is read again each time it comes into view.
  const refreshUnread = useRefreshUnreadNotifications();
  useFocusEffect(
    useCallback(() => {
      refreshUnread();
    }, [refreshUnread]),
  );

  // "Good afternoon," then the first name — the header's greeting, as on Find Doctors.
  const userName =
    profileStore?.patientProfileData?.fullName?.trim() || authStore?.user?.fullName?.trim() || t('common.na');
  const photoUrl = getFileUrl(profileStore?.patientProfileData?.photoUrl ?? '');
  const greeting = t(`findDoctors.greeting.${dayPeriod()}`);
  const firstName = greetingName(profileStore?.patientProfileData?.fullName || authStore?.user?.fullName);

  const openMenu = useCallback(() => navigation.dispatch(DrawerActions.openDrawer()), [navigation]);
  // Every shortcut names its section's list, as the portal's links open the
  // page itself: a section left on an inner screen (a doctor, a thread, a
  // file) is taken back to its list instead of reopening that screen. `pop`
  // goes back to that list; without it React Navigation 7 stacks a second list
  // over the inner screen, and Back from it reopens the old screen.
  const openFindDoctors = useCallback(
    () =>
      drawer()?.navigate?.('MainTabs', {
        screen: 'HomeTab',
        params: { screen: 'PatientFindDoctorIndex', pop: true },
      }),
    [drawer],
  );
  // The header's search is not a field: it opens Find Doctors with its search
  // field focused, so the keyboard comes up as the patient expects.
  const openDoctorSearch = useCallback(
    () =>
      drawer()?.navigate?.('MainTabs', {
        screen: 'HomeTab',
        params: { screen: 'PatientFindDoctorIndex', params: { focusSearch: Date.now() }, pop: true },
      }),
    [drawer],
  );
  const openAppointments = useCallback(
    () =>
      drawer()?.navigate?.('MainTabs', {
        screen: 'ActivityTab',
        params: { screen: 'AppointmentsList', pop: true },
      }),
    [drawer],
  );
  const openAppointment = useCallback(
    (appointment: AppointmentSummary) => {
      if (!appointment?.id) return;
      drawer()?.navigate?.('MainTabs', {
        screen: 'ActivityTab',
        params: { screen: 'AppointmentDetails', params: { appointmentId: appointment.id }, initial: false },
      });
    },
    [drawer],
  );
  const openReports = useCallback(
    () =>
      drawer()?.navigate?.('MainTabs', {
        screen: 'ReportsTab',
        params: { screen: 'ReportsHome', pop: true },
      }),
    [drawer],
  );
  const openBills = useCallback(
    () => drawer()?.navigate?.('Bills', { screen: 'BillsList', pop: true }),
    [drawer],
  );
  const openMessages = useCallback(
    () => drawer()?.navigate?.('Messages', { screen: 'MessagesList', pop: true }),
    [drawer],
  );
  const openPrescriptions = useCallback(
    () => drawer()?.navigate?.('Prescriptions', { screen: 'MyPrescriptionsList', pop: true }),
    [drawer],
  );
  const openVitals = useCallback(() => drawer()?.navigate?.('Vitals'), [drawer]);
  // Home is the only way into the Visit Tracker. A visit going on opens on its
  // person; with one person on the account the tracker opens on them anyway.
  const openTracker = useCallback(
    () => drawer()?.navigate?.('Tracker', { screen: 'TrackerHome', pop: true }),
    [drawer],
  );
  const trackerPeople = tracker.people;
  const openTrackerFor = useCallback(
    (person: TrackerPerson | null) => {
      if (!person?.patientId || (trackerPeople?.length ?? 0) <= 1) {
        openTracker();
        return;
      }
      drawer()?.navigate?.('Tracker', {
        screen: 'TrackerVisit',
        params: { patientId: person.patientId, name: person?.patientName ?? '' },
        initial: false,
      });
    },
    [drawer, openTracker, trackerPeople],
  );
  // HOME-COLLECTION-OFF (2026-12-08): the "Order lab test" card below is off.
  // const openHomeCollection = useCallback(
  //   () => drawer()?.navigate?.('HomeCollection', { screen: 'HomeCollectionList', pop: true }),
  //   [drawer],
  // );
  const openProfile = useCallback(
    () =>
      drawer()?.navigate?.('MainTabs', {
        screen: 'ProfileTab',
        params: { screen: 'ProfileMain', pop: true },
      }),
    [drawer],
  );
  const openNotifications = useCallback(() => drawer()?.navigate?.('Notifications'), [drawer]);

  const { pendingReports, readyReports, dueTotal, unreadMessages } = viewModel;
  // Every figure read and every one nought: one line in place of four zeros.
  const allClear =
    !viewModel?.isLoading &&
    !viewModel?.allFailed &&
    Boolean(viewModel?.figuresRead) &&
    (pendingReports ?? 0) === 0 &&
    (readyReports ?? 0) === 0 &&
    (dueTotal ?? 0) <= 0 &&
    (unreadMessages ?? 0) === 0;

  // Today's medicines, told by the panel further down, for the line up top.
  const [medsSummary, setMedsSummary] = useState<TodayMedicinesSummary | null>(null);
  const onMedsSummary = useCallback((summary: TodayMedicinesSummary | null) => {
    setMedsSummary(current =>
      current?.total === summary?.total &&
      current?.taken === summary?.taken &&
      current?.next?.slot === summary?.next?.slot &&
      current?.next?.time === summary?.next?.time
        ? current
        : summary,
    );
  }, []);

  // The line up top scrolls down to the panel itself.
  const scrollRef = useRef<ScrollView>(null);
  const bodyY = useRef(0);
  const medsY = useRef(0);
  const goToMedicines = useCallback(() => {
    scrollRef.current?.scrollTo?.({ y: Math.max(0, bodyY.current + medsY.current - insets.top - 8), animated: true });
  }, [insets.top]);

  const attention: AttentionItem[] = useMemo(() => {
    const items: (AttentionItem & { count: number })[] = [
      {
        key: 'pending',
        label: t('dashboard.reportsPending'),
        count: pendingReports ?? 0,
        value: String(pendingReports ?? 0),
        icon: 'file-clock-outline',
        tone: 'amber',
        // Where each waiting report is now and when it will be ready.
        onPress: openTracker,
      },
      {
        key: 'ready',
        label: t('dashboard.reportsReady'),
        count: readyReports ?? 0,
        value: String(readyReports ?? 0),
        icon: 'flask-outline',
        tone: 'green',
        onPress: openReports,
      },
      {
        key: 'bills',
        label: t('dashboard.billsDue'),
        count: dueTotal ?? 0,
        value: formatTaka(dueTotal),
        icon: 'receipt',
        tone: 'rose',
        toned: true,
        onPress: openBills,
      },
      {
        key: 'messages',
        label: t('dashboard.unreadMessages'),
        count: unreadMessages ?? 0,
        value: String(unreadMessages ?? 0),
        icon: 'message-text-outline',
        tone: 'brand',
        badge: true,
        onPress: openMessages,
      },
    ];
    return items?.filter?.(item => (Number(item?.count) || 0) > 0) ?? [];
  }, [t, pendingReports, readyReports, dueTotal, unreadMessages, openTracker, openReports, openBills, openMessages]);

  const shortcuts: QuickActionItem[] = useMemo(
    () => [
      { key: 'messages', label: t('dashboard.messageDoctor'), icon: 'message-text-outline', tone: 'brand', onPress: openMessages },
      {
        key: 'prescriptions',
        label: t('dashboard.prescriptions'),
        icon: 'clipboard-text-outline',
        tone: 'violet',
        onPress: openPrescriptions,
      },
      { key: 'vitals', label: t('dashboard.vitals'), icon: 'heart-pulse', tone: 'pink', onPress: openVitals },
      { key: 'reports', label: t('dashboard.reports'), icon: 'file-chart-outline', tone: 'orange', onPress: openReports },
    ],
    [t, openMessages, openPrescriptions, openVitals, openReports],
  );

  // Cards on a wash above the shortcuts: none while Home Collection is off.
  // Booking is not one of them: the next-appointment card, the header's
  // search and the Find Doctors tab already lead there.
  const primaries: PromoItem[] = useMemo(
    () => [
      // HOME-COLLECTION-OFF (2026-12-08): not offered until Home Collection goes to the client.
      // {
      //   key: 'labTest',
      //   label: t('dashboard.orderLabTest'),
      //   hint: t('dashboard.orderLabTestHint'),
      //   icon: 'home-plus-outline',
      //   wash: 'teal',
      //   onPress: openHomeCollection,
      // },
    ],
    [],
  );

  // A visit going on gets the tracker's own coloured card; at rest the tracker
  // and today's medicines share one card, a line each.
  const trackerLive = Boolean(trackerCardOf(tracker?.people ?? [], toISODate(new Date()))?.person);
  const hasMedsLine = (Number(medsSummary?.total) || 0) > 0;

  const refresh = useCallback(() => {
    viewModel.refresh();
    queue.refresh();
    tracker.reload();
  }, [viewModel, queue, tracker]);

  // Once the wash has scrolled away, the light status bar would sit on the page:
  // a strip of the brand colour takes its place behind it.
  const [showBar, setShowBar] = useState(false);
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const past = (event?.nativeEvent?.contentOffset?.y ?? 0) > BAR_AFTER;
    setShowBar(current => (current === past ? current : past));
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CLEARANCE }}
        refreshControl={
          <RefreshControl
            refreshing={viewModel.isRefreshing}
            onRefresh={refresh}
            colors={[theme.colors.primary]}
            tintColor={ink}
            progressViewOffset={insets.top}
          />
        }
      >
        {/* ── The greeting and the way to a doctor, on the brand wash up to the top edge ── */}
        <View
          style={[
            styles.hero,
            {
              paddingTop: insets.top + 8,
              paddingBottom: OVERLAP + 20,
              backgroundColor: palette.base,
              experimental_backgroundImage: palette.gradient,
            },
          ]}
        >
          <View style={styles.heroBar}>
            <Pressable
              onPress={openMenu}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('common.menu')}
              style={[styles.glassButton, { backgroundColor: withAlpha(ink, 0.16) }]}
            >
              <Icon name="menu" size={22} color={ink} />
            </Pressable>
            <View style={styles.flex}>
              <Text numberOfLines={1} style={[styles.greeting, { color: withAlpha(ink, 0.85) }]}>
                {firstName ? `${greeting},` : greeting}
              </Text>
              {firstName ? (
                <Text numberOfLines={1} style={[styles.name, { color: ink }]}>
                  {firstName}
                </Text>
              ) : null}
            </View>
            <NotificationBell onPress={openNotifications} />
            <Pressable onPress={openProfile} accessibilityRole="button" accessibilityLabel={t('profile.title')}>
              <View style={[styles.avatarRing, { borderColor: withAlpha(ink, 0.6) }]}>
                <CustomAvatar type="image" value={photoUrl} fallback={userName} size={36} />
              </View>
            </Pressable>
          </View>

          {/* Looks like a search, and is one: Find Doctors opens with its field ready to type in. */}
          <Pressable
            onPress={openDoctorSearch}
            accessibilityRole="button"
            accessibilityLabel={t('findDoctors.searchPlaceholder')}
            style={({ pressed }) => [
              styles.search,
              { backgroundColor: theme.colors.surface, opacity: pressed ? 0.9 : 1 },
            ]}
          >
            <Icon name="magnify" size={21} color={theme.colors.primary} />
            <Text numberOfLines={1} style={[styles.searchText, { color: theme.colors.onSurfaceVariant }]}>
              {t('findDoctors.searchPlaceholder')}
            </Text>
          </Pressable>
        </View>

        <View
          style={[styles.body, { marginTop: -OVERLAP }]}
          onLayout={event => {
            bodyY.current = event?.nativeEvent?.layout?.y ?? 0;
          }}
        >
          <NextAppointmentCard
            next={viewModel.next}
            isLoading={viewModel.isLoading}
            onOpen={openAppointment}
            onSeeAll={openAppointments}
            onBook={openFindDoctors}
          />

          {viewModel?.allFailed && !viewModel?.isLoading ? (
            <View style={[styles.failed, { backgroundColor: theme.colors.errorContainer }]}>
              <Icon name={failureView.icon} size={18} color={theme.colors.error} />
              <Text style={[styles.failedText, { color: theme.colors.onErrorContainer }]}>
                {failureView.text}
              </Text>
              <CustomButton mode="text" onPress={() => failureView.onAction?.()}>
                {failureView.action}
              </CustomButton>
            </View>
          ) : null}

          {/* Today's tokens, when there is a visit today — as the portal puts them up top. */}
          <TodayQueueCard entries={queue.entries} />

          {trackerLive ? (
            <>
              <VisitTrackerCard people={tracker?.people ?? []} onOpen={openTrackerFor} />
              <MedicinesSummaryCard summary={medsSummary} onPress={goToMedicines} />
            </>
          ) : (
            <View style={[styles.pair, { backgroundColor: theme.colors.surface }]}>
              <VisitTrackerCard people={tracker?.people ?? []} onOpen={openTrackerFor} embedded />
              {hasMedsLine ? (
                <>
                  <View style={[styles.pairLine, { backgroundColor: theme.colors.outlineVariant }]} />
                  <MedicinesSummaryCard summary={medsSummary} onPress={goToMedicines} embedded />
                </>
              ) : null}
            </View>
          )}

          {/* Only what is not nought; one line when nothing is; nothing said before the lists are read. */}
          {attention?.length || allClear || viewModel?.isLoading ? (
            <SectionTitle>{t('dashboard.needsAttention')}</SectionTitle>
          ) : null}
          {attention?.length ? (
            <AttentionRows items={attention} />
          ) : allClear ? (
            <AllClearRow />
          ) : viewModel?.isLoading ? (
            <View style={[styles.attentionLoading, { backgroundColor: theme.colors.surface }]}>
              <ActivityIndicator color={theme.colors.primary} />
            </View>
          ) : null}

          <SectionTitle>{t('dashboard.quickActions')}</SectionTitle>
          <QuickActions primaries={primaries} items={shortcuts} />

          <View
            style={styles.medsSection}
            onLayout={event => {
              medsY.current = event?.nativeEvent?.layout?.y ?? 0;
            }}
          >
            <SectionTitle action={t('dashboard.seeAll')} onAction={openPrescriptions}>
              {t('dashboard.todayMedicines')}
            </SectionTitle>
            <TodayMedicinesPanel patientCode={null} onSummary={onMedsSummary} compact />
          </View>
        </View>
      </ScrollView>
      {showBar ? (
        <View
          pointerEvents="none"
          style={[styles.statusBar, { height: insets.top, backgroundColor: palette.base }]}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  statusBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  flex: {
    flex: 1,
  },
  hero: {
    paddingHorizontal: 20,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
  },
  heroBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  glassButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: {
    borderWidth: 2,
    borderRadius: 22,
    padding: 1,
  },
  greeting: {
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
  },
  name: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    marginTop: 1,
  },
  search: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    paddingHorizontal: 16,
    marginTop: 18,
  },
  searchText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 15,
  },
  body: {
    paddingHorizontal: 16,
    gap: 14,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  sectionTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
  },
  sectionAction: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
  },
  medsSection: {
    gap: 14,
  },
  pair: {
    borderRadius: 22,
    paddingHorizontal: 14,
  },
  pairLine: {
    height: StyleSheet.hairlineWidth,
  },
  attentionLoading: {
    height: 64,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  failed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    paddingLeft: 12,
    paddingVertical: 4,
  },
  failedText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
  },
});

export default PatientDashboard;
