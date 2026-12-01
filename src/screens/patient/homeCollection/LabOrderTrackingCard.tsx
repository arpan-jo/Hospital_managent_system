import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { LabOrder } from '@app/core';
import { fontFamilies } from '@app/ui';
import LiveMap, { LiveMapPoint } from '../../../components/LiveMap';
import { DetailCard } from '../reports/RecordDetail';
import { DONE } from './LabOrderCard';
import { trackView } from './labOrderUi';
import { useLabOrderTrack } from './useLabOrderTrack';

/**
 * The collector on the way, as the portal's tracking panel shows it: the map
 * (the collector's vehicle, the patient's home, a line between them), the
 * arrival estimate, how far, how fresh the position is, and whether the phone
 * still reports. Nothing until the first answer comes.
 */
export const LabOrderTrackingCard = memo<{ order: LabOrder }>(function LabOrderTrackingCard({ order }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const { track, now } = useLabOrderTrack(order?.orderId ?? 0, true);
  if (!track) return null;

  const view = trackView(track, now);
  const [liveInk, liveTint] = theme.dark ? DONE.dark : DONE.light;
  const lostInk = theme.dark ? '#F5C26B' : '#8A5A00';
  const lostTint = theme.dark ? '#3A2E14' : '#FEF3E0';

  if (view?.waiting) {
    return (
      <DetailCard>
        <View style={styles.row}>
          <View style={[styles.pulse, { backgroundColor: theme.colors.primary }]} />
          <Text style={[styles.hint, styles.flex, { color: muted }]}>{t('homeCollection.trackWaiting')}</Text>
        </View>
      </DetailCard>
    );
  }

  const points: LiveMapPoint[] = [
    {
      lat: track?.collectorLat ?? 0,
      lng: track?.collectorLng ?? 0,
      label: track?.collectorName || t('homeCollection.collector'),
      tone: 'emerald',
      kind: 'collector',
    },
    ...(view?.hasHome
      ? [{ lat: track?.patientLat ?? 0, lng: track?.patientLng ?? 0, label: t('map.you'), tone: 'brand' as const, kind: 'home' as const }]
      : []),
  ];
  const eta = track?.etaMinutes ?? null;
  const km = track?.distanceKm ?? null;
  const seen =
    view?.seenMinutes === null || view?.seenMinutes === undefined
      ? ''
      : view.seenMinutes < 1
        ? t('homeCollection.trackJustNow')
        : t('homeCollection.trackMinAgo', { count: view.seenMinutes });
  const hint = [
    view?.stale ? t('homeCollection.trackStaleHint') : !view?.hasHome ? t('homeCollection.trackNoHomeHint') : '',
    (view?.stale || !view?.hasHome) && eta !== null ? t('homeCollection.trackEtaHint') : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <DetailCard>
      <LiveMap points={points} line={!!view?.hasHome} showRecenter height={280} style={styles.map} />
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: liveTint }]}>
          <Icon name="motorbike" size={22} color={liveInk} />
        </View>
        <View style={styles.flex}>
          <Text style={[styles.headline, { color: theme.colors.onSurface }]}>
            {eta !== null ? t('homeCollection.trackEta', { count: eta }) : t('homeCollection.status.onTheWay')}
          </Text>
          <Text style={[styles.meta, { color: muted }]}>
            {[km !== null ? t('homeCollection.trackAway', { km }) : '', seen].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <View style={[styles.badge, { backgroundColor: view?.stale ? lostTint : liveTint }]}>
          <View style={[styles.dot, { backgroundColor: view?.stale ? lostInk : liveInk }]} />
          <Text style={[styles.badgeText, { color: view?.stale ? lostInk : liveInk }]}>
            {view?.stale ? t('homeCollection.trackLost') : t('homeCollection.trackLive')}
          </Text>
        </View>
      </View>
      {hint ? (
        <Text style={[styles.hint, styles.hintBlock, { color: muted, borderTopColor: theme.colors.outlineVariant }]}>
          {hint}
        </Text>
      ) : null}
    </DetailCard>
  );
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  map: {
    marginBottom: 12,
  },
  pulse: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: {
    fontFamily: fontFamilies.bold,
    fontSize: 17,
  },
  meta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    marginTop: 2,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  badgeText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11.5,
  },
  hint: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
  },
  hintBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 10,
    paddingTop: 8,
  },
});

export default LabOrderTrackingCard;
