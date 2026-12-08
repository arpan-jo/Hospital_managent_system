import React, { useCallback, useState } from 'react';
import {
  createDrawerNavigator,
  DrawerContentComponentProps,
  DrawerContentScrollView,
} from '@react-navigation/drawer';
import TabNavigator, { TabParamList } from './TabNavigator';
import SettingsScreen from '../screens/common/settings/SettingsScreen';
import PatientFollowUpIndex from '../screens/patient/followUps/PatientFollowUpIndex';
import NotificationsScreen from '../screens/common/notifications/NotificationsScreen';
import { useUnreadNotificationsSync } from '../hooks/useUnreadNotifications';
import { useUnreadMessagesSync } from '../hooks/useUnreadMessages';
import { useMessageHub } from '../hooks/useMessageHub';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { useSignOut } from '../hooks/useSignOut';
import SessionEndedDialog from '../components/SessionEndedDialog';
import MyPrescriptionsStackNavigator, {
  MyPrescriptionsStackParamList,
} from './MyPrescriptionsStackNavigator';
import BillsStackNavigator, { BillsStackParamList } from './BillsStackNavigator';
import TrackerStackNavigator, { TrackerStackParamList } from './TrackerStackNavigator';
import MessagesStackNavigator, { MessagesStackParamList } from './MessagesStackNavigator';
import HomeCollectionStackNavigator, {
  HomeCollectionStackParamList,
} from './HomeCollectionStackNavigator';
import PatientVitalsIndex from '../screens/patient/vitals/PatientVitalsIndex';
import CollectorStackNavigator, { CollectorStackParamList, CollectorTab } from './CollectorStackNavigator';
// HOME-COLLECTION-OFF (2026-12-08): collector mode is off until Home Collection goes to the client. Back on: uncomment.
// import { CollectorProvider, useCollector } from '../screens/collector/CollectorContext';
import { useCollector } from '../screens/collector/CollectorContext';
// import { navigationRef } from './navigationRef';
import { View, StyleSheet, Pressable } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { observer } from 'mobx-react-lite';
import {
  NavigatorScreenParams,
  getFocusedRouteNameFromRoute,
} from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStores, getFileUrl } from '@app/core';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { CustomAvatar, CustomDialog, fontFamilies } from '@app/ui';

export type DrawerParamList = {
  MainTabs: NavigatorScreenParams<TabParamList> | undefined;
  Settings: undefined;
  Notifications: undefined;
  /** `openedAt` — opened from the menu or a notification: it starts on Upcoming, as the portal's page does. */
  FollowUps: { openedAt?: number } | undefined;
  Messages: NavigatorScreenParams<MessagesStackParamList> | undefined;
  Prescriptions:
    | NavigatorScreenParams<MyPrescriptionsStackParamList>
    | undefined;
  Vitals: undefined;
  /** Visit Tracker — where the patient is in the hospital now and when reports will be ready. */
  Tracker: NavigatorScreenParams<TrackerStackParamList> | undefined;
  HomeCollection: NavigatorScreenParams<HomeCollectionStackParamList> | undefined;
  Bills: NavigatorScreenParams<BillsStackParamList> | undefined;
  /** Collector mode — only for an account the hospital linked to a collector. */
  Collector: NavigatorScreenParams<CollectorStackParamList> | undefined;
};

type MenuItem = {
  name: keyof DrawerParamList;
  labelKey: string;
  icon: string;
  tab?: keyof TabParamList;
  /**
   * The section's list, for a section that is a stack: the row always opens it,
   * as the portal's sidebar opens the page itself — a doctor, a thread or a
   * file left open there is not reopened.
   */
  screen?: string;
  /** A one-screen section that starts afresh each time the row opens it (Follow-ups on Upcoming). */
  fresh?: boolean;
  /** Starts a new group under this heading — sets the app's own entries apart from the portal's menu. */
  sectionKey?: string;
  /** A count beside the label — unread messages, as on the portal's menu, or unread notifications. */
  badge?: 'messages' | 'notifications';
  /** A collector's section, opened on its tab. */
  collectorTab?: CollectorTab;
};

