import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Text, useTheme } from 'react-native-paper';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { DrawerNavigationProp } from '@react-navigation/drawer';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {
  dayPeriod,
  getFileUrl,
  greetingName,
  useStores,
} from '@app/core';
import {
  CustomAvatar,
  CustomButton,
  CustomChip,
  CustomNoData,
  CustomSearchbar,
  CustomSearchbarHandle,
  fontFamilies,
} from '@app/ui';
import ScreenHeader from '../../../components/ScreenHeader';
import NotificationBell from '../../../components/NotificationBell';
import { DrawerParamList } from '../../../navigation/DrawerNavigator';
import { FindDoctorsStackParamList } from '../../../navigation/FindDoctorsStackNavigator';
import { TAB_BAR_CLEARANCE } from '../../../navigation/tabBarLayout';
import { useFindDoctorsViewModel } from './useFindDoctorsViewModel';
import DoctorListItem from './DoctorListItem';
import DoctorSearchRow from './DoctorSearchRow';
import TopRatedDoctors from './TopRatedDoctors';
import FilterBottomSheet from './FilterBottomSheet';
import { AiMatchEntryRow } from './aiFinder/AiMatchEntryRow';
import { useOpenDoctor } from './useOpenDoctor';
import { useFocusedStatusBar } from '../../../hooks/useFocusedStatusBar';
import { useRefreshUnreadNotifications } from '../../../hooks/useUnreadNotifications';

/**
 * Find Doctors has two modes.
 *
 * Browsing: the header, the way into AI Doctor Match, the department pills,
 * the top rated strip and the directory as full cards.
 *
 * Searching — from the moment the search field takes the keyboard, or while
 * anything is typed in it: the header and everything above the results step
 * aside, the search bar gets a back arrow, and the results come straight under
 * it as short rows with their count, so they are seen above the keyboard while
 * the patient types. The back arrow, or Android's Back, clears the search and
 * returns to browsing.
 *
 * Only the layout changes; the search itself — the request, its 400 ms wait,
 * the filters — is the view model's, as on the portal.
 */
