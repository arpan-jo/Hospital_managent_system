/** How Home Collection reads on screen — the list, an order, and the booking. */
import {
  HomeCollectionZone,
  LabOrder,
  LabOrderEvent,
  LabOrderStepKey,
  LabOrderTrack,
  LabTestItem,
  to12Hour,
  toISODate,
} from '@app/core';

/**
 * The portal's three visit windows. The value is what the backend stores and
 * the hospital reads, so it is sent exactly as the portal sends it.
 */
export const LAB_ORDER_SLOTS = [
  { value: '08:00-11:00', labelKey: 'homeCollection.slot.morning', hintKey: 'homeCollection.slot.morningHint', icon: 'weather-sunset-up' },
  { value: '12:00-15:00', labelKey: 'homeCollection.slot.afternoon', hintKey: 'homeCollection.slot.afternoonHint', icon: 'weather-sunny' },
  { value: '16:00-19:00', labelKey: 'homeCollection.slot.evening', hintKey: 'homeCollection.slot.eveningHint', icon: 'weather-sunset-down' },
] as const;

/** A status in the patient's words, as the portal puts it: no hospital confirmation, a collector accepts. */
export const STATUS_LABEL_KEY: Record<string, string> = {
  requested: 'homeCollection.status.findingCollector',
  confirmed: 'homeCollection.status.findingCollector',
  assigned: 'homeCollection.status.assigned',
  on_the_way: 'homeCollection.status.onTheWay',
  collected: 'homeCollection.status.collected',
  in_lab: 'homeCollection.status.inLab',
  report_ready: 'homeCollection.status.reportReady',
  completed: 'homeCollection.status.completed',
  cancelled: 'homeCollection.status.cancelled',
};

/** Each step of the order's line, by name. */
export const STEP_LABEL_KEY: Record<LabOrderStepKey, string> = {
  placed: 'homeCollection.step.placed',
  assigned: 'homeCollection.status.assigned',
  on_the_way: 'homeCollection.status.onTheWay',
  arrived: 'homeCollection.status.arrived',
  collected: 'homeCollection.status.collected',
  in_lab: 'homeCollection.status.inLab',
  report_ready: 'homeCollection.status.reportReady',
};

/** Where the order stands: on the way reads "arrived" once the collector is at the door; an unknown status as sent. */
export const statusLabel = (order: LabOrder | null | undefined, t: (key: string) => string): string => {
  if (order?.status === 'on_the_way' && order?.arrivedAt) return t('homeCollection.status.arrived');
  const key = STATUS_LABEL_KEY[order?.status ?? ''];
  return key ? t(key) : order?.status ?? '';
};

/**
 * "Morning (8–11 AM)" for a fixed window; "9:00 AM – 10:00 AM" for a booked
 * slot (stored "09:00-10:00"); anything else as sent — the portal's rule.
 */
export const slotLabel = (value: string | null | undefined, t: (key: string) => string): string => {
  if (!value) return '';
  const slot = LAB_ORDER_SLOTS.find(item => item?.value === value);
  if (slot) return `${t(slot?.labelKey ?? '')} (${t(slot?.hintKey ?? '')})`;
  const match = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(value);
  return match ? `${to12Hour(match[1])} – ${to12Hour(match[2])}` : value;
};

/** "HC-2611-000123", or "#123" on an older order — the portal's order number. */
export const orderNumber = (order: LabOrder | null | undefined): string =>
  order?.orderCode || (order?.orderId ? `#${order?.orderId}` : '');

/** Where the collector goes, as the portal writes it: address, landmark, zone. */
export const orderAddress = (order: LabOrder | null | undefined): string =>
  [order?.address, order?.landmark, order?.zoneName].filter(Boolean).join(', ');

/** The days an order can move to — today and the four after it, as the portal offers. */
export const RESCHEDULE_DAY_COUNT = 5;

export const rescheduleDays = (now = new Date()): string[] =>
  Array.from({ length: RESCHEDULE_DAY_COUNT }, (_, index) =>
    toISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + index)),
  );

/** The server's reasons a slot cannot be booked, in the app's words; another is shown as sent. */
export const SLOT_REASON_KEY: Record<string, string> = {
  Full: 'homeCollection.slotReason.full',
  'Booking closed': 'homeCollection.slotReason.bookingClosed',
  'Not offered on this day': 'homeCollection.slotReason.notOffered',
  Unavailable: 'homeCollection.slotReason.unavailable',
  Closed: 'homeCollection.slotReason.closed',
};

export const slotReason = (reason: string | null | undefined, t: (key: string) => string): string => {
  const text = String(reason ?? '').trim();
  if (!text) return t(SLOT_REASON_KEY.Unavailable);
  return SLOT_REASON_KEY[text] ? t(SLOT_REASON_KEY[text]) : text;
};

/**
 * A server time in Bangladesh wall-clock (no zone) as a real instant, so a
 * phone in another zone still counts the minutes right. One with its own zone
 * is read as it is.
 */
