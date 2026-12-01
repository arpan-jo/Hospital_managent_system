import React, { memo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { formatLongDate, formatTaka } from '@app/core';
import { CustomButton, CustomInput, fontFamilies } from '@app/ui';
import { useMonthNames } from '../../../hooks/useMonthNames';
import { DetailCard, DetailHeading } from '../reports/RecordDetail';
import { DONE } from './LabOrderCard';
import type { BookingStep, NewLabOrderViewModel } from './useNewLabOrder';

interface ReviewRowProps {
  label: string;
  value: string;
  onChange?: () => void;
}

/** One fact of the visit — the label over the value — with the way back to fix it. */
const ReviewRow = ({ label, value, onChange }: ReviewRowProps) => {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View style={[styles.reviewRow, { borderTopColor: theme.colors.outlineVariant }]}>
      <View style={styles.flex}>
        <Text style={[styles.reviewLabel, { color: theme.colors.onSurfaceVariant }]}>{label}</Text>
        <Text style={[styles.reviewValue, { color: theme.colors.onSurface }]}>{value || '—'}</Text>
      </View>
      {onChange ? (
        <Pressable onPress={onChange} accessibilityRole="button" hitSlop={12}>
          <Text style={[styles.change, { color: theme.colors.primary }]}>{t('homeCollection.change')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

/** One price line. */
const PriceLine = ({ label, value, tone }: { label: string; value: string; tone?: string }) => {
  const theme = useTheme();
  const color = tone ?? theme.colors.onSurface;
  return (
    <View style={styles.priceLine}>
      <Text style={[styles.priceLabel, { color }]}>{label}</Text>
      <Text style={[styles.priceValue, { color }]}>{value}</Text>
    </View>
  );
};

/**
 * Step 4 — the review, as the portal's "Review & pay": the visit with a way
 * back to each part, a note for the collector, every line with the charge, an
 * optional coupon checked against the tests, and cash to the collector — the
 * only way to pay for now.
 */
export const BookingReviewStep = memo<{ viewModel: NewLabOrderViewModel; onEdit: (step: BookingStep) => void }>(
  function BookingReviewStep({ viewModel, onEdit }) {
    const theme = useTheme();
    const { t } = useTranslation();
    const months = useMonthNames();
    const muted = theme.colors.onSurfaceVariant;
    const [doneInk] = theme.dark ? DONE.dark : DONE.light;
    const totals = viewModel?.totals;
    const result = viewModel?.couponResult ?? null;
    const when = [viewModel?.date ? formatLongDate(viewModel?.date, months) : '', viewModel?.whenLabel]
      .filter(Boolean)
      .join(' · ');
    const where = [viewModel?.address, viewModel?.landmark, viewModel?.zone?.zoneName].filter(Boolean).join(', ');

    return (
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.form}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ── The visit ── */}
        <DetailCard>
          <DetailHeading icon="calendar-account-outline">{t('homeCollection.yourVisit')}</DetailHeading>
          <ReviewRow label={t('homeCollection.patient')} value={viewModel?.activeProfile?.fullName ?? ''} />
          <ReviewRow label={t('homeCollection.dateTime')} value={when} onChange={() => onEdit?.(3)} />
          <ReviewRow label={t('homeCollection.address')} value={where} onChange={() => onEdit?.(2)} />
          <ReviewRow label={t('homeCollection.phone')} value={viewModel?.phone ?? ''} onChange={() => onEdit?.(2)} />
          <CustomInput
            label={`${t('homeCollection.noteForCollector')} (${t('homeCollection.optional')})`}
            value={viewModel?.note ?? ''}
            onChangeText={viewModel.setNote}
            placeholder={t('homeCollection.notePlaceholder')}
            leftIcon="note-text-outline"
            compact
            style={styles.note}
          />
        </DetailCard>

        {/* ── What it comes to ── */}
        <DetailCard>
          <DetailHeading icon="cash-multiple">{t('homeCollection.payment')}</DetailHeading>
          {(viewModel?.picked ?? []).map(item => (
            <PriceLine key={`t-${item?.itemId}`} label={item?.itemName ?? ''} value={formatTaka(item?.price)} />
          ))}
          {(totals?.lines ?? []).map((line, index) => (
            <PriceLine
              key={`i-${line?.itemId}-${index}`}
              label={line?.itemName ?? ''}
              value={formatTaka(line?.price)}
              tone={muted}
            />
          ))}
          <PriceLine
            label={t('homeCollection.charge')}
            value={(viewModel?.fee ?? 0) > 0 ? formatTaka(viewModel?.fee) : t('homeCollection.free')}
            tone={muted}
          />
          {(viewModel?.discount ?? 0) > 0 ? (
            <PriceLine
              label={`${t('homeCollection.coupon')} ${viewModel?.coupon ?? ''}`}
              value={`− ${formatTaka(viewModel?.discount)}`}
              tone={doneInk}
            />
          ) : null}
          <View style={[styles.totalRow, { backgroundColor: theme.colors.primaryContainer }]}>
            <Text style={[styles.totalText, { color: theme.colors.onPrimaryContainer }]}>{t('homeCollection.total')}</Text>
            <Text style={[styles.totalText, { color: theme.colors.onPrimaryContainer }]}>{formatTaka(viewModel?.payable)}</Text>
          </View>

          {/* ── Coupon ── */}
          <View style={styles.couponRow}>
            <CustomInput
              label={`${t('homeCollection.coupon')} (${t('homeCollection.optional')})`}
              value={viewModel?.coupon ?? ''}
              onChangeText={viewModel.setCoupon}
              placeholder={t('homeCollection.couponPlaceholder')}
              leftIcon="ticket-percent-outline"
              compact
              style={styles.flex}
            />
            <CustomButton
              mode={result?.ok ? 'outlined' : 'contained-tonal'}
              icon={result?.ok ? 'check' : undefined}
              onPress={viewModel.checkCoupon}
              loading={viewModel?.isCheckingCoupon}
              disabled={!viewModel?.coupon || !(viewModel?.picked?.length ?? 0) || !!viewModel?.isCheckingCoupon}
              // Tonal in the app's own container colours, not Paper's lilac.
              buttonColor={result?.ok ? undefined : theme.colors.primaryContainer}
              textColor={result?.ok ? undefined : theme.colors.onPrimaryContainer}
              style={styles.apply}
            >
              {result?.ok ? t('homeCollection.couponApplied') : t('homeCollection.couponApply')}
            </CustomButton>
          </View>
          {result && !result?.ok ? (
            <Text style={[styles.couponNote, { color: theme.colors.error }]}>{result?.error || t('common.somethingWentWrong')}</Text>
          ) : null}
          {result?.ok ? (
            <Text style={[styles.couponNote, { color: muted }]}>{t('homeCollection.couponConfirmed')}</Text>
          ) : null}
          {viewModel?.couponFailed ? (
            <Text style={[styles.couponNote, { color: muted }]}>
              {viewModel?.couponFailMessage || t('homeCollection.couponUnchecked')}
            </Text>
          ) : null}

          {/* ── How to pay ── */}
          <View style={[styles.cash, { borderColor: theme.colors.primary, backgroundColor: theme.colors.primaryContainer }]}>
            <Icon name="cash" size={20} color={theme.colors.primary} />
            <View style={styles.flex}>
              <Text style={[styles.cashTitle, { color: theme.colors.onSurface }]}>{t('homeCollection.cashToCollector')}</Text>
              <Text style={[styles.cashHint, { color: muted }]}>{t('homeCollection.cashHint')}</Text>
            </View>
          </View>
          <Text style={[styles.soon, { color: muted }]}>{t('homeCollection.paymentSoon')}</Text>
        </DetailCard>
      </ScrollView>
    );
  },
);

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  form: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 12,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 9,
  },
  reviewLabel: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
  },
  reviewValue: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13,
    marginTop: 2,
  },
  change: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12.5,
  },
  note: {
    marginTop: 8,
  },
  priceLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  priceLabel: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
  },
  priceValue: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 6,
  },
  totalText: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
  },
  couponRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  apply: {
    borderRadius: 12,
    marginTop: 6,
    marginBottom: 0,
  },
  couponNote: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    marginTop: 4,
  },
  cash: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  cashTitle: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13.5,
  },
  cashHint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    marginTop: 1,
  },
  soon: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
    marginTop: 6,
  },
});

export default BookingReviewStep;
