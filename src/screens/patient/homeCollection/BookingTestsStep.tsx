import React, { memo, useCallback, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { LabTestItem, formatTaka } from '@app/core';
import { CustomSearchbar, fontFamilies } from '@app/ui';
import FilterPills, { FilterPill } from '../reports/FilterPills';
import RecordState from '../reports/RecordState';
import type { NewLabOrderViewModel } from './useNewLabOrder';

interface TestRowProps {
  item: LabTestItem;
  picked: boolean;
  onToggle: (item: LabTestItem) => void;
}

/**
 * One test on the hospital's list, as the portal lists it: picked or not, the
 * sample and tube, the fasting and what to do before, the supplies it adds,
 * its price. A hospital-only test reads so and cannot be picked.
 */
const TestRow = memo<TestRowProps>(function TestRow({ item, picked, onToggle }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const branchOnly = item?.homeCollection === false;
  const sample =
    [item?.sampleType, item?.container].filter(Boolean).join(', ') ||
    t(item?.kind === 'radiology' ? 'homeCollection.kindHint.imaging' : 'homeCollection.kindHint.pathology');
  const extras = (item?.instruments ?? []).reduce((sum, line) => sum + (line?.price ?? 0), 0);
  const warnInk = theme.dark ? '#F5C26B' : '#8A5A00';

  return (
    <Pressable
      onPress={() => onToggle?.(item)}
      disabled={branchOnly}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: picked, disabled: branchOnly }}
      style={({ pressed }) => [
        styles.testRow,
        {
          backgroundColor: picked ? theme.colors.primaryContainer : theme.colors.surface,
          borderColor: picked ? theme.colors.primary : theme.colors.outlineVariant,
          opacity: branchOnly ? 0.6 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.check,
          picked
            ? { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }
            : { borderColor: branchOnly ? theme.colors.outlineVariant : theme.colors.outline },
        ]}
      >
        {picked ? <Icon name="check" size={14} color={theme.colors.onPrimary} /> : null}
      </View>
      <View style={styles.flex}>
        <Text numberOfLines={2} style={[styles.testName, { color: theme.colors.onSurface }]}>
          {item?.itemName || '—'}
        </Text>
        <View style={styles.metaRow}>
          <Icon name="test-tube" size={12} color={muted} />
          <Text style={[styles.testMeta, { color: muted }]}>{sample}</Text>
          {branchOnly ? (
            <Text style={[styles.testMeta, styles.strong, { color: theme.colors.onSurface }]}>
              {t('homeCollection.hospitalOnly')}
            </Text>
          ) : null}
          {!branchOnly && item?.fasting ? (
            <View style={styles.metaRow}>
              <Icon name="clock-outline" size={12} color={warnInk} />
              <Text style={[styles.testMeta, styles.strong, { color: warnInk }]}>
                {t('homeCollection.fastingFor', { time: item?.fasting })}
              </Text>
            </View>
          ) : null}
          {!branchOnly && extras > 0 ? (
            <Text style={[styles.testMeta, { color: muted }]}>
              {t('homeCollection.tubeExtra', { amount: formatTaka(extras) })}
            </Text>
          ) : null}
        </View>
        {!branchOnly && item?.patientInstruction ? (
          <Text style={[styles.testHint, { color: muted }]}>{item?.patientInstruction}</Text>
        ) : null}
      </View>
      <Text style={[styles.testPrice, { color: theme.colors.onSurface }]}>{formatTaka(item?.price)}</Text>
    </Pressable>
  );
});

/**
 * Step 1 — the hospital's tests, a page at a time as the list scrolls,
 * searched by name and narrowed by group, with the picked ones on top.
 */