export const bdInstant = (value: string | null | undefined): number => {
  // .NET writes up to seven fraction digits; three are all a Date needs, whatever the engine.
  const text = String(value ?? '')
    .trim()
    .replace(/(\.\d{3})\d+/, '$1');
  if (!text) return NaN;
  const zoned = /(Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text}+06:00`;
  return new Date(zoned).getTime();
};

/** The collector's phone counts as lost after this many minutes without a report — the portal's line. */
export const TRACK_STALE_MINUTES = 3;

/** What the tracking card shows, from one Track answer — the portal's rules. */
export const trackView = (track: LabOrderTrack | null | undefined, now = Date.now()) => {
  const located = !!track?.live && track?.collectorLat !== null && track?.collectorLng !== null;
  const seen = bdInstant(track?.seenAt);
  const seenMinutes = Number.isNaN(seen) ? null : Math.max(0, Math.floor((now - seen) / 60_000));
  return {
    /** On the way, but no position yet. */
    waiting: !located,
    seenMinutes,
    stale: seenMinutes !== null && seenMinutes >= TRACK_STALE_MINUTES,
    hasHome: track?.patientLat !== null && track?.patientLat !== undefined && track?.patientLng !== null && track?.patientLng !== undefined,
  };
};

/** The tests an order is for, as the portal names it: the first two, then "+N". Instruments are not tests. */
export const orderTitle = (order: LabOrder | null | undefined): string => {
  const names = (order?.items ?? [])
    .filter(item => item?.kind !== 'instrument')
    .map(item => item?.itemName)
    .filter(Boolean);
  if (!names.length) return '';
  return `${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}`;
};

/**
 * The entries the portal lists besides the steps. Only these, and never their
 * note: the backend sends every entry with the staff's own wording (cash
 * deposits, a collector's reject reason, why the OTP was skipped).
 */
export const ACTIVITY_LABEL_KEY: Record<string, string> = {
  bill: 'homeCollection.event.bill',
  rescheduled: 'homeCollection.event.rescheduled',
  rated: 'homeCollection.event.rated',
  handover: 'homeCollection.event.handover',
};

/** The order's activity the patient sees, oldest first as the backend sends it. */
export const activityEvents = (order: LabOrder | null | undefined): LabOrderEvent[] =>
  (order?.events ?? []).filter(event => !!ACTIVITY_LABEL_KEY[event?.eventType ?? '']);


/** Tests the booking asks for at a time, as the portal pages its list. */
export const BOOKING_TEST_PAGE = 20;

/**
 * The longest each field may be — what the backend's columns hold (the portal
 * caps only some of them); longer would fail on the server with no reason given.
 */
// The phone box holds what people paste ("+880 1712-345 678"): the column is 30; the 11 digits are sent.
export const BOOKING_LIMITS = { address: 500, landmark: 200, phone: 30, coupon: 50, note: 1000 } as const;

export const ADDRESS_LABELS = ['home', 'office', 'other'] as const;
export type AddressLabel = (typeof ADDRESS_LABELS)[number];

/**
 * The last page of the test list, as the portal decides it: a short page, or a
 * page with nothing new (an older backend ignores skip and take and would send
 * the same rows for ever).
 */
export const isLastTestPage = (page: LabTestItem[] | null | undefined, seenIds: Set<number>, isFirst: boolean): boolean => {
  const rows = page ?? [];
  if (rows.length < BOOKING_TEST_PAGE) return true;
  return !isFirst && rows.every(item => seenIds.has(item?.itemId ?? 0));
};

/** An area's charge for these tests: none once the tests reach its "free above" — the portal's sum. */
export const zoneCharge = (zone: HomeCollectionZone | null | undefined, testsTotal: number): number => {
  if (!zone) return 0;
  const freeAbove = zone?.freeAbove ?? 0;
  return freeAbove > 0 && (testsTotal ?? 0) >= freeAbove ? 0 : zone?.charge ?? 0;
};

/**
 * The home-collection charge: the picked area's where the hospital has areas
 * (nothing until one is picked), else the one charge it set for every visit.
 */
export const bookingFee = (
  zones: HomeCollectionZone[] | null | undefined,
  zone: HomeCollectionZone | null | undefined,
  testsTotal: number,
  branchFee: number,
): number => ((zones?.length ?? 0) > 0 ? zoneCharge(zone, testsTotal) : Math.max(0, branchFee ?? 0));

/** A coupon check holds only for the code and the tests it was made for. */
export const couponKey = (code: string, tests: LabTestItem[] | null | undefined): string =>
  `${code ?? ''}|${(tests ?? []).map(item => item?.itemId ?? 0).join(',')}`;

/** Kilometres between two points on the earth — the portal's haversine. */
export const kmBetween = (aLat: number, aLng: number, bLat: number, bLng: number): number => {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/**
 * The area a point falls in, as the portal picks it: the nearest open area
 * whose radius holds the point. `mapped` says whether any area has a place on
 * the map at all — when one does and none holds the point, the patient is told.
 */
export const zoneAt = (
  zones: HomeCollectionZone[] | null | undefined,
  here: { lat: number; lng: number } | null | undefined,
): { zone: HomeCollectionZone | null; mapped: boolean } => {
  const mapped = (zones ?? []).filter(
    zone =>
      zone?.status === 'active' &&
      zone?.lat !== null &&
      zone?.lat !== undefined &&
      zone?.lng !== null &&
      zone?.lng !== undefined &&
      (zone?.radiusKm ?? 0) > 0,
  );
  if (!here) return { zone: null, mapped: mapped.length > 0 };
  const inside = mapped
    .map(zone => ({ zone, km: kmBetween(here.lat, here.lng, zone?.lat ?? 0, zone?.lng ?? 0) }))
    .filter(row => row.km <= (row.zone?.radiusKm ?? 0))
    .sort((a, b) => a.km - b.km)[0];
  return { zone: inside?.zone ?? null, mapped: mapped.length > 0 };
};
