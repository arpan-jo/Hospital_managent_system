/**
 * The phone's position, made reliable as the portal's `readLocation` makes it:
 * a recent fix if there is one, and when that first try times out or has
 * none, one more with high accuracy and a longer wait. A refusal is reported
 * as such — asking again is pointless.
 *
 * Asked when a person acts (the patient's "Use my location", a collector's
 * step or duty switch): on Android the permission is asked then. Background
 * reads (a collector's on-duty pings, the on-the-way watch) pass
 * `{ ask: false }` and only use a permission already given — a dialog popping
 * up by itself would also pause and resume the app. The native module is loaded lazily, like
 * Firebase: a build without it only goes without the location, never crashes.
 */
import { PermissionsAndroid, Platform } from 'react-native';

export type LocateResult =
  | { ok: true; lat: number; lng: number }
  | { ok: false; reason: 'unsupported' | 'denied' | 'unavailable' };

interface GeoOptions {
  enableHighAccuracy?: boolean;
  maximumAge?: number;
  timeout?: number;
}

interface GeolocationModule {
  getCurrentPosition: (
    success: (position: { coords?: { latitude?: number; longitude?: number } }) => void,
    error?: (error: { code?: number; message?: string }) => void,
    options?: GeoOptions,
  ) => void;
  watchPosition?: (
    success: (position: { coords?: { latitude?: number; longitude?: number } }) => void,
    error?: (error: { code?: number; message?: string }) => void,
    options?: GeoOptions & { distanceFilter?: number; interval?: number; fastestInterval?: number },
  ) => number;
  clearWatch?: (watchId: number) => void;
  setRNConfiguration?: (config: {
    skipPermissionRequests?: boolean;
    locationProvider?: 'playServices' | 'android' | 'auto';
    enableBackgroundLocationUpdates?: boolean;
  }) => void;
}

/** Android gives an app with "approximate" only a new coarse fix at most this often. */
const COARSE_MAX_AGE_MS = 10 * 60_000;

/** How long past a try's own timeout it may go unanswered before it counts as failed. */
const ANSWER_GRACE_MS = 5_000;

/** The W3C code for a refusal, which the module keeps. */
const PERMISSION_DENIED = 1;

let geolocation: GeolocationModule | null | undefined;

const loadGeolocation = (): GeolocationModule | null => {
  if (geolocation === undefined) {
    try {
      const module = require('@react-native-community/geolocation');
      geolocation = (module?.default ?? module) as GeolocationModule;
      if (typeof geolocation?.getCurrentPosition !== 'function') {
        geolocation = null;
      } else if (Platform?.OS === 'android') {
        // The permission is asked here, once. Left to itself the module asks
        // again for precise location on every read, after the patient chose
        // approximate — a second dialog on the same tap.
        geolocation?.setRNConfiguration?.({
          skipPermissionRequests: true,
          locationProvider: 'auto',
          enableBackgroundLocationUpdates: false,
        });
      }
    } catch (error: any) {
      console.log('geolocation unavailable ==>', error?.message);
      geolocation = null;
    }
  }
  return geolocation ?? null;
};

/** Android asks at run time; either precise or approximate will do. `ask: false` only looks. */
const askPermission = async (ask = true): Promise<boolean> => {
  if (Platform?.OS !== 'android') return true;
  try {
    const fine = PermissionsAndroid?.PERMISSIONS?.ACCESS_FINE_LOCATION;
    const coarse = PermissionsAndroid?.PERMISSIONS?.ACCESS_COARSE_LOCATION;
    if (!fine || !coarse) return false;
    // Already allowed, precise or approximate: no dialog.
    if ((await PermissionsAndroid.check(coarse)) || (await PermissionsAndroid.check(fine))) return true;
    if (!ask) return false;
    const answers = await PermissionsAndroid.requestMultiple([fine, coarse]);
    const granted = PermissionsAndroid?.RESULTS?.GRANTED ?? 'granted';
    return answers?.[fine] === granted || answers?.[coarse] === granted;
  } catch (error: any) {
    console.log('location permission error ==>', error?.message);
    return false;
  }
};

