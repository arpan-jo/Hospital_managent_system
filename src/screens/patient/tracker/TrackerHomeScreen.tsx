import React, { useCallback } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { TrackerPerson, toISODate } from '@app/core';
import { fontFamilies } from '@app/ui';
import ScreenHeader from '../../../components/ScreenHeader';
import { useFocusedStatusBar } from '../../../hooks/useFocusedStatusBar';
import { useMonthNames } from '../../../hooks/useMonthNames';
import { TrackerStackParamList } from '../../../navigation/TrackerStackNavigator';
import RecordState from '../reports/RecordState';
import TrackerVisitBody from './TrackerVisitBody';
import { dayKindOf, initialsOf, latestDayOf, personNoteOf, stageOf, stageText, trackerTone } from './trackerUi';
import { useTrackerPeople } from './useTrackerPeople';

/**
 * Visit Tracker — where the patient (and each family member on the account)
 * is in the hospital now and when their reports will be ready. With one person
 * on the account, that person's visits open straight away. Opened from Home,
 * so its header goes back there.
 */
export const TrackerHomeScreen = () => {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const months = useMonthNames();
  const navigation = useNavigation<NativeStackNavigationProp<TrackerStackParamList>>();
  const viewModel = useTrackerPeople();
  useFocusedStatusBar(theme.dark ? 'light-content' : 'dark-content');

  const { people } = viewModel;
  const ready = !viewModel.isLoading && viewModel.error === null;
  const only = ready && people.length === 1 ? people[0] : null;

  const openVisit = useCallback(
    (person: TrackerPerson) =>
      navigation.navigate('TrackerVisit', {
        patientId: person?.patientId ?? 0,
        name: person?.patientName ?? '',
      }),
    [navigation],
  );

  const renderItem = useCallback(
    ({ item }: { item: TrackerPerson }) => {
      const current = stageOf(item?.whereNow, dayKindOf(latestDayOf(item), toISODate(new Date())));
      const tone = trackerTone(current.tone, theme.dark);
      const note = personNoteOf(item, months, t);
      return (
        <Pressable
          onPress={() => openVisit(item)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.card, { backgroundColor: theme.colors.surface, opacity: pressed ? 0.75 : 1 }]}
        >
          <View style={[styles.avatar, { backgroundColor: theme.colors.primaryContainer }]}>
            <Text style={[styles.avatarText, { color: theme.colors.primary }]}>{initialsOf(item?.patientName)}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={[styles.name, { color: theme.colors.onSurface }]} numberOfLines={1}>
              {item?.patientName}
            </Text>
            <View style={styles.statusRow}>
              <View style={[styles.dot, { backgroundColor: tone.color }]} />
              <Text style={[styles.status, { color: tone.color }]}>{stageText(current, t)}</Text>
            </View>
            {note ? <Text style={[styles.note, { color: theme.colors.onSurfaceVariant }]}>{note}</Text> : null}
          </View>
          <Icon name="chevron-right" size={22} color={theme.colors.onSurfaceVariant} />
        </Pressable>
      );
    },
    [theme, months, t, openVisit],
  );

  const container = [styles.container, { backgroundColor: theme.colors.background }];

  if (only) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={container}>
        <ScreenHeader title={t('tracker.title')} subtitle={only?.patientName ?? ''} leading="back" />
        <TrackerVisitBody patientId={only?.patientId ?? 0} />
      </SafeAreaView>
    );
  }

  const empty = viewModel.isLoading ? (
    <RecordState loading />
  ) : viewModel.error !== null ? (
    <RecordState
      isError
      title={t('tracker.loadFailed')}
      hint={viewModel.error || t('tracker.loadFailedHint')}
      actionLabel={t('reports.tryAgain')}
      onAction={viewModel.retry}
    />
  ) : (
    <RecordState icon="timeline-clock-outline" title={t('tracker.emptyTitle')} hint={t('tracker.emptyHint')} />
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={container}>
      <ScreenHeader title={t('tracker.title')} subtitle={t('tracker.subtitle')} leading="back" />
      <FlatList
        data={ready ? people : []}
        keyExtractor={(item, index) => `${item?.patientId ?? 'p'}-${index}`}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        ListHeaderComponent={
          ready && people.length ? (
            <Text style={[styles.lead, { color: theme.colors.onSurfaceVariant }]}>{t('tracker.pickPerson')}</Text>
          ) : null
        }
        ListEmptyComponent={empty}
        refreshControl={
          <RefreshControl
            refreshing={viewModel.isRefreshing}
            onRefresh={viewModel.refresh}
            colors={[theme.colors.primary]}
            tintColor={theme.colors.primary}
          />
        }
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 12,
    flexGrow: 1,
  },
  lead: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    marginBottom: 2,
  },
  flex: {
    flex: 1,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 20,
    padding: 16,
    elevation: 1,
    shadowColor: '#0B1030',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fontFamilies.bold,
    fontSize: 16,
  },
  name: {
    fontFamily: fontFamilies.semibold,
    fontSize: 16,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  status: {
    flex: 1,
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  note: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    marginTop: 2,
  },
});

export default TrackerHomeScreen;
