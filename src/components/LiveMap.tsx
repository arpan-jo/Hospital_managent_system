/**
 * A small map of a few labelled points that follows them as they move — the
 * portal's LiveMap, drawn natively: Google Maps on Android (MAPS_API_KEY in
 * .env, read by android/app/build.gradle), Apple Maps on iOS. A moving marker
 * glides to its new place; with `line`, a dashed straight line (or the road
 * route when there is one) joins the first two points. The points are framed
 * once, again when one comes or goes, and on `recenterKey`; otherwise the
 * person's own pan and zoom is left alone.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PixelRatio, Platform, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import MapView, { LatLng, Marker, Polyline, Region } from 'react-native-maps';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { fontFamilies } from '@app/ui';

export interface LiveMapPoint {
  lat: number;
  lng: number;
  label: string;
  tone: 'brand' | 'emerald';
  /** collector = the moving vehicle; home = the patient's house; none = a plain dot. */
  kind?: 'collector' | 'home';
  /** Keeps two points with the same label apart (an order id); the kind and label otherwise. */
  id?: string | number;
}

interface LiveMapProps {
  points: LiveMapPoint[];
  /** Join the first two points: the road `route` when given, else a dashed straight line. */
  line?: boolean;
  /** [lat, lng] pairs along the roads. */
  route?: [number, number][] | null;
  /** Change it to frame every point again. */
  recenterKey?: number;
  /** Shows the "show both" button that frames every point again. */
  showRecenter?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

type SafePoint = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  tone: 'brand' | 'emerald';
  kind: 'collector' | 'home' | null;
};

const DHAKA: Region = { latitude: 23.8103, longitude: 90.4125, latitudeDelta: 0.15, longitudeDelta: 0.15 };
/** About street level (Leaflet zoom 15), for one point. */
const ONE_POINT_DELTA = 0.008;
/** Points closer than this (degrees, about 400 m) are centred, not fitted: a fit would zoom in too far. */
const CLOSE_SPAN = 0.004;
const GLIDE_MS = 1200;
const PIN = 30;
const DOT = 18;
const LABEL_HEIGHT = 22;
const LABEL_GAP = 4;
const EDGE = { top: 64, right: 48, bottom: 48, left: 48 };
// Android draws dashes in pixels, iOS in points.
const DASH = Platform.OS === 'android' ? [6, 8].map(n => Math.round(n * PixelRatio.get())) : [6, 8];

const toLatLng = (point: { lat: number; lng: number }): LatLng => ({ latitude: point.lat, longitude: point.lng });

/** The shown coordinate, easing to (lat, lng) over GLIDE_MS whenever they change. */
function useGlide(lat: number, lng: number): LatLng {
  const [shown, setShown] = useState<LatLng>({ latitude: lat, longitude: lng });
  const shownRef = useRef(shown);

  useEffect(() => {
    const from = shownRef.current;
    if (from.latitude === lat && from.longitude === lng) return;
    const start = Date.now();
    let frame = 0;
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / GLIDE_MS);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const next = {
        latitude: from.latitude + (lat - from.latitude) * e,
        longitude: from.longitude + (lng - from.longitude) * e,
      };
      shownRef.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [lat, lng]);

  return shown;
}

const LiveMarker = memo(function LiveMarkerView({ point, color }: { point: SafePoint; color: string }) {
  const coordinate = useGlide(point.lat, point.lng);
  // Android draws a custom marker once as a picture: let it redraw until the icon font and label are in.
  const [tracksViewChanges, setTracksViewChanges] = useState(true);
  useEffect(() => {
    setTracksViewChanges(true);
    const timer = setTimeout(() => setTracksViewChanges(false), 800);
    return () => clearTimeout(timer);
  }, [point.label, point.kind, color]);

  const size = point.kind ? PIN : DOT;
  const hasLabel = point.label.length > 0;
  const above = hasLabel ? LABEL_HEIGHT + LABEL_GAP : 0;
  // The pin's centre sits on the coordinate.
  const anchor = { x: 0.5, y: (above + size / 2) / (above + size) };

  return (
    <Marker
      coordinate={coordinate}
      anchor={anchor}
      // Apple Maps ignores the anchor and centres the whole view: lift it so the pin, not the label, sits there.
      centerOffset={{ x: 0, y: -above / 2 }}
      tracksViewChanges={tracksViewChanges}
      tappable={false}
      zIndex={point.kind === 'collector' ? 2 : 1}
    >
      <View style={styles.marker}>
        {hasLabel ? (
          <View style={styles.label}>
            <Text numberOfLines={1} style={styles.labelText}>
              {point.label}
            </Text>
          </View>
        ) : null}
        <View style={[point.kind ? styles.pin : styles.dot, { backgroundColor: color }]}>
          {point.kind ? (
            <Icon name={point.kind === 'collector' ? 'truck-outline' : 'home-outline'} size={16} color="#FFFFFF" />
          ) : null}
        </View>
      </View>
    </Marker>
  );
});

