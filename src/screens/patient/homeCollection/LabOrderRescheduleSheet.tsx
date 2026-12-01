import React, { memo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActivityIndicator, Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { LabOrder } from '@app/core';
import { CustomBottomSheet, CustomButton, fontFamilies } from '@app/ui';
import { useMonthNames } from '../../../hooks/useMonthNames';
import { formatRecordDate } from '../reports/reportsUi';
import { slotLabel } from './labOrderUi';
import { DayStrip, FixedWindows, SlotGrid } from './SlotPicker';
import { useLabOrderReschedule } from './useLabOrderReschedule';

interface LabOrderRescheduleSheetProps {
  visible: boolean;
  order: LabOrder | null;
  onClose: () => void;
  /** The order as the server answered after moving it — null when it sent none. */
  onRescheduled: (updated: LabOrder | null) => void;
}

/**
 * The portal's "Choose a new time", laid out for a phone: the order's time now,
 * five days, the day's slots (or why the day is shut), and the button that
 * moves it.
 */
export const LabOrderRescheduleSheet = memo<LabOrderRescheduleSheetProps>(function LabOrderRescheduleSheet({
  visible,
  order,
  onClose,
  onRescheduled,
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const months = useMonthNames();
  const muted = theme.colors.onSurfaceVariant;
  const viewModel = useLabOrderReschedule(order, visible, updated => {
    onRescheduled?.(updated);
    onClose?.();
  });
  const current = [
    order?.preferredDate ? formatRecordDate(order?.preferredDate, months) : '',
    slotLabel(order?.preferredTime, t),
  ]
    .filter(Boolean)
    .join(' · ');

  const close = () => {
    if (!viewModel?.isSaving) onClose?.();
  };

  return (
    <CustomBottomSheet visible={visible} onClose={close}>
      <View style={styles.header}>
        <View style={[styles.headerIcon, { backgroundColor: theme.colors.primaryContainer }]}>
          <Icon name="calendar-clock" size={20} color={theme.colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={[styles.title, { color: theme.colors.onSurface }]}>{t('homeCollection.rescheduleTitle')}</Text>
          {current ? (
            <Text style={[styles.subtitle, { color: muted }]}>{t('homeCollection.rescheduleNow', { when: current })}</Text>
          ) : null}
        </View>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
        <DayStrip days={viewModel?.days ?? []} value={viewModel?.date ?? ''} months={months} onPick={viewModel.pickDate} />

        {viewModel?.isLoading ? (
          <View style={styles.state}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
          </View>
        ) : viewModel?.error !== null ? (
          <View style={[styles.box, { borderColor: theme.colors.outlineVariant }]}>
            <Text style={[styles.boxText, { color: muted }]}>{viewModel?.error || t('homeCollection.slotsFailed')}</Text>
            <CustomButton mode="text" onPress={viewModel.retry}>
              {t('common.retry')}
            </CustomButton>
          </View>
        ) : viewModel?.closed ? (
          // The server's own words: a holiday, or the zone full for the day.
          <View style={[styles.box, { backgroundColor: theme.colors.errorContainer, borderColor: theme.colors.errorContainer }]}>
            <Icon name="calendar-remove-outline" size={18} color={theme.colors.onErrorContainer} />
            <Text style={[styles.boxText, { color: theme.colors.onErrorContainer }]}>{viewModel?.closed}</Text>
          </View>
        ) : (viewModel?.slots?.length ?? 0) > 0 ? (
          <SlotGrid slots={viewModel?.slots ?? []} selectedId={viewModel?.slot?.slotId ?? null} onPick={viewModel.pickSlot} />
        ) : (
          <FixedWindows value={viewModel?.fixedWindow ?? ''} onPick={viewModel.setFixedWindow} />
        )}
      </ScrollView>

      <CustomButton
        onPress={viewModel.save}
        loading={viewModel?.isSaving}
        disabled={!viewModel?.canSave}
        icon="calendar-check"
        style={styles.confirm}
      >
        {t('homeCollection.rescheduleConfirm')}
      </CustomButton>
    </CustomBottomSheet>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fontFamilies.bold,
    fontSize: 16.5,
  },
  subtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    marginTop: 1,
  },
  // Capped, so a day with many slots scrolls instead of pushing the header off a small screen.
  body: {
    flexGrow: 0,
    maxHeight: 460,
  },
  bodyContent: {
    gap: 14,
    paddingBottom: 4,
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
  confirm: {
    borderRadius: 12,
    marginTop: 14,
  },
});

export default LabOrderRescheduleSheet;
