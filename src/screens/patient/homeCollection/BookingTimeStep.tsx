import React, { memo, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { formatLongDate } from '@app/core';
import { CustomButton, fontFamilies } from '@app/ui';
import { useMonthNames } from '../../../hooks/useMonthNames';
import { DetailFacts } from '../reports/RecordDetail';
import { rescheduleDays } from './labOrderUi';
import { DayStrip, FixedWindows, SlotGrid } from './SlotPicker';
import type { NewLabOrderViewModel } from './useNewLabOrder';

/**
 * Step 3 — the day and the time, as the portal's slot screen offers them:
 * five days from today, the day's slots (or why it is shut), the fixed windows
 * where the hospital set up none; then the visit so far, and a word on fasting
 * when a picked test needs it.
 */
export const BookingTimeStep = memo<{ viewModel: NewLabOrderViewModel }>(function BookingTimeStep({ viewModel }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const months = useMonthNames();
  const muted = theme.colors.onSurfaceVariant;
  const days = useMemo(() => rescheduleDays(), []);
  const warnInk = theme.dark ? '#F5C26B' : '#8A5A00';
  const warnTint = theme.dark ? '#3A2E14' : '#FEF3E0';
  const fasting = viewModel?.fastingTests ?? [];
  const testCount = viewModel?.picked?.length ?? 0;

  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.form} showsVerticalScrollIndicator={false}>
      <Text style={[styles.label, { color: theme.colors.onSurface }]}>{t('homeCollection.dayAndTime')}</Text>
      <Text style={[styles.hint, { color: muted }]}>{t('homeCollection.dayAndTimeHint')}</Text>
      <DayStrip days={days} value={viewModel?.date ?? ''} months={months} onPick={viewModel.pickDate} />

      {viewModel?.isSlotsLoading ? (
        <View style={styles.state}>
          <ActivityIndicator size="small" color={theme.colors.primary} />
        </View>
      ) : viewModel?.slotsError !== null ? (
        <View style={[styles.box, { borderColor: theme.colors.outlineVariant }]}>
          <Text style={[styles.boxText, { color: muted }]}>{viewModel?.slotsError || t('homeCollection.slotsFailed')}</Text>
          <CustomButton mode="text" onPress={viewModel.retrySlots}>
            {t('common.retry')}
          </CustomButton>
        </View>
      ) : viewModel?.closed ? (
        // The server's own words: a holiday, or the area full for the day.
        <View style={[styles.box, { backgroundColor: theme.colors.errorContainer, borderColor: theme.colors.errorContainer }]}>
          <Icon name="calendar-remove-outline" size={18} color={theme.colors.onErrorContainer} />
          <Text style={[styles.boxText, { color: theme.colors.onErrorContainer }]}>
            {`${viewModel?.closed} ${t('homeCollection.chooseAnotherDay')}`}
          </Text>
        </View>
      ) : viewModel?.hasSlots ? (
        <SlotGrid slots={viewModel?.slots ?? []} selectedId={viewModel?.slot?.slotId ?? null} onPick={viewModel.pickSlot} />
      ) : (
        <FixedWindows value={viewModel?.fixedWindow ?? ''} onPick={viewModel.setFixedWindow} />
      )}

      <View style={[styles.summary, { backgroundColor: theme.colors.surface }]}>
        <Text style={[styles.summaryTitle, { color: theme.colors.onSurface }]}>{t('homeCollection.visitSummary')}</Text>
        <DetailFacts
          facts={[
            { label: t('homeCollection.patient'), value: viewModel?.activeProfile?.fullName },
            { label: t('homeCollection.date'), value: viewModel?.date ? formatLongDate(viewModel?.date, months) : '' },
            { label: t('homeCollection.time'), value: viewModel?.whenLabel || '—' },
            { label: t('homeCollection.area'), value: viewModel?.zone?.zoneName },
            { label: t('homeCollection.address'), value: viewModel?.address },
            { label: t('homeCollection.tests'), value: t('homeCollection.testCount', { count: testCount }) },
          ]}
        />
      </View>

      {fasting.length ? (
        <View style={[styles.fasting, { backgroundColor: warnTint }]}>
          <Icon name="clock-alert-outline" size={16} color={warnInk} />
          <Text style={[styles.fastingText, { color: warnInk }]}>
            {`${fasting
              .map(item => t('homeCollection.needsFasting', { name: item?.itemName ?? '', time: item?.fasting ?? '' }))
              .join(' ')} ${t('homeCollection.morningRecommended')}`}
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  form: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 12,
  },
  label: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  hint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    marginTop: -8,
  },
  state: {
    minHeight: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  boxText: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  summary: {
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  summaryTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14,
  },
  fasting: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  fastingText: {
    flex: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
  },
});

export default BookingTimeStep;