export const LiveMap = memo<LiveMapProps>(function LiveMapView({
  points,
  line,
  route,
  recenterKey,
  showRecenter,
  height = 260,
  style,
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const mapRef = useRef<MapView>(null);
  // The map follows the app's theme, not the phone's. Android reads the scheme only when the
  // map is made, so a theme change makes a new map (the `key` below); "ready" belongs to one map,
  // so nothing is framed on the new one before it is up.
  const scheme = theme.dark ? 'dark' : 'light';
  const [readyScheme, setReadyScheme] = useState<'dark' | 'light' | null>(null);
  const ready = readyScheme === scheme;
  const [base, setBase] = useState<'map' | 'satellite'>('map');
  const brand = theme.colors.primary;
  const emerald = theme.dark ? '#34D399' : '#059669';

  // Only real numbers reach the map.
  const safePoints = useMemo<SafePoint[]>(
    () =>
      (points ?? [])
        .filter(point => Number.isFinite(point?.lat) && Number.isFinite(point?.lng))
        .map(point => {
          const label = String(point?.label ?? '');
          const kind = point?.kind ?? null;
          return {
            id: point?.id !== undefined && point?.id !== null ? `id:${point.id}` : `${kind ?? 'dot'}:${label}`,
            lat: point.lat,
            lng: point.lng,
            label,
            tone: point?.tone === 'emerald' ? 'emerald' : 'brand',
            kind,
          };
        }),
    [points],
  );
  const safeRoute = useMemo<LatLng[]>(
    () =>
      (route ?? [])
        .filter(pair => Number.isFinite(pair?.[0]) && Number.isFinite(pair?.[1]))
        .map(pair => ({ latitude: pair[0], longitude: pair[1] })),
    [route],
  );

  // Opens on the first point when there is one, so the first framing is not a jump across Dhaka.
  const [initialRegion] = useState<Region>(() => {
    const first = safePoints[0];
    return first
      ? { ...toLatLng(first), latitudeDelta: ONE_POINT_DELTA, longitudeDelta: ONE_POINT_DELTA }
      : DHAKA;
  });

  const pointsRef = useRef(safePoints);
  pointsRef.current = safePoints;

  const frame = useCallback(() => {
    const map = mapRef.current;
    const pts = pointsRef.current;
    if (!map || pts.length === 0) return;
    const lats = pts.map(point => point.lat);
    const lngs = pts.map(point => point.lng);
    const span = Math.max(Math.max(...lats) - Math.min(...lats), Math.max(...lngs) - Math.min(...lngs));
    if (pts.length === 1 || span < CLOSE_SPAN) {
      const middle = {
        latitude: (Math.max(...lats) + Math.min(...lats)) / 2,
        longitude: (Math.max(...lngs) + Math.min(...lngs)) / 2,
      };
      // Two close points: room around both (no padding is added here), the labels above them included.
      const delta = pts.length === 1 ? ONE_POINT_DELTA : Math.max(ONE_POINT_DELTA / 2, span * 2.5);
      map.animateToRegion({ ...middle, latitudeDelta: delta, longitudeDelta: delta }, 400);
      return;
    }
    map.fitToCoordinates(pts.map(toLatLng), { edgePadding: EDGE, animated: true });
  }, []);

  // Framed once a map is up, and again whenever a point comes or goes.
  const framed = useRef('');
  useEffect(() => {
    const key = `${scheme}:${safePoints.length}`;
    if (!ready || safePoints.length === 0 || framed.current === key) return;
    framed.current = key;
    frame();
  }, [ready, scheme, safePoints, frame]);

  useEffect(() => {
    if (ready && recenterKey !== undefined) frame();
  }, [ready, recenterKey, frame]);

  const zoomBy = useCallback(async (step: number) => {
    const map = mapRef.current;
    const camera = await map?.getCamera().catch(() => null);
    if (!map || !camera) return;
    if (camera.zoom != null) {
      map.animateCamera({ zoom: camera.zoom + step }, { duration: 250 });
    } else if (camera.altitude != null) {
      // Apple Maps: no zoom level, a camera height instead.
      map.animateCamera({ altitude: camera.altitude * (step > 0 ? 0.5 : 2) }, { duration: 250 });
    }
  }, []);

  const colorOf = (point: SafePoint) => {
    if (point.kind === 'collector') return emerald;
    if (point.kind === 'home') return brand;
    return point.tone === 'emerald' ? emerald : brand;
  };

  const ends = safePoints.slice(0, 2).map(toLatLng);
  const road = safeRoute.length > 1;

  return (
    <View style={[styles.box, { height, backgroundColor: theme.colors.surfaceVariant }, style]}>
      <MapView
        key={scheme}
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion}
        userInterfaceStyle={scheme}
        mapType={base === 'satellite' ? 'hybrid' : 'standard'}
        onMapReady={() => setReadyScheme(scheme)}
        loadingEnabled
        loadingBackgroundColor={theme.colors.surfaceVariant}
        loadingIndicatorColor={brand}
        toolbarEnabled={false}
        moveOnMarkerPress={false}
        rotateEnabled={false}
        pitchEnabled={false}
        showsCompass={false}
        showsIndoors={false}
      >
        {line && road ? (
          <Polyline coordinates={safeRoute} strokeColor={brand} strokeWidth={5} lineCap="round" lineJoin="round" />
        ) : null}
        {line && !road && ends.length === 2 ? (
          <Polyline coordinates={ends} strokeColor={brand} strokeWidth={3} lineDashPattern={DASH} />
        ) : null}
        {safePoints.map(point => (
          <LiveMarker key={point.id} point={point} color={colorOf(point)} />
        ))}
      </MapView>

      <View style={styles.zoom}>
        {([1, -1] as const).map(step => (
          <Pressable
            key={step}
            onPress={() => zoomBy(step)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={t(step > 0 ? 'map.zoomIn' : 'map.zoomOut')}
            style={[styles.zoomButton, { backgroundColor: theme.colors.surface }]}
          >
            <Icon name={step > 0 ? 'plus' : 'minus'} size={20} color={theme.colors.onSurface} />
          </Pressable>
        ))}
      </View>

      <View style={[styles.baseToggle, { backgroundColor: theme.colors.surface }]}>
        {(['map', 'satellite'] as const).map(kind => {
          const active = base === kind;
          return (
            <Pressable
              key={kind}
              onPress={() => setBase(kind)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.baseButton, active && { backgroundColor: theme.colors.primaryContainer }]}
            >
              <Text style={[styles.baseText, { color: active ? theme.colors.primary : theme.colors.onSurfaceVariant }]}>
                {t(kind === 'map' ? 'map.map' : 'map.satellite')}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {showRecenter ? (
        <Pressable
          onPress={frame}
          accessibilityRole="button"
          accessibilityLabel={t('map.showBoth')}
          style={[styles.recenter, { backgroundColor: theme.colors.surface }]}
        >
          <Icon name="crosshairs-gps" size={20} color={theme.colors.onSurface} />
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  box: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
  },
  marker: {
    alignItems: 'center',
  },
  // White on the light and the dark map alike.
  label: {
    height: LABEL_HEIGHT,
    maxWidth: 160,
    marginBottom: LABEL_GAP,
    paddingHorizontal: 8,
    borderRadius: 6,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.25)',
  },
  labelText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 12,
    color: '#111827',
  },
  pin: {
    width: PIN,
    height: PIN,
    borderRadius: PIN / 2,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  zoom: {
    position: 'absolute',
    top: 10,
    right: 10,
    gap: 8,
  },
  zoomButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  baseToggle: {
    position: 'absolute',
    left: 10,
    bottom: 34,
    flexDirection: 'row',
    borderRadius: 8,
    padding: 2,
    elevation: 3,
  },
  baseButton: {
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  baseText: {
    fontFamily: fontFamilies.semibold,
    fontSize: 11.5,
  },
  recenter: {
    position: 'absolute',
    right: 10,
    bottom: 34,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
});

export default LiveMap;
