/**
 * Coordinates → an address for the booking's address box, from OpenStreetMap's
 * Nominatim — the same public server and the same wording as the portal. A
 * plain fetch: a third-party host, not our API (no token, no encryption).
 *
 * Nominatim's policy asks every app to say who it is (a stock User-Agent is
 * refused) and to keep to light use: it is asked only when the patient taps
 * "Use my location". Only the coordinates go; nothing about the patient.
 */
export const GEOCODE_URL = 'https://nominatim.openstreetmap.org';

/** Who is asking, as the policy wants it: the app, not the person. */
const USER_AGENT = 'AkijMediplex-PatientApp (com.ibos.hms)';
const GEOCODE_TIMEOUT_MS = 10_000;

export interface ReverseHit {
  name?: string | null;
  address?: Record<string, string | undefined> | null;
}

export interface PostalAddress {
  /** "House 12, Road 7, Mirpur 10, Dhaka-1216". */
  address: string;
  /** The named building or shop at the point — a good landmark; null when none. */
  place: string | null;
}

/** The portal's way of writing a Nominatim answer as an address here; null when it knows nothing. */
export const toPostalAddress = (hit?: ReverseHit | null): PostalAddress | null => {
  const a = hit?.address ?? {};
  const street = [a?.house_number ? `House ${a?.house_number}` : '', a?.road ?? ''].filter(Boolean).join(', ');
  const area = a?.neighbourhood ?? a?.quarter ?? a?.suburb ?? a?.residential;
  const town = a?.city ?? a?.town ?? a?.state_district;
  // "Dhaka-1216", the way addresses are written here.
  const city = [
    a?.city_district && a?.city_district !== area ? a?.city_district : null,
    town && a?.postcode ? `${town}-${a?.postcode}` : town ?? a?.postcode,
  ];
  const parts = [street, area, ...city].filter(
    (part, index, all): part is string => !!part && all.indexOf(part) === index,
  );
  if (!parts.length) return null;
  const name = String(hit?.name ?? '').trim();
  const place = name && !parts.some(part => part.includes(name)) ? name : null;
  return { address: parts.join(', '), place };
};

/** The address at these coordinates; null when Nominatim knows none or cannot be reached. */
export const reverseGeocode = async (lat: number, lng: number): Promise<PostalAddress | null> => {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort?.(), GEOCODE_TIMEOUT_MS);
  try {
    const url = `${GEOCODE_URL}/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`;
    const response = await fetch(url, {
      headers: { 'Accept-Language': 'en', 'User-Agent': USER_AGENT },
      signal: controller?.signal,
    });
    if (!response?.ok) return null;
    return toPostalAddress((await response.json()) as ReverseHit);
  } catch (error: any) {
    console.log('reverseGeocode error ==>', error?.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
};

/** The public OSRM router the portal uses for the collector's road route. */
export const ROUTING_URL = 'https://router.project-osrm.org';

export interface LatLng {
  lat: number;
  lng: number;
}

/** One Nominatim / OSRM request with the app named and a time limit; null on any failure. */
const fetchJson = async (url: string): Promise<any | null> => {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort?.(), GEOCODE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { 'Accept-Language': 'en', 'User-Agent': USER_AGENT },
      signal: controller?.signal,
    });
    return response?.ok ? await response.json() : null;
  } catch (error: any) {
    console.log('map service error ==>', error?.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const lookup = async (query: string): Promise<LatLng | null> => {
  const hits = await fetchJson(
    `${GEOCODE_URL}/search?format=jsonv2&limit=1&countrycodes=bd&q=${encodeURIComponent(query)}`,
  );
  const hit = Array.isArray(hits) ? hits?.[0] : null;
  const lat = Number(hit?.lat);
  const lng = Number(hit?.lon);
  return Number.isFinite(lat) && Number.isFinite(lng) && hit ? { lat, lng } : null;
};

/** The ever shorter forms the portal tries: whole, without the house number, each area part, the zone — each in the city. */
export const addressCandidates = (address: string, zone?: string | null, city = 'Dhaka'): string[] => {
  const parts = String(address ?? '')
    .split(',')
    .map(part => part.trim())
    .filter(part => part && !/^dhaka[-\s]?\d*$/i.test(part));
  const noNumber = parts
    .map((part, index) => (index === 0 ? part.replace(/^[\d/\-\s,#]+/, '').trim() : part))
    .filter(Boolean);
  return [
    [...parts, city].join(', '),
    [...noNumber, city].join(', '),
    ...parts.slice(1).map(part => `${part}, ${city}`),
    ...(zone ? [`${zone}, ${city}`] : []),
  ].filter((query, index, all) => all.indexOf(query) === index);
};

/**
 * The best match for a Bangladesh address, as the portal finds it — trying
 * ever shorter forms, one request a second (Nominatim's policy), so a house
 * number the map does not know does not lose the whole street.
 */
export const geocodeAddress = async (
  address: string,
  zone?: string | null,
  city = 'Dhaka',
  wait: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
): Promise<LatLng | null> => {
  const candidates = addressCandidates(address, zone, city);
  for (let index = 0; index < candidates.length; index += 1) {
    if (index > 0) await wait(1100);
    const hit = await lookup(candidates[index] ?? '');
    if (hit) return hit;
  }
  return null;
};

export interface RoadRoute {
  /** [lat, lng] pairs along the roads. */
  path: [number, number][];
  km: number;
  mins: number;
}

/** The driving route between two points, as the portal asks OSRM for it; null when there is none. */
export const roadRoute = async (from: LatLng | null | undefined, to: LatLng | null | undefined): Promise<RoadRoute | null> => {
  if (!from || !to || ![from.lat, from.lng, to.lat, to.lng].every(Number.isFinite)) return null;
  const data = await fetchJson(
    `${ROUTING_URL}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`,
  );
  const route = data?.routes?.[0];
  const coordinates: any[] = Array.isArray(route?.geometry?.coordinates) ? route.geometry.coordinates : [];
  if (!route || !coordinates.length) return null;
  return {
    path: coordinates
      .map(point => [Number(point?.[1]), Number(point?.[0])] as [number, number])
      .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng)),
    km: (Number(route?.distance) || 0) / 1000,
    mins: Math.max(1, Math.round((Number(route?.duration) || 0) / 60)),
  };
};