/** The collector's menu, as the portal shows it to an account linked to a collector. */
const COLLECTOR_MENU: MenuItem[] = [
  { name: 'Collector', labelKey: 'collector.menu.jobs', icon: 'format-list-checks', screen: 'CollectorHome', collectorTab: 'jobs', sectionKey: 'collector.menu.section' },
  { name: 'Collector', labelKey: 'collector.menu.route', icon: 'map-marker-path', screen: 'CollectorHome', collectorTab: 'route' },
  { name: 'Collector', labelKey: 'collector.menu.handover', icon: 'cash-fast', screen: 'CollectorHome', collectorTab: 'handover' },
  { name: 'Collector', labelKey: 'collector.menu.duty', icon: 'shield-check-outline', screen: 'CollectorHome', collectorTab: 'me' },
];

/** What a collector keeps from the patient's menu while it is folded away: their account. */
const COLLECTOR_ACCOUNT_KEYS = ['drawer.profile', 'drawer.notifications', 'settings.title'];

/**
 * The one-time landing on the collector's screen — only from where sign-in puts everyone (the
 * dashboard). A notification tap that already opened an order or a message is left where it is.
 */
// HOME-COLLECTION-OFF (2026-12-08): no collector landing while collector mode is off.
// const openCollector = () => {
//   const ref = navigationRef as unknown as {
//     isReady?: () => boolean;
//     getCurrentRoute?: () => { name?: string } | undefined;
//     navigate?: (name: string, params?: object) => void;
//   };
//   const go = (tries: number) => {
//     if (ref?.isReady?.()) {
//       const at = ref?.getCurrentRoute?.()?.name;
//       if (!at || at === 'DashboardTab') ref?.navigate?.('Collector', { screen: 'CollectorHome', params: { tab: 'jobs' } });
//     } else if (tries > 0) setTimeout(() => go(tries - 1), 250);
//   };
//   go(20);
// };

/**
 * The patient portal's menu, in the order of the web's sidebar — every entry
 * there is open to the Patient role. Settings is the app's own addition.
 */
const MENU_ITEMS: MenuItem[] = [
  {
    name: 'MainTabs',
    labelKey: 'drawer.dashboard',
    icon: 'view-dashboard-outline',
    tab: 'DashboardTab',
    sectionKey: 'drawer.sectionMenu',
  },
  {
    name: 'MainTabs',
    labelKey: 'drawer.findDoctors',
    icon: 'stethoscope',
    tab: 'HomeTab',
    screen: 'PatientFindDoctorIndex',
  },
  {
    name: 'MainTabs',
    labelKey: 'drawer.appointments',
    icon: 'calendar-month-outline',
    tab: 'ActivityTab',
    screen: 'AppointmentsList',
  },

  {
    name: 'FollowUps',
    labelKey: 'drawer.followUps',
    icon: 'calendar-refresh-outline',
    fresh: true,
  },
  {
    name: 'Messages',
    labelKey: 'drawer.messages',
    icon: 'message-text-outline',
    screen: 'MessagesList',
    badge: 'messages',
  },
  {
    name: 'Prescriptions',
    labelKey: 'drawer.prescriptions',
    icon: 'clipboard-text-outline',
    screen: 'MyPrescriptionsList',
  },

  {
    name: 'MainTabs',
    labelKey: 'drawer.reports',
    icon: 'file-chart-outline',
    tab: 'ReportsTab',
    screen: 'ReportsHome',
  },
  {
    name: 'Tracker',
    labelKey: 'drawer.tracker',
    icon: 'timeline-clock-outline',
    screen: 'TrackerHome',
  },
  {
    name: 'Vitals',
    labelKey: 'drawer.vitals',
    icon: 'heart-pulse',
  },
  // HOME-COLLECTION-OFF (2026-12-08): not in the menu until Home Collection goes to the client.
  // {
  //   name: 'HomeCollection',
  //   labelKey: 'drawer.homeCollection',
  //   icon: 'home-plus-outline',
  //   screen: 'HomeCollectionList',
  // },
  {
    name: 'Bills',
    labelKey: 'drawer.bills',
    icon: 'cash-multiple',
    screen: 'BillsList',
  },
  {
    name: 'MainTabs',
    labelKey: 'drawer.profile',
    icon: 'account-circle-outline',
    tab: 'ProfileTab',
    screen: 'ProfileMain',
  },
  // The portal's bell sits in every page's header; here it is one tap away from any screen.
  {
    name: 'Notifications',
    labelKey: 'drawer.notifications',
    icon: 'bell-outline',
    sectionKey: 'drawer.sectionGeneral',
    badge: 'notifications',
  },
  {
    name: 'Settings',
    labelKey: 'settings.title',
    icon: 'cog-outline',
  },
];