/** Whether precise (fine) location is allowed — always so off Android, where the system decides. */
const hasPreciseLocation = async (): Promise<boolean> => {
  if (Platform?.OS !== 'android') return true;
  try {
    const fine = PermissionsAndroid?.PERMISSIONS?.ACCESS_FINE_LOCATION;
    return !!fine && (await PermissionsAndroid.check(fine));
  } catch (error: any) {
    console.log('location permission check error ==>', error?.message);
    return false;
  }
};

/**
 * One read. The module can stay silent (it reports a missing permission as an
 * event, not through the error callback), so a read that is not answered in
 * time counts as a timeout rather than waiting for ever.
 */
const ask = (module: GeolocationModule, options: GeoOptions) =>
  new Promise<{ lat: number; lng: number }>((resolve, reject) => {
    const timer = setTimeout(() => reject({ code: 3 }), (options?.timeout ?? 10_000) + ANSWER_GRACE_MS);
    const done = (fn: () => void) => {
      clearTimeout(timer);
      fn();
    };
    try {
      module.getCurrentPosition(
        position => {
          const lat = Number(position?.coords?.latitude);
          const lng = Number(position?.coords?.longitude);
          done(() => (Number.isFinite(lat) && Number.isFinite(lng) ? resolve({ lat, lng }) : reject({ code: 2 })));
        },
        error => done(() => reject(error ?? {})),
        options,
      );
    } catch (error) {
      done(() => reject(error ?? {}));
    }
  });

/** Rounded as the portal rounds it: six places, about ten centimetres. */
const round6 = (value: number): number => Number(value.toFixed(6));

/**
 * @param retry false = one quick try only.
 * @param options.ask false = never show the permission dialog (background reads).
 */
export const readLocation = async (retry = true, options: { ask?: boolean } = {}): Promise<LocateResult> => {
  const module = loadGeolocation();
  if (!module) return { ok: false, reason: 'unsupported' };
  if (!(await askPermission(options?.ask ?? true))) return { ok: false, reason: 'denied' };

  // The portal's two tries: a recent fix, then a precise one. With "approximate" only, Android has
  // no GPS for the app and hands out the same coarse fix for up to 10 minutes (the module waits in
  // vain for a newer one), so a coarse fix up to that old is taken instead.
  const precise = await hasPreciseLocation();
  const tries: GeoOptions[] = [
    { enableHighAccuracy: false, maximumAge: precise ? 2 * 60_000 : COARSE_MAX_AGE_MS, timeout: 10_000 },
    ...(retry
      ? [
          precise
            ? { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 }
            : { enableHighAccuracy: false, maximumAge: COARSE_MAX_AGE_MS, timeout: 15_000 },
        ]
      : []),
  ];
  for (const options of tries) {
    try {
      const { lat, lng } = await ask(module, options);
      return { ok: true, lat: round6(lat), lng: round6(lng) };
    } catch (error: any) {
      if (error?.code === PERMISSION_DENIED) return { ok: false, reason: 'denied' };
    }
  }
  return { ok: false, reason: 'unavailable' };
};

/**
 * Follows the phone while a collector is on the way, as the portal's
 * high-accuracy watch does: each new fix, rounded as above. Asks the
 * permission first; answers the way to stop (a no-op when it could not start).
 */
export const watchLocation = async (
  onFix: (here: { lat: number; lng: number }) => void,
  options: { ask?: boolean } = {},
): Promise<() => void> => {
  const module = loadGeolocation();
  if (!module?.watchPosition || !(await askPermission(options?.ask ?? true))) return () => {};
  // Android's high accuracy is GPS, which needs precise location: with "approximate" only the
  // module finds no provider and sends nothing. Then the network provider follows the phone.
  const precise = await hasPreciseLocation();
  try {
    const watchId = module.watchPosition(
      position => {
        const lat = Number(position?.coords?.latitude);
        const lng = Number(position?.coords?.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lng)) onFix?.({ lat: round6(lat), lng: round6(lng) });
      },
      error => console.log('watchLocation error ==>', error?.message),
      // No distance filter, as on the portal: a collector standing in traffic still reports.
      { enableHighAccuracy: precise, maximumAge: 5_000, timeout: 15_000, distanceFilter: 0 },
    );
    return () => {
      try {
        module?.clearWatch?.(watchId);
      } catch {
        // already stopped
      }
    };
  } catch (error: any) {
    console.log('watchLocation start error ==>', error?.message);
    return () => {};
  }
};
