import React, { memo, useCallback, useMemo } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { LabTestItem, formatTaka } from '@app/core';
import { CustomButton, CustomSearchbar, fontFamilies } from '@app/ui';
import FilterPills, { FilterPill } from '../reports/FilterPills';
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
  const muted = theme.colors.onSurfaceVariant;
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
            <FilterPills
              items={profilePills}
              selected={String(viewModel?.activeReg ?? '')}
              onSelect={key => viewModel.pickProfile(Number(key) || 0)}
            />
          ) : null}
          <CustomSearchbar
            value={viewModel?.search ?? ''}
            onChangeText={text => viewModel.setSearch(text ?? '')}
            placeholder={t('homeCollection.searchTests')}
          />
          {groups.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.groups}>
              {groups.map(group => {
                const active = (viewModel?.category ?? null) === group;
                return (
                  <Pressable
                    key={group ?? 'all'}
                    onPress={() => viewModel.setCategory(group)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.group,
                      {
                        backgroundColor: active ? theme.colors.primary : theme.colors.surface,
                        borderColor: active ? theme.colors.primary : theme.colors.outlineVariant,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.groupText, { color: active ? theme.colors.onPrimary : theme.colors.onSurface }]}
                    >
                      {group ? (group?.toLowerCase?.() ?? '').replace(/(^|\s)\S/g, letter => letter.toUpperCase()) : t('homeCollection.allTests')}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
          {(viewModel?.picked?.length ?? 0) > 0 ? (
            <View style={styles.chips}>
              {(viewModel?.picked ?? []).map(item => (
                <Pressable
                  key={item?.itemId}
                  onPress={() => viewModel.toggle(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('homeCollection.remove')} ${item?.itemName ?? ''}`}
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
          <View style={styles.state}>
            <Text style={[styles.stateText, { color: muted }]}>
              {viewModel?.profilesError || t('homeCollection.profilesFailed')}
            </Text>
            <CustomButton mode="text" onPress={viewModel.retryProfiles}>
              {t('common.retry')}
            </CustomButton>
          </View>
        ) : viewModel?.hasNoProfile ? (
          <View style={styles.state}>
            <Icon name="account-alert-outline" size={28} color={muted} />
            <Text style={[styles.stateText, { color: muted }]}>{t('homeCollection.noProfile')}</Text>
          </View>
        ) : viewModel?.isCatalogueLoading || (!viewModel?.activeReg && !(viewModel?.profiles?.length ?? 0)) ? (
          <View style={styles.state}>
            <ActivityIndicator color={theme.colors.primary} />
          </View>
        ) : viewModel?.catalogueError !== null ? (
          <View style={styles.state}>
            <Text style={[styles.stateText, { color: muted }]}>
              {viewModel?.catalogueError || t('homeCollection.testsFailed')}
            </Text>
            <CustomButton mode="text" onPress={viewModel.retryCatalogue}>
              {t('common.retry')}
            </CustomButton>
          </View>
        ) : (
          <View style={styles.state}>
            <Icon name="magnify" size={28} color={muted} />
            <Text style={[styles.stateText, { color: muted }]}>{t('homeCollection.noTestsMatch')}</Text>
            {filtered ? (
              <CustomButton
                mode="text"
                onPress={() => {
                  viewModel.setSearch('');
                  viewModel.setCategory(null);
                }}
              >
                {t('homeCollection.showAllTests')}
              </CustomButton>
            ) : null}
          </View>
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
  groups: {
    gap: 6,
    paddingVertical: 2,
  },
  group: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  groupText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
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
    paddingVertical: 5,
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
  state: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 6,
  },
  stateText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    textAlign: 'center',
  },
  more: {
    paddingVertical: 14,
  },
});

export default BookingTestsStep;
