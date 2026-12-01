import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import QRCode from 'react-native-qrcode-svg';
import { PORTAL_URL } from '@env';
import { CollectorJob, formatTaka } from '@app/core';
import { CustomButton, fontFamilies } from '@app/ui';
import { DetailCard } from '../patient/reports/RecordDetail';
import { COLLECTOR_DONE, COLLECTOR_WARN, openLink } from './CollectorJobRow';
import { whatsappUrl } from './collectorUi';

/** The bill's report page on the portal — what the QR opens; '' when the portal address is not set. */
export const reportPageUrl = (billPublicId: string | null | undefined): string => {
  const base = String(PORTAL_URL ?? '').trim().replace(/\/+$/, '');
  const id = String(billPublicId ?? '').trim();
  return base && id ? `${base}/report/${encodeURIComponent(id)}` : '';
};

interface CollectorInvoiceCardProps {
  job: CollectorJob;
  invoiceUrl: string;
  smsBusy: boolean;
  disabled: boolean;
  onSendSms: () => void;
  onViewPdf: () => void;
}

/**
 * The invoice at the door, as the portal's card: a QR the patient scans for
 * the report page, what was billed, paid and is due, and the invoice to send
 * by SMS, open as a PDF, or send on WhatsApp with the report link.
 */
export const CollectorInvoiceCard = memo<CollectorInvoiceCardProps>(function CollectorInvoiceCard({
  job,
  invoiceUrl,
  smsBusy,
  disabled,
  onSendSms,
  onViewPdf,
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const [doneInk, doneTint] = theme.dark ? COLLECTOR_DONE.dark : COLLECTOR_DONE.light;
  const [warnInk, warnTint] = theme.dark ? COLLECTOR_WARN.dark : COLLECTOR_WARN.light;
  const due = job?.billDue ?? 0;
  const report = reportPageUrl(job?.billPublicId);
  const whatsapp = whatsappUrl(job, invoiceUrl, t, report);

  return (
    <DetailCard>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={[styles.title, { color: theme.colors.onSurface }]}>{`${t('collector.invoice')} ${job?.billCode ?? ''}`}</Text>
          <Text style={[styles.meta, { color: muted }]}>{t('collector.qrHint')}</Text>
        </View>
        <View style={[styles.pill, { backgroundColor: due > 0 ? warnTint : doneTint }]}>
          <Text style={[styles.pillText, { color: due > 0 ? warnInk : doneInk }]}>
            {due > 0 ? `${t('collector.due')} ${formatTaka(due)}` : t('collector.paid')}
          </Text>
        </View>
      </View>
      <View style={styles.body}>
        {report ? (
          <View style={styles.qr} accessible accessibilityLabel={t('collector.qrLabel')}>
            <QRCode value={report} size={128} quietZone={6} backgroundColor="#FFFFFF" color="#000000" />
          </View>
        ) : null}
        <View style={[styles.flex, styles.sums]}>
          {[
            { label: t('collector.total'), value: formatTaka(job?.billTotal ?? 0), color: theme.colors.onSurface },
            { label: t('collector.paid'), value: formatTaka(job?.billPaid ?? 0), color: doneInk },
            { label: t('collector.due'), value: formatTaka(due), color: due > 0 ? warnInk : theme.colors.onSurface },
          ].map(row => (
            <View key={row.label} style={styles.sumRow}>
              <Text style={[styles.meta, { color: muted }]}>{row.label}</Text>
              <Text style={[styles.sum, { color: row.color }]}>{row.value}</Text>
            </View>
          ))}
        </View>
      </View>
      {/* SMS on its own row: three side by side cut their words short on a 360 dp phone. */}
      <View style={styles.buttons}>
        <CustomButton
          mode="contained-tonal"
          icon="message-text-outline"
          onPress={onSendSms}
          loading={smsBusy}
          disabled={disabled}
          buttonColor={theme.colors.primaryContainer}
          textColor={theme.colors.onPrimaryContainer}
          style={styles.wide}
        >
          {smsBusy ? t('collector.sending') : t('collector.sendSms')}
        </CustomButton>
        <View style={styles.row}>
          <CustomButton
            mode="contained-tonal"
            onPress={onViewPdf}
            disabled={!invoiceUrl}
            buttonColor={theme.colors.primaryContainer}
            textColor={theme.colors.onPrimaryContainer}
            style={styles.button}
          >
            PDF
          </CustomButton>
          {whatsapp ? (
            <CustomButton
              mode="contained-tonal"
              onPress={() => openLink(whatsapp)}
              buttonColor={theme.colors.primaryContainer}
              textColor={theme.colors.onPrimaryContainer}
              style={styles.button}
            >
              {t('collector.whatsapp')}
            </CustomButton>
          ) : null}
        </View>
      </View>
    </DetailCard>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  title: {
    fontFamily: fontFamilies.semibold,
    fontSize: 15,
  },
  meta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    marginTop: 1,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  pillText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11.5,
  },
  body: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 12,
  },
  qr: {
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  sums: {
    gap: 6,
  },
  sumRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  sum: {
    fontFamily: fontFamilies.semibold,
    fontSize: 13.5,
  },
  buttons: {
    gap: 8,
    marginTop: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  // The gaps space the buttons: CustomButton's own 8 dp margins would double them.
  wide: {
    borderRadius: 12,
    marginVertical: 0,
  },
  button: {
    flex: 1,
    borderRadius: 12,
    marginVertical: 0,
  },
});

export default CollectorInvoiceCard;
