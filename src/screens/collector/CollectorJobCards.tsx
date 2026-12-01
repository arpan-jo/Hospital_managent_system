import React, { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { CollectorJob, formatLongDate } from '@app/core';
import { CustomButton, CustomInput, fontFamilies } from '@app/ui';
import { formatRecordTime } from '../patient/reports/reportsUi';
import { slotText, whoOf } from './collectorUi';

interface NewJobCardProps {
  job: CollectorJob;
  months: string[];
  /** "1.8 km" from here; '' when either point is unknown. */
  distance: string;
  /** This job's step is out (the spinner). */
  busy: boolean;
  /** Any step is out, here or on another screen — one at a time. */
  disabled?: boolean;
  onAccept: (job: CollectorJob) => void;
  onReject: (job: CollectorJob, reason: string) => void;
}

/**
 * A job the desk gave me, waiting for a yes or no — the portal's NEW card.
 * Saying no asks why first; the job then goes back to every collector.
 */
export const NewJobCard = memo<NewJobCardProps>(function NewJobCard({
  job,
  months,
  distance,
  busy,
  disabled = false,
  onAccept,
  onReject,
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const tests = job?.tests?.length ?? 0;

  return (
    <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.primary }]}>
      <View style={styles.head}>
        <View style={[styles.tag, { backgroundColor: theme.colors.primary }]}>
          <Text style={[styles.tagText, { color: theme.colors.onPrimary }]}>{t('collector.new')}</Text>
        </View>
        <Text style={[styles.meta, styles.flex, { color: muted }]}>
          {[job?.assignedAt ? t('collector.assignedAt', { time: formatRecordTime(job?.assignedAt) }) : '', distance]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <Text style={[styles.who, { color: theme.colors.onSurface }]}>{whoOf(job)}</Text>
      <Text style={[styles.meta, { color: muted }]}>
        {[
          job?.visitDate ? formatLongDate(job?.visitDate, months) : '',
          slotText(job?.slot),
          job?.zoneName,
          t('collector.testCount', { count: tests }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {rejecting ? (
        <CustomInput
          label={t('collector.rejectWhy')}
          value={reason}
          onChangeText={text => setReason(String(text ?? '').slice(0, 300))}
          compact
          style={styles.input}
        />
      ) : null}
      <View style={styles.actions}>
        <CustomButton
          mode="outlined"
          onPress={() => (rejecting ? onReject?.(job, reason.trim()) : setRejecting(true))}
          disabled={busy || disabled || (rejecting && !reason.trim())}
          textColor={theme.colors.error}
          style={[styles.button, { borderColor: theme.colors.error }]}
          labelStyle={styles.buttonLabel}
        >
          {rejecting ? t('collector.confirmReject') : t('collector.reject')}
        </CustomButton>
        {rejecting ? (
          <CustomButton
            mode="text"
            onPress={() => setRejecting(false)}
            disabled={busy || disabled}
            style={styles.button}
            labelStyle={styles.buttonLabel}
          >
            {t('common.back')}
          </CustomButton>
        ) : (
          <CustomButton
            onPress={() => onAccept?.(job)}
            disabled={busy || disabled}
            loading={busy}
            style={styles.button}
            labelStyle={styles.buttonLabel}
          >
            {t('collector.accept')}
          </CustomButton>
        )}
      </View>
    </View>
  );
});

interface OpenJobCardProps {
  job: CollectorJob;
  months: string[];
  distance: string;
  busy: boolean;
  disabled: boolean;
  onClaim: (job: CollectorJob) => void;
}

/** A job nobody has taken yet, in my areas — the first to accept gets it. */
export const OpenJobCard = memo<OpenJobCardProps>(function OpenJobCard({ job, months, distance, busy, disabled, onClaim }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const tests = job?.tests?.length ?? 0;
  return (
    <View style={[styles.card, styles.openCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.outlineVariant }]}>
      <View style={styles.flex}>
        <Text style={[styles.who, { color: theme.colors.onSurface }]}>{whoOf(job)}</Text>
        <Text style={[styles.meta, { color: muted }]}>
          {[
            job?.visitDate ? formatLongDate(job?.visitDate, months) : '',
            slotText(job?.slot),
            job?.zoneName,
            t('collector.testCount', { count: tests }),
            distance,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <CustomButton
        onPress={() => onClaim?.(job)}
        disabled={disabled}
        loading={busy}
        style={styles.button}
        labelStyle={styles.buttonLabel}
      >
        {t('collector.accept')}
      </CustomButton>
    </View>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 12,
    gap: 4,
  },
  openCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tag: {
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  tagText: {
    fontFamily: fontFamilies.bold,
    fontSize: 10.5,
  },
  who: {
    fontFamily: fontFamilies.semibold,
    fontSize: 14.5,
  },
  meta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
  },
  input: {
    marginTop: 6,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
  },
  // A compact 38 dp button (as on the doctor list), so the line beside it keeps its room.
  button: {
    borderRadius: 12,
    marginVertical: 0,
    paddingVertical: 0,
  },
  buttonLabel: {
    fontSize: 13,
    marginVertical: 9,
  },
});
