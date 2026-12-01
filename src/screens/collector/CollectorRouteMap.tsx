import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { CollectorJob, LatLng, RoadRoute, geocodeAddress, roadRoute } from '@app/core';
import { CustomButton, fontFamilies } from '@app/ui';
import LiveMap, { LiveMapPoint } from '../../components/LiveMap';
import { kmBetween } from '../patient/homeCollection/labOrderUi';
import { DetailCard } from '../patient/reports/RecordDetail';
import { COLLECTOR_WARN, openLink } from './CollectorJobRow';
import { whoOf } from './collectorUi';

/**
 * Where an address was found, kept for the session (one Nominatim look-up per order). A miss
 * is asked again after a while: it may only have been the network.
 */
const placed = new Map<string, { hit: LatLng | null; at: number }>();
const MISS_RETRY_MS = 5 * 60_000;
const placedHit = (key: string): LatLng | null | undefined => {
  const entry = placed.get(key);
  if (!entry) return undefined;
  if (!entry.hit && Date.now() - entry.at > MISS_RETRY_MS) return undefined;
  return entry.hit;
};
/** A road route is asked again only after a minute, or once the collector moved ~100 m. */
const ROUTE_FRESH_MS = 60_000;

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/**
 * The home to drive to and the road there, as the portal's job route works it
 * out: the patient's pin, else their address looked up on the map; the road
 * route from here (OSRM), else the straight line with its estimate.
 */
export const useJobRoute = (job: CollectorJob | null, here: LatLng | null) => {
  const pinLat = job?.lat ?? null;
  const pinLng = job?.lng ?? null;
  const pinned: LatLng | null = useMemo(
    () => (pinLat !== null && pinLng !== null ? { lat: pinLat, lng: pinLng } : null),
    [pinLat, pinLng],
  );
  const address = [job?.address, job?.landmark].filter(Boolean).join(', ');
  const placeKey = `${job?.orderId ?? 0}|${address}|${job?.zoneName ?? ''}`;
  const [found, setFound] = useState<LatLng | null>(placedHit(placeKey) ?? null);
  const [road, setRoad] = useState<RoadRoute | null>(null);
  const askedRef = useRef<{ key: string; at: number } | null>(null);

  useEffect(() => {
    let live = true;
    if (pinned || !job?.address) return undefined;
    const known = placedHit(placeKey);
    if (known !== undefined) {
      setFound(known);
      return undefined;
    }
    geocodeAddress(address, job?.zoneName)
      .then(hit => {
        placed.set(placeKey, { hit: hit ?? null, at: Date.now() });
        if (live) setFound(hit ?? null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [placeKey, address, job?.address, job?.zoneName, pinned]);

  const home = pinned ?? found ?? null;
  const routeKey = here && home ? `${round3(here.lat)},${round3(here.lng)}|${home.lat},${home.lng}` : '';
  useEffect(() => {
    let live = true;
    if (!routeKey || !here || !home) return undefined;
    const last = askedRef.current;
    if (last?.key === routeKey && Date.now() - (last?.at ?? 0) < ROUTE_FRESH_MS) return undefined;
    askedRef.current = { key: routeKey, at: Date.now() };
    let answered = false;
    roadRoute(here, home)
      .then(next => {
        answered = true;
        if (live) setRoad(next ?? null);
      })
      .catch(() => {
        answered = true;
      });
    return () => {
      live = false;
      // Torn down before the answer (a re-run, Fast Refresh): the next run asks again.
      if (!answered && askedRef.current?.key === routeKey) askedRef.current = null;
    };
  }, [routeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const straight = here && home ? kmBetween(here.lat, here.lng, home.lat, home.lng) : null;
  const km = road?.km ?? straight;
  const mins = road?.mins ?? (straight !== null ? Math.max(1, Math.round(((straight * 1.4) / 18) * 60)) : null);
  return { home, approximate: !pinned && !!found, road, km, mins };
};

/** The job's route card — the map, how long and how far, and Google Maps. */
export const CollectorRouteMap = memo<{ job: CollectorJob; here: LatLng | null; mapsUrl: string }>(function CollectorRouteMap({
  job,
  here,
  mapsUrl,
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const muted = theme.colors.onSurfaceVariant;
  const [warnInk] = theme.dark ? COLLECTOR_WARN.dark : COLLECTOR_WARN.light;
  const route = useJobRoute(job, here);
  const points: LiveMapPoint[] = [
    ...(here ? [{ lat: here.lat, lng: here.lng, label: t('map.you'), tone: 'emerald' as const, kind: 'collector' as const }] : []),
    ...(route?.home
      ? [{ lat: route.home.lat, lng: route.home.lng, label: whoOf(job), tone: 'brand' as const, kind: 'home' as const }]
      : []),
  ];

  return (
    <DetailCard>
      <View>
        <LiveMap
          points={points}
          line={!!(here && route?.home)}
          route={route?.road?.path ?? null}
          showRecenter={points.length > 0}
          height={280}
        />
        {!here ? (
          <View style={[styles.overlay, { backgroundColor: theme.colors.surface }]}>
            <Text style={[styles.overlayText, { color: muted }]}>{t('collector.waitingLocation')}</Text>
          </View>
        ) : null}
      </View>
      {/* The figures above a full-width button: beside it, "km away · by road" was squeezed onto 2–3 lines. */}
      <View style={styles.foot}>
        {route?.km !== null && route?.km !== undefined ? (
          <View>
            <Text style={[styles.mins, { color: theme.colors.onSurface }]}>
              {t('collector.minutesShort', { count: route?.mins ?? 1 })}
            </Text>
            <Text style={[styles.meta, { color: muted }]}>
              {`${t('collector.kmAway', { km: route.km < 10 ? route.km.toFixed(1) : Math.round(route.km) })}${
                route?.road ? ` · ${t('collector.byRoad')}` : ''
              }`}
            </Text>
            {route?.approximate ? (
              <Text style={[styles.meta, { color: warnInk }]}>{t('collector.approxHome')}</Text>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.meta, { color: muted }]}>
            {route?.home ? t('collector.findingPosition') : t('collector.noPatientPin')}
          </Text>
        )}
        {mapsUrl ? (
          <CustomButton
            mode="contained-tonal"
            icon="google-maps"
            onPress={() => openLink(mapsUrl)}
            buttonColor={theme.colors.primaryContainer}
            textColor={theme.colors.onPrimaryContainer}
            style={styles.mapsButton}
          >
            {t('collector.openGoogleMaps')}
          </CustomButton>
        ) : null}
      </View>
    </DetailCard>
  );
});

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    elevation: 3,
  },
  overlayText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    textAlign: 'center',
  },
  foot: {
    gap: 10,
    marginTop: 12,
  },
  mapsButton: {
    borderRadius: 12,
    marginVertical: 0,
  },
  mins: {
    fontFamily: fontFamilies.bold,
    fontSize: 19,
  },
  meta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
  },
});

export default CollectorRouteMap;