const Drawer = createDrawerNavigator<DrawerParamList>();

/**
 * A see-through tint of the card's ink behind a chip or button on the profile
 * card — from the theme's own colour, so it holds in light and dark alike.
 */
const Glass = ({ color }: { color: string }) => (
  <View
    pointerEvents="none"
    style={[StyleSheet.absoluteFill, styles.glass, { backgroundColor: color }]}
  />
);

/**
 * One menu row: a tinted icon tile and the label. The open screen's row sits on
 * the brand tint with its tile filled.
 */
const MenuRow = ({
  icon,
  label,
  active = false,
  destructive = false,
  badge = 0,
  onPress,
}: {
  icon: string;
  label: string;
  active?: boolean;
  destructive?: boolean;
  /** Shown as a count at the row's end when above 0. */
  badge?: number;
  onPress: () => void;
}) => {
  const theme = useTheme();

  const tile = destructive
    ? theme.colors.errorContainer
    : active
    ? theme.colors.primary
    : theme.colors.surfaceVariant;
  const ink = destructive
    ? theme.colors.error
    : active
    ? theme.colors.onPrimary
    : theme.colors.onSurfaceVariant;
  const labelColor = destructive
    ? theme.colors.error
    : active
    ? theme.colors.onPrimaryContainer
    : theme.colors.onSurface;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.row,
        active
          ? { backgroundColor: theme.colors.primaryContainer }
          : pressed
          ? {
              backgroundColor: destructive
                ? theme.colors.errorContainer
                : theme.colors.surfaceVariant,
            }
          : null,
      ]}
    >
      <View style={[styles.rowIcon, { backgroundColor: tile }]}>
        {/* Filled on the open screen's row, as on the tab bar: every icon in
            the menu has a variant without the `-outline` suffix. */}
        <Icon
          name={active ? icon.replace(/-outline$/, '') : icon}
          color={ink}
          size={19}
        />
      </View>
      <Text
        numberOfLines={1}
        style={[
          styles.rowLabel,
          {
            color: labelColor,
            fontFamily:
              active || destructive ? fontFamilies.semibold : fontFamilies.medium,
          },
        ]}
      >
        {label}
      </Text>
      {badge > 0 ? (
        <View style={[styles.badge, { backgroundColor: theme.colors.primary }]}>
          <Text style={[styles.badgeText, { color: theme.colors.onPrimary }]}>
            {badge > 99 ? '99+' : badge}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
};

const CustomDrawerContent = observer((props: DrawerContentComponentProps) => {
  const { authStore, profileStore, notificationStore } = useStores();
  const collector = useCollector();
  const isCollector = collector?.status === 'collector';
  const signOut = useSignOut();
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  /**
   * Logout asks first, as the profile's does — at the foot of the drawer it is
   * one stray tap away, and signing out ends the account's other sessions too.
   */
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const askLogout = useCallback(() => setConfirmingLogout(true), []);
  const cancelLogout = useCallback(() => setConfirmingLogout(false), []);
  const confirmLogout = useCallback(() => {
    setConfirmingLogout(false);
    signOut();
  }, [signOut]);

  const activeRoute = props.state.routes[props.state.index];

  const focusedTab =
    activeRoute?.name === 'MainTabs'
      ? getFocusedRouteNameFromRoute(activeRoute) ?? 'DashboardTab'
      : undefined;

  // The collector's open tab, from the stack's focused screen ("jobs" when none was asked for).
  const collectorRoute = activeRoute?.name === 'Collector' ? (activeRoute?.state as any) : null;
  const collectorTab =
    (collectorRoute?.routes?.[collectorRoute?.index ?? 0]?.params?.tab as string | undefined) ??
    ((activeRoute?.params as any)?.params?.tab as string | undefined) ??
    'jobs';
  const isActive = (item: MenuItem): boolean =>
    item.collectorTab
      ? activeRoute?.name === 'Collector' && item.collectorTab === collectorTab
      : item.tab
        ? focusedTab === item.tab
        : activeRoute?.name === item.name;

  // A collector sees their own menu first and their account; the patient's
  // menu folds away behind "Show patient menu", as on the portal.
  const menuItems: MenuItem[] = isCollector
    ? [
        ...COLLECTOR_MENU,
        ...(collector?.showPatientMenu
          ? MENU_ITEMS
          : MENU_ITEMS.filter(item => COLLECTOR_ACCOUNT_KEYS.includes(item.labelKey)).map((item, index) =>
              index === 0 ? { ...item, sectionKey: 'drawer.sectionGeneral' } : { ...item, sectionKey: undefined },
            )),
      ]
    : MENU_ITEMS;

  /**
   * A row opens its section — at the section's list when the section is a
   * stack. `pop` goes back to the list already in that stack: without it,
   * React Navigation 7 stacks a second list over a detail left open there, and
   * Back from that list reopens the old detail.
   */
  const openMenuItem = (item: MenuItem) => {
    const nested = item?.screen
      ? {
          screen: item.screen,
          pop: true,
          ...(item?.collectorTab ? { params: { tab: item.collectorTab, openedAt: Date.now() } } : {}),
        }
      : undefined;
    if (item?.tab) {
      props?.navigation?.navigate?.('MainTabs', { screen: item.tab, params: nested });
    } else if (item?.name) {
      props?.navigation?.navigate?.(item.name, nested ?? (item?.fresh ? { openedAt: Date.now() } : undefined));
    }
  };

  const patientProfile = profileStore?.patientProfileData;

  const displayName =
    patientProfile?.fullName?.trim() ||
    authStore.user?.fullName?.trim() ||
    t('common.na');

  const contactLine =
    authStore.user?.email?.trim() ||
    patientProfile?.email?.trim() ||
    patientProfile?.phone?.trim() ||
    '';

  const photoUrl = getFileUrl(patientProfile?.photoUrl ?? '');
  const patientCode = patientProfile?.patientCode?.trim() ?? '';
  const bloodType = patientProfile?.bloodType?.trim() ?? '';

  // The profile card takes the brand blue in light; in dark `primary` turns
  // pale, so its container tone carries the card — the sign-in hero's rule.
  const cardColor = theme.dark
    ? theme.colors.primaryContainer
    : theme.colors.primary;
  const cardInk = theme.dark
    ? theme.colors.onPrimaryContainer
    : theme.colors.onPrimary;

  return (
    <View style={styles.root}>
      <DrawerContentScrollView
        {...props}
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() =>
            props.navigation.navigate('MainTabs', {
              screen: 'ProfileTab',
              params: { screen: 'ProfileMain', pop: true },
            })
          }
          accessibilityRole="button"
          accessibilityLabel={t('drawer.viewProfile')}
          style={({ pressed }) => [
            styles.profileCard,
            { backgroundColor: cardColor, opacity: pressed ? 0.92 : 1 },
          ]}
        >
          {/* Echo of the rings on the sign-in hero. */}
          <View
            pointerEvents="none"
            style={[styles.ring, styles.ringLarge, { borderColor: cardInk }]}
          />
          <View
            pointerEvents="none"
            style={[styles.ring, styles.ringSmall, { borderColor: cardInk }]}
          />

          <View style={styles.identity}>
            {/* The ring keeps the avatar off a card of its own colour. */}
            <View style={[styles.avatarRing, { borderColor: cardInk }]}>
              <CustomAvatar
                type="image"
                value={photoUrl}
                fallback={displayName}
                size={50}
              />
            </View>
            <View style={styles.identityText}>
              <Text numberOfLines={1} style={[styles.name, { color: cardInk }]}>
                {displayName}
              </Text>
              {contactLine ? (
                <Text
                  numberOfLines={1}
                  style={[styles.email, { color: cardInk }]}
                >
                  {contactLine}
                </Text>
              ) : null}
            </View>
            <View style={styles.cardAction}>
              <Glass color={cardInk} />
              <Icon name="chevron-right" size={20} color={cardInk} />
            </View>
          </View>

          {/* A profile not saved yet has neither. */}
          {patientCode || bloodType ? (
            <View style={styles.chipRow}>
              {patientCode ? (
                <View style={styles.chip}>
                  <Glass color={cardInk} />
                  <Icon
                    name="card-account-details-outline"
                    size={12}
                    color={cardInk}
                  />
                  <Text
                    numberOfLines={1}
                    style={[styles.chipText, { color: cardInk }]}
                  >
                    {patientCode}
                  </Text>
                </View>
              ) : null}
              {bloodType ? (
                <View style={styles.chip}>
                  <Glass color={cardInk} />
                  <Icon name="water" size={12} color={cardInk} />
                  <Text style={[styles.chipText, { color: cardInk }]}>
                    {bloodType}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </Pressable>

        {menuItems.map(item => (
          <React.Fragment key={item.labelKey}>
            {item.sectionKey ? (
              <Text
                style={[
                  styles.sectionLabel,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {t(item.sectionKey)}
              </Text>
            ) : null}
            <MenuRow
              icon={item.icon}
              label={t(item.labelKey)}
              active={isActive(item)}
              badge={
                item?.badge === 'messages'
                  ? notificationStore?.unreadMessages ?? 0
                  : item?.badge === 'notifications'
                    ? notificationStore?.unreadCount ?? 0
                    : 0
              }
              onPress={() => openMenuItem(item)}
            />
          </React.Fragment>
        ))}
        {isCollector ? (
          <MenuRow
            icon="account-switch-outline"
            label={t(collector?.showPatientMenu ? 'collector.menu.hidePatient' : 'collector.menu.showPatient')}
            onPress={() => collector?.setShowPatientMenu?.(!collector?.showPatientMenu)}
          />
        ) : null}
      </DrawerContentScrollView>

      {/* Held at the foot of the drawer, under a hairline, so it is always in
          reach — the menu above scrolls on a short phone instead. */}
      <View
        style={[
          styles.footer,
          {
            borderTopColor: theme.colors.outlineVariant,
            paddingBottom: insets.bottom + 12,
          },
        ]}
      >
        <MenuRow
          icon="logout"
          label={t('profile.logoutButton')}
          destructive
          onPress={askLogout}
        />
      </View>

      <CustomDialog
        visible={confirmingLogout}
        title={t('profile.logoutButton')}
        tone="danger"
        icon="logout"
        message={t('profile.logoutConfirm')}
        confirmText={t('profile.logoutButton')}
        cancelText={t('common.cancel')}
        onConfirm={confirmLogout}
        onDismiss={cancelLogout}
      />
    </View>
  );
});

const renderDrawerContent = (props: DrawerContentComponentProps) => (
  <CustomDrawerContent {...props} />
);

export const DrawerNavigator = () => {
  const theme = useTheme();
  // Signed in from here down: the bell's count is read once on sign-in.
  useUnreadNotificationsSync();
  // …and the Messages badge, as the portal's menu keeps it.
  useUnreadMessagesSync();
  // A doctor's reply arrives at once over the portal's real-time channel; polling stays as the fallback.
  useMessageHub();
  // …and every notification reaches the phone as a push, even with the app closed.
  usePushNotifications();

  return (
    <>
      {/* HOME-COLLECTION-OFF (2026-12-08): without the provider no account is asked "collector?" (no collector/Me call) and
          everyone gets the patient's app. Back on: uncomment it and its closing tag below. */}
      {/* <CollectorProvider onCollector={openCollector}> */}
      <Drawer.Navigator
        drawerContent={renderDrawerContent}
        screenOptions={{
          headerShown: false,
          drawerStyle: {
            backgroundColor: theme.colors.surface,
            width: 300,
            borderTopRightRadius: 28,
            borderBottomRightRadius: 28,
          },
        }}
      >
        <Drawer.Screen name="MainTabs" component={TabNavigator} />
        <Drawer.Screen name="Settings" component={SettingsScreen} />
        <Drawer.Screen name="Notifications" component={NotificationsScreen} />
        <Drawer.Screen name="FollowUps" component={PatientFollowUpIndex} />
        <Drawer.Screen name="Messages" component={MessagesStackNavigator} />
        <Drawer.Screen
          name="Prescriptions"
          component={MyPrescriptionsStackNavigator}
        />
        <Drawer.Screen name="Vitals" component={PatientVitalsIndex} />
        <Drawer.Screen name="Tracker" component={TrackerStackNavigator} />
        <Drawer.Screen name="HomeCollection" component={HomeCollectionStackNavigator} />
        <Drawer.Screen name="Bills" component={BillsStackNavigator} />
        <Drawer.Screen name="Collector" component={CollectorStackNavigator} />
      </Drawer.Navigator>
      {/* </CollectorProvider> */}
      {/* Signed in only: a login ended elsewhere asks once to log out and sign in again. */}
      <SessionEndedDialog />
    </>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  // The footer below owns the bottom inset, so the list only needs a little air.
  scrollContainer: {
    paddingBottom: 8,
  },
  profileCard: {
    borderRadius: 22,
    padding: 14,
    marginTop: 4,
    marginBottom: 6,
    overflow: 'hidden',
  },
  ring: {
    position: 'absolute',
    borderWidth: 1.5,
    opacity: 0.16,
  },
  ringLarge: {
    width: 170,
    height: 170,
    borderRadius: 85,
    top: -84,
    right: -60,
  },
  ringSmall: {
    width: 96,
    height: 96,
    borderRadius: 48,
    bottom: -56,
    right: -22,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  identityText: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  avatarRing: {
    borderWidth: 2,
    borderRadius: 30,
    padding: 2,
  },
  cardAction: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  glass: {
    opacity: 0.16,
  },
  name: {
    fontFamily: fontFamilies.bold,
    fontSize: 16.5,
  },
  email: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 2,
    opacity: 0.85,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: 'hidden',
    maxWidth: '100%',
  },
  chipText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11.5,
    flexShrink: 1,
  },
  sectionLabel: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    paddingHorizontal: 10,
    marginTop: 16,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 14,
    marginVertical: 1,
  },
  // The tinted tile the app puts behind an icon, as on the profile rows.
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: {
    flex: 1,
    fontSize: 14.5,
  },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: fontFamilies.bold,
    fontSize: 11,
  },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 12,
  },
});
export default DrawerNavigator;