export const BookingTestsStep = memo<{ viewModel: NewLabOrderViewModel }>(function BookingTestsStep({ viewModel }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { isPicked, toggle } = viewModel;

  const profilePills: FilterPill[] = useMemo(
    () =>
      (viewModel?.profiles ?? []).map(profile => ({
        key: String(profile?.registrationId ?? ''),
        label: profile?.fullName || '—',
      })),
    [viewModel?.profiles],
  );

  // Groups only when there are two or more, as on the portal; "All tests" clears it.
  const groups: (string | null)[] = (viewModel?.categories?.length ?? 0) >= 2 ? [null, ...(viewModel?.categories ?? [])] : [];
  const groupPills: FilterPill[] = groups.map(group => ({
    key: group ?? '',
    label: group
      ? (group?.toLowerCase?.() ?? '').replace(/(^|\s)\S/g, letter => letter.toUpperCase())
      : t('homeCollection.allTests'),
  }));

  const renderTest = useCallback(
    ({ item }: { item: LabTestItem }) => <TestRow item={item} picked={isPicked(item?.itemId ?? 0)} onToggle={toggle} />,
    [isPicked, toggle],
  );

  const filtered = !!(viewModel?.search ?? '').trim() || !!viewModel?.category;

  return (
    <FlatList
      data={viewModel?.catalogue ?? []}
      keyExtractor={(item, index) => `${item?.itemId}-${index}`}
      renderItem={renderTest}
      style={styles.flex}
      contentContainerStyle={styles.listContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      onEndReached={viewModel.loadMore}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={
        <View style={styles.listHeader}>
          {profilePills.length > 1 ? (
            <View style={styles.pills}>
              <FilterPills
                items={profilePills}
                selected={String(viewModel?.activeReg ?? '')}
                onSelect={key => viewModel.pickProfile(Number(key) || 0)}
              />
            </View>
          ) : null}
          <CustomSearchbar
            value={viewModel?.search ?? ''}
            onChangeText={text => viewModel.setSearch(text ?? '')}
            placeholder={t('homeCollection.searchTests')}
            style={styles.search}
          />
          {groupPills.length ? (
            <View style={styles.pills}>
              <FilterPills
                items={groupPills}
                selected={viewModel?.category ?? ''}
                onSelect={key => viewModel.setCategory(key || null)}
              />
            </View>
          ) : null}
          {(viewModel?.picked?.length ?? 0) > 0 ? (
            <View style={styles.chips}>
              {(viewModel?.picked ?? []).map(item => (
                <Pressable
                  key={item?.itemId}
                  onPress={() => viewModel.toggle(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('homeCollection.remove')} ${item?.itemName ?? ''}`}
                  hitSlop={{ top: 9, bottom: 9 }}
                  style={[styles.chip, { backgroundColor: theme.colors.primary }]}
                >
                  <Text numberOfLines={1} style={[styles.chipText, { color: theme.colors.onPrimary }]}>
                    {item?.itemName}
                  </Text>
                  <Icon name="close" size={13} color={theme.colors.onPrimary} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      }
      ListFooterComponent={
        viewModel?.isLoadingMore ? (
          <View style={styles.more}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
          </View>
        ) : null
      }
      ListEmptyComponent={
        viewModel?.profilesError !== null && viewModel?.profilesError !== undefined ? (
          <RecordState
            isError
            title={viewModel?.profilesError || t('homeCollection.profilesFailed')}
            actionLabel={t('common.retry')}
            onAction={viewModel.retryProfiles}
          />
        ) : viewModel?.hasNoProfile ? (
          <RecordState icon="account-alert-outline" title={t('homeCollection.noProfile')} />
        ) : viewModel?.isCatalogueLoading || (!viewModel?.activeReg && !(viewModel?.profiles?.length ?? 0)) ? (
          <RecordState loading />
        ) : viewModel?.catalogueError !== null ? (
          <RecordState
            isError
            title={viewModel?.catalogueError || t('homeCollection.testsFailed')}
            actionLabel={t('common.retry')}
            onAction={viewModel.retryCatalogue}
          />
        ) : (
          <RecordState
            icon="magnify"
            title={t('homeCollection.noTestsMatch')}
            actionLabel={filtered ? t('homeCollection.showAllTests') : undefined}
            onAction={
              filtered
                ? () => {
                    viewModel.setSearch('');
                    viewModel.setCategory(null);
                  }
                : undefined
            }
          />
        )
      }
    />
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 8,
  },
  listHeader: {
    gap: 10,
    marginBottom: 4,
  },
  // FilterPills pads its own 16; stepping over the list's gutter, the pills neither double it nor clip at it.
  pills: {
    marginHorizontal: -16,
  },
  search: {
    marginVertical: 0,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    borderRadius: 999,
    paddingLeft: 11,
    paddingRight: 8,
    paddingVertical: 6,
  },
  chipText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    flexShrink: 1,
  },
  testRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testName: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 8,
    rowGap: 2,
    marginTop: 2,
  },
  testMeta: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
  },
  strong: {
    fontFamily: fontFamilies.semibold,
  },
  testHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
    marginTop: 3,
  },
  testPrice: {
    fontFamily: fontFamilies.bold,
    fontSize: 14,
  },
  more: {
    paddingVertical: 14,
  },
});

export default BookingTestsStep;