export const PatientFindDoctorIndex = observer(() => {
  const theme = useTheme();
  const { t } = useTranslation();
  const navigation =
    useNavigation<NativeStackNavigationProp<FindDoctorsStackParamList>>();
  const { authStore, profileStore } = useStores();
  const viewModel = useFindDoctorsViewModel();
  const { setSearchQuery } = viewModel;
  const openDoctor = useOpenDoctor();

  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);

  // Home's search opens this screen with a fresh `focusSearch`: the field takes
  // the keyboard once the tab has come into view.
  const route = useRoute<RouteProp<FindDoctorsStackParamList, 'PatientFindDoctorIndex'>>();
  const focusSearch = route?.params?.focusSearch;
  const searchRef = useRef<CustomSearchbarHandle>(null);
  useEffect(() => {
    if (!focusSearch) return undefined;
    const timer = setTimeout(() => searchRef.current?.focus?.(), 300);
    return () => clearTimeout(timer);
  }, [focusSearch]);

  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchText = viewModel.searchQuery ?? '';
  const trimmedSearch = searchText.trim();
  const isSearchMode = isSearchFocused || searchText.length > 0;

  // The results start at the top of the page, whatever was scrolled to while browsing.
  useEffect(() => {
    if (isSearchMode) scrollRef.current?.scrollTo?.({ y: 0, animated: false });
  }, [isSearchMode]);

  /** Back to browsing: the search is cleared and the keyboard put away. */
  const closeSearch = useCallback(() => {
    setSearchQuery('');
    searchRef.current?.blur?.();
    Keyboard.dismiss();
    setIsSearchFocused(false);
  }, [setSearchQuery]);

  // Android's Back leaves the search before it leaves the screen. (While the
  // keyboard is up, the first Back only puts the keyboard away.)
  useFocusEffect(
    useCallback(() => {
      if (!isSearchMode) return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        closeSearch();
        return true;
      });
      return () => subscription.remove();
    }, [isSearchMode, closeSearch]),
  );

  useFocusedStatusBar(theme.dark ? 'light-content' : 'dark-content');
  // The profile's name first, as the portal's header and the drawer have it —
  // the account's own name is whatever was typed at sign-up ("dev.alamin").
  const userName =
    profileStore?.patientProfileData?.fullName?.trim() ||
    authStore.user?.fullName?.trim() ||
    t('common.na');
  const photoUrl = getFileUrl(profileStore?.patientProfileData?.photoUrl ?? '');
  // "Good morning, Jahed 👋" as the portal's header greets; the name is left
  // out while the account has only its email or number to go by.
  const greeting = t(`findDoctors.greeting.${dayPeriod()}`);
  const firstName = greetingName(
    profileStore?.patientProfileData?.fullName || authStore.user?.fullName,
  );
  const headerGreeting = firstName
    ? t('findDoctors.greetingWithName', { greeting, name: firstName })
    : greeting;

  // The profile itself — not a profile screen left open in that tab.
  const handleProfile = useCallback(
    () =>
      navigation
        ?.getParent?.<DrawerNavigationProp<DrawerParamList>>()
        ?.navigate?.('MainTabs', {
          screen: 'ProfileTab',
          params: { screen: 'ProfileMain', pop: true },
        }),
    [navigation],
  );

  // The bell lives on this screen: its count is read again each time it comes into view.
  const refreshUnread = useRefreshUnreadNotifications();
  useFocusEffect(
    useCallback(() => {
      refreshUnread();
    }, [refreshUnread]),
  );

  const handleNotifications = useCallback(
    () =>
      navigation
        .getParent<DrawerNavigationProp<DrawerParamList>>()
        ?.navigate('Notifications'),
    [navigation],
  );

  const openAiMatch = useCallback(() => {
    Keyboard.dismiss();
    navigation.navigate('AiDoctorMatch');
  }, [navigation]);

  const hasSheetFilters = (viewModel.sheetFilterCount ?? 0) > 0;
  const selectedDepartment = viewModel.filters?.department ?? '';
  const doctorCount = viewModel.doctors?.length ?? 0;
  /** A search still on its way: typed and waiting, or sent and not yet back. */
  const isSearching =
    Boolean(viewModel.isSearchPending) || viewModel.isFetching || viewModel.isLoading;
  /** Narrowed by something besides the search text — a pill or the sheet. */
  const hasOtherFilters = Boolean(selectedDepartment) || hasSheetFilters;

  const renderDepartmentChip = (label: string, value: string) => {
    const selected = selectedDepartment === value;

    return (
      <CustomChip
        key={value || 'all'}
        selected={selected}
        onPress={() => viewModel?.setDepartment?.(value)}
        compact
        showSelectedCheck={false}
        textColor={selected ? theme.colors.onPrimary : theme.colors.onSurface}
        style={[
          styles.chip,
          {
            backgroundColor: selected
              ? theme.colors.primary
              : theme.colors.surface,
            borderColor: selected
              ? theme.colors.primary
              : theme.colors.outlineVariant,
          },
        ]}
        textStyle={styles.chipText}
      >
        {label}
      </CustomChip>
    );
  };

  /** Above the results while searching: their count, or that they are on their way. */
  const renderSearchStatus = () => (
    <View style={styles.searchStatus} accessibilityLiveRegion="polite">
      {isSearching ? (
        <>
          <ActivityIndicator size={14} color={theme.colors.primary} />
          <Text style={[styles.searchStatusMuted, { color: theme.colors.onSurfaceVariant }]}>
            {t('findDoctors.searching')}
          </Text>
        </>
      ) : viewModel.error === null && doctorCount > 0 ? (
        // With nothing found, the message below says so; a "0" here would only repeat it.
        <Text numberOfLines={1} style={styles.searchStatusText}>
          <Text style={[styles.searchStatusCount, { color: theme.colors.onSurface }]}>
            {t('findDoctors.doctorCount', { count: viewModel.totalCount ?? 0 })}
          </Text>
          {trimmedSearch ? (
            <Text style={[styles.searchStatusMuted, { color: theme.colors.onSurfaceVariant }]}>
              {` ${t('findDoctors.forQuery', { query: trimmedSearch })}`}
            </Text>
          ) : null}
        </Text>
      ) : null}
    </View>
  );

  const renderBrowseHeader = () => (
    <View style={styles.sectionHeaderRow}>
      <Icon name="doctor" size={20} color={theme.colors.primary} />
      <Text style={[styles.sectionTitle, { color: theme.colors.onSurface }]}>
        {t('findDoctors.allDoctors')}
      </Text>
      <View style={[styles.countPill, { backgroundColor: theme.colors.primaryContainer }]}>
        <Text style={[styles.resultsCount, { color: theme.colors.onPrimaryContainer }]}>
          {viewModel.totalCount ?? 0}
        </Text>
      </View>
      <View style={styles.flexSpacer} />
      {/* A new search on its way, with the last results still listed. */}
      {viewModel.isFetching && !viewModel.isLoading ? (
        <ActivityIndicator size={14} color={theme.colors.primary} />
      ) : null}
    </View>
  );

  const renderLoadMore = () =>
    viewModel.hasMore ? (
      <CustomButton
        mode="outlined"
        onPress={viewModel.loadMore}
        loading={viewModel.isLoadingMore}
        style={[styles.loadMore, { borderColor: theme.colors.primary }]}
      >
        {t('findDoctors.loadMore')}
      </CustomButton>
    ) : null;

  const renderEmpty = () => {
    if (viewModel.error !== null) {
      return (
        <View style={styles.noResults}>
          <CustomNoData message={viewModel.error || t('common.somethingWentWrong')} />
          <CustomButton
            mode="outlined"
            onPress={viewModel.retry}
            style={[styles.emptyAction, { borderColor: theme.colors.primary }]}
          >
            {t('common.retry')}
          </CustomButton>
        </View>
      );
    }

    // While searching, nothing is said to be missing until the search has answered.
    if (isSearchMode && isSearching) {
      return (
        <View style={styles.listLoader}>
          <ActivityIndicator size="small" color={theme.colors.primary} />
        </View>
      );
    }

    if (isSearchMode && trimmedSearch) {
      return (
        <>
          <View style={styles.noMatch}>
            <View style={[styles.noMatchIcon, { backgroundColor: theme.colors.primaryContainer }]}>
              <Icon name="magnify-close" size={26} color={theme.colors.onPrimaryContainer} />
            </View>
            <Text style={[styles.noMatchTitle, { color: theme.colors.onSurface }]}>
              {t('findDoctors.noMatchFor', { query: trimmedSearch })}
            </Text>
            <Text style={[styles.emptyHint, { color: theme.colors.onSurfaceVariant }]}>
              {t('findDoctors.noMatchForHint')}
            </Text>
            <CustomButton
              mode="outlined"
              onPress={() => setSearchQuery('')}
              style={[styles.emptyAction, { borderColor: theme.colors.primary }]}
            >
              {t('findDoctors.clearSearch')}
            </CustomButton>
            {hasOtherFilters ? (
              <Pressable onPress={viewModel.resetFilters} hitSlop={8}>
                <Text style={[styles.clearLink, { color: theme.colors.primary }]}>
                  {t('findDoctors.clearFilters')}
                </Text>
              </Pressable>
            ) : null}
          </View>
          {/* Not finding a name is often not knowing whom to see. */}
          <View style={styles.noMatchAi}>
            <AiMatchEntryRow onPress={openAiMatch} />
          </View>
        </>
      );
    }

    return (
      <View style={styles.noResults}>
        <CustomNoData message={t('findDoctors.noResults')} />
        <Text style={[styles.emptyHint, { color: theme.colors.onSurfaceVariant }]}>
          {t('findDoctors.noResultsHint')}
        </Text>
        {viewModel.hasActiveFilters ? (
          <Pressable onPress={viewModel.resetFilters} hitSlop={8}>
            <Text style={[styles.clearLink, { color: theme.colors.primary }]}>
              {t('findDoctors.clearFilters')}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      {isSearchMode ? null : (
        <ScreenHeader
          title={t('findDoctors.title')}
          subtitle={headerGreeting}
          leading="menu"
          right={
            <View style={styles.headerActions}>
              <NotificationBell onPress={handleNotifications} />
              <Pressable
                onPress={handleProfile}
                accessibilityRole="button"
                accessibilityLabel={t('profile.title')}
              >
                <View style={[styles.headerAvatar, { borderColor: theme.colors.primaryContainer }]}>
                  <CustomAvatar type="image" value={photoUrl} fallback={userName} size={36} />
                </View>
              </Pressable>
            </View>
          }
        />
      )}

      {/* One pill: the search, then the filter behind a hairline. While
          searching, a back arrow leads it. */}
      <View style={[styles.searchRow, isSearchMode && styles.searchRowSearching]}>
        {isSearchMode ? (
          <Pressable
            onPress={closeSearch}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('findDoctors.closeSearch')}
            style={styles.searchBack}
          >
            <Icon name="arrow-left" size={24} color={theme.colors.onSurface} />
          </Pressable>
        ) : null}
        <View
          style={[
            styles.searchShell,
            {
              backgroundColor: theme.colors.surface,
              borderColor: isSearchFocused ? theme.colors.primary : theme.colors.outlineVariant,
            },
          ]}
        >
          <CustomSearchbar
            ref={searchRef}
            value={searchText}
            onChangeText={setSearchQuery}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            placeholder={t('findDoctors.searchPlaceholder')}
            iconColor={theme.colors.primary}
            style={styles.searchbar}
          />
          <View
            style={[
              styles.searchDivider,
              { backgroundColor: theme.colors.outlineVariant },
            ]}
          />
          <Pressable
            onPress={viewModel.openFilter}
            style={[
              styles.filterButton,
              {
                backgroundColor: hasSheetFilters
                  ? theme.colors.primary
                  : theme.colors.primaryContainer,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t('findDoctors.filterTitle')}
          >
            <Icon
              name="tune-variant"
              size={20}
              color={
                hasSheetFilters
                  ? theme.colors.onPrimary
                  : theme.colors.onPrimaryContainer
              }
            />
            {hasSheetFilters ? (
              <View
                style={[
                  styles.filterBadge,
                  {
                    backgroundColor: theme.colors.error,
                    borderColor: theme.colors.surface,
                  },
                ]}
              >
                <Text style={styles.filterBadgeText}>
                  {viewModel.sheetFilterCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[
          styles.scrollContent,
          isSearchMode && styles.scrollContentSearching,
          { paddingBottom: insets.bottom + TAB_BAR_CLEARANCE },
        ]}
      >
        {isSearchMode ? null : (
          <View style={styles.aiEntry}>
            <AiMatchEntryRow onPress={openAiMatch} />
          </View>
        )}

        {viewModel.isFilterOptionsLoading ? (
          <View style={styles.chipLoader}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={[styles.chipScroll, isSearchMode && styles.chipScrollSearching]}
            contentContainerStyle={styles.chipRow}
          >
            {renderDepartmentChip(t('findDoctors.all'), '')}
            {viewModel.departments?.map(department =>
              renderDepartmentChip(department?.trim() || department, department),
            )}
          </ScrollView>
        )}

        {!isSearchMode && viewModel.showTopRated ? (
          <View style={styles.topRated}>
            <TopRatedDoctors doctors={viewModel.topRated} onOpen={openDoctor} />
          </View>
        ) : null}

        {isSearchMode ? renderSearchStatus() : renderBrowseHeader()}

        {viewModel.isLoading ? (
          <View style={styles.listLoader}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
          </View>
        ) : doctorCount > 0 ? (
          <>
            {isSearchMode ? (
              <View
                style={[
                  styles.resultGroup,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.outlineVariant,
                  },
                ]}
              >
                {viewModel.doctors?.map((doctor, index) => (
                  <DoctorSearchRow
                    key={doctor?.employeeId}
                    doctor={doctor}
                    query={trimmedSearch}
                    onOpen={openDoctor}
                    isLast={index === doctorCount - 1}
                  />
                ))}
              </View>
            ) : (
              viewModel.doctors?.map(doctor => (
                <DoctorListItem
                  key={doctor?.employeeId}
                  doctor={doctor}
                  onOpen={openDoctor}
                />
              ))
            )}
            {renderLoadMore()}
          </>
        ) : (
          renderEmpty()
        )}
      </ScrollView>

      <FilterBottomSheet
        visible={viewModel.isFilterSheetVisible}
        onClose={viewModel.closeFilter}
        filters={viewModel.filters}
        departments={viewModel.departments}
        genders={viewModel.genderOptions}
        onApply={viewModel.applyFilters}
        onReset={viewModel.resetFilters}
      />
    </SafeAreaView>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  searchRowSearching: {
    paddingTop: 10,
    paddingLeft: 6,
    gap: 4,
  },
  searchBack: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchShell: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 54,
    borderRadius: 18,
    borderWidth: 1,
    paddingRight: 7,
    boxShadow: '0px 4px 14px rgba(21, 30, 79, 0.07)',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerAvatar: {
    borderWidth: 2,
    borderRadius: 22,
    padding: 2,
  },
  searchbar: {
    flex: 1,
    marginVertical: 0,
    backgroundColor: 'transparent',
    borderRadius: 18,
  },
  searchDivider: {
    width: 1,
    height: 26,
    marginRight: 7,
  },
  filterButton: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  filterBadgeText: {
    color: '#FFFFFF',
    fontFamily: fontFamilies.semibold,
    fontSize: 9,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  scrollContentSearching: {
    paddingTop: 10,
  },
  aiEntry: {
    marginBottom: 16,
  },
  chipScroll: {
    flexGrow: 0,
    marginBottom: 18,
  },
  chipScrollSearching: {
    marginBottom: 12,
  },
  chipLoader: {
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 4,
  },
  chip: {
    margin: 0,
    borderWidth: 1,
    borderRadius: 999,
  },
  chipText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    marginVertical: 6,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  sectionTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
  },
  countPill: {
    minWidth: 24,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignItems: 'center',
  },
  resultsCount: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
  },
  flexSpacer: {
    flex: 1,
  },
  searchStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 20,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  searchStatusText: {
    flex: 1,
  },
  searchStatusCount: {
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  searchStatusMuted: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  resultGroup: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  topRated: {
    marginBottom: 20,
  },
  loadMore: {
    marginTop: 12,
    borderRadius: 12,
  },
  listLoader: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noResults: {
    marginTop: 24,
    alignItems: 'center',
  },
  noMatch: {
    marginTop: 12,
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  noMatchIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noMatchTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
    textAlign: 'center',
    marginTop: 12,
  },
  noMatchAi: {
    marginTop: 20,
  },
  emptyHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
  },
  clearLink: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    marginTop: 12,
  },
  emptyAction: {
    marginTop: 14,
    borderRadius: 12,
  },
});

export default PatientFindDoctorIndex;
