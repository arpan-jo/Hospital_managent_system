/**
 * Home Collection — lab tests the patient orders from the portal, as the portal
 * runs it on `/hms/portal/lab-orders`: tests picked from the hospital's own
 * list, a collector sent to the patient's address. No bill is raised here;
 * reception confirms, collects and bills as usual.
 */
import { API_URL } from '@env';
import apiRequest, { ApiRequestOptions } from '../network/apiRequest';
import { ENDPOINTS } from '../network/endpoints';

/** Where an order stands, lower-cased; another value is kept as sent. */
export type LabOrderStatus =
  | 'requested'
  | 'confirmed'
  | 'assigned'
  | 'on_the_way'
  | 'collected'
  | 'in_lab'
  | 'report_ready'
  | 'completed'
  | 'cancelled'
  | string;

/**
 * The patient's view of an order, as the portal draws it: seven steps from the
 * desk's statuses. "arrived" is no status of its own — it is on the way with
 * the collector's arrival time set. A cancelled order leaves the line.
 */
export const LAB_ORDER_STEPS = [
  { key: 'placed', from: ['requested', 'confirmed'] },
  { key: 'assigned', from: ['assigned'] },
  { key: 'on_the_way', from: ['on_the_way'] },
  { key: 'arrived', from: [] },
  { key: 'collected', from: ['collected'] },
  { key: 'in_lab', from: ['in_lab'] },
  { key: 'report_ready', from: ['report_ready', 'completed'] },
] as const;

export type LabOrderStepKey = (typeof LAB_ORDER_STEPS)[number]['key'];

type OrderState = { status?: string; arrivedAt?: string } | null | undefined;

/** The collector is at the door: on the way, with the arrival time set. */
export const hasCollectorArrived = (order: OrderState): boolean =>
  order?.status === 'on_the_way' && !!order?.arrivedAt;

/** The step the order is on — -1 for a cancelled order or a status the app does not know. */
export const labOrderStepIndex = (order: OrderState): number =>
  hasCollectorArrived(order)
    ? LAB_ORDER_STEPS.findIndex(step => step.key === 'arrived')
    : LAB_ORDER_STEPS.findIndex(step => (step.from as readonly string[]).includes(order?.status ?? ''));

/**
 * When the order reached a step, as the portal stamps it: placed when it was
 * made, accepted when the collector accepted, arrived at the arrival time, the
 * rest at the first status entry for it. '' when unknown.
 */
export const labOrderStepAt = (order: LabOrder | null | undefined, key: LabOrderStepKey): string => {
  const stamp = (status: string) =>
    (order?.events ?? []).find(event => event?.eventType === 'status' && event?.status === status)?.createdAt ?? '';
  switch (key) {
    case 'placed':
      return order?.createdAt ?? '';
    case 'assigned':
      return order?.acceptedAt || stamp('assigned');
    case 'arrived':
      return order?.arrivedAt ?? '';
    default:
      return stamp(key);
  }
};

/** Still going: everything but a completed or cancelled order — the portal's "In progress". */
export const isActiveLabOrder = (order?: { status?: string } | null): boolean =>
  !!order && !['completed', 'cancelled'].includes(order?.status ?? '');

/** Requested, confirmed or accepted by a collector — the backend's rule for a cancel. */
export const canCancelLabOrder = (order?: { status?: string } | null): boolean =>
  ['requested', 'confirmed', 'assigned'].includes(order?.status ?? '');

/** The sample is taken: the collection can be rated — the backend's rule. */
export const isLabOrderCollected = (order?: { status?: string } | null): boolean =>
  ['collected', 'in_lab', 'report_ready', 'completed'].includes(order?.status ?? '');

/** The report is out: the portal links the patient to it. */
export const isLabOrderReportReady = (order?: { status?: string } | null): boolean =>
  ['report_ready', 'completed'].includes(order?.status ?? '');

/** The door OTP shows from booking until the collector is on the way and at the door — the portal's rule. */
export const showsLabOrderOtp = (order?: { status?: string; otp?: string } | null): boolean =>
  !!order?.otp && ['requested', 'confirmed', 'assigned', 'on_the_way'].includes(order?.status ?? '');

/** A container or instrument the hospital bills with a test. */
export interface LabInstrument {
  itemId: number;
  itemName: string;
  price: number;
  /** Tests with the same key share one line (one tube for two tests); null — never shared. */
  shareKey: string | null;
}

/** One test on the hospital's list. */
export interface LabTestItem {
  itemId: number;
  itemName: string;
  itemCode: string;
  price: number;
  kind: 'pathology' | 'radiology';
  /** Empty on an older backend. */
  instruments: LabInstrument[];
  /** False: done at the hospital only — it cannot be picked for a home visit. */
  homeCollection: boolean;
  /** How long the patient must fast, as the lab words it ("8–10 hours"); '' when not needed. */
  fasting: string;
  /** What the patient must do before the sample; '' when nothing. */
  patientInstruction: string;
  /** "Blood", "Urine"…; '' when not set. */
  sampleType: string;
  /** The tube or pot; '' when not set. */
  container: string;
  /** The test's group, as GetTestCategories names it; '' when none. */
  category: string;
}

/** A home-collection area the hospital serves, with its own charge. */
export interface HomeCollectionZone {
  zoneId: number;
  zoneName: string;
  charge: number;
  /** Tests worth at least this are collected free; 0 = never free. */
  freeAbove: number;
  /** "active", or "coming_soon" — shown, but not bookable yet. */
  status: string;
  lat: number | null;
  lng: number | null;
  radiusKm: number | null;
}

/** What a coupon would take off — `error` is the server's reason when it would not apply. */
export interface CouponPreview {
  ok: boolean;
  error: string;
  discount: number;
}

export interface LabOrderItem {
  itemId: number;
  itemName: string;
  price: number;
  /** pathology, radiology — or instrument, for a container or instrument line. */
  kind: string;
}

export interface LabOrderEvent {
  eventId: number;
  /** patient, staff, collector or system. */
  actorType: string;
  /** created, status, assigned, bill, rescheduled, rated, collector, handover, lab, labels, sms. */
  eventType: string;
  status: string;
  /** Staff-side wording (cash deposits, reasons): never shown to the patient, as on the portal. */
  note: string;
  /** Bangladesh wall-clock, no zone. */
  createdAt: string;
}

export interface LabOrder {
  orderId: number;
  /** "HC-2611-000123" — the number the patient sees; '' on an older backend. */
  orderCode: string;
  status: LabOrderStatus;
  /** home or hospital. */
  collectionType: string;
  address: string;
  /** A nearby place the collector can find; '' when none. */
  landmark: string;
  /** The service zone booked; 0 / '' when none (an older order). */
  zoneId: number;
  zoneName: string;
  /** The capacity slot booked; 0 when the time was picked from the fixed windows. */
  slotId: number;
  phone: string;
  /** 'YYYY-MM-DD'; '' when none was asked for. */
  preferredDate: string;
  /** One of the time slots' values ('08:00-11:00'), or as sent. */
  preferredTime: string;
  note: string;
  /** The hospital's note to the patient. */
  staffNote: string;
  totalAmount: number;
  homeCollectionFee: number;
  feeItemName: string;
  /** The bill raised for it; null until reception bills it. */
  billId: number | null;
  /** That bill's code; '' until billed. */
  billCode: string;
  /** "cash" for a home collection; '' when none was set. */
  paymentMethod: string;
  /** The prescription the patient sent instead of tests — a stored file's id; '' when none. */
  rxFileId: string;
  /** 1–5 once the patient rated the collection; 0 before. */
  rating: number;
  ratingComment: string;
  collectorName: string;
  /** Bangladesh wall-clock, no zone; '' until a visit is set. */
  scheduledAt: string;
  /** When a collector accepted it; '' until then. */
  acceptedAt: string;
  /** When the collector reached the door; '' until then. */
  arrivedAt: string;
  /** The code the patient tells the collector at the door; '' for a hospital visit. */
  otp: string;
  createdAt: string;
  updatedAt: string;
  items: LabOrderItem[];
  events: LabOrderEvent[];
  patientRegistrationId: number;
  patientName: string;
  patientCode: string;
  patientPhone: string;
}

/** The charge the hospital adds to a home collection — 0 when none is set. */
export interface HomeCollectionInfo {
  fee: number;
  feeItemName: string;
}

/** One collection slot on a day, as the hospital set it up. */
export interface HomeCollectionSlot {
  slotId: number;
  /** "HH:mm". */
  startTime: string;
  endTime: string;
  /** Places left; null when the slot has no cap. */
  left: number | null;
  available: boolean;
  /** Why it cannot be booked — "Full", "Booking closed", … as the server words it; '' when available. */
  reason: string;
}

/** A day's slots. `closed` is the server's reason the whole day is shut; no slots = none set up (the fixed windows apply). */
export interface HomeCollectionSlots {
  closed: string;
  slots: HomeCollectionSlot[];
}

/** Where the collector is while on the way — `live` only while on the way and their phone has reported. */
export interface LabOrderTrack {
  live: boolean;
  collectorName: string;
  collectorLat: number | null;
  collectorLng: number | null;
  /** Bangladesh wall-clock, no zone; '' when never reported. */
  seenAt: string;
  /** The booking's own location, not the phone's. */
  patientLat: number | null;
  patientLng: number | null;
  distanceKm: number | null;
  etaMinutes: number | null;
}

export interface RescheduleLabOrderInput {
  orderId: number;
  /** 'YYYY-MM-DD'. */
  preferredDate: string;
  /** A capacity slot; null on a day with none set up. */
  slotId: number | null;
  /** One of the fixed windows — only when there are no slots. */
  preferredTime: string | null;
}

export interface CreateLabOrderInput {
  patientRegistrationId: number;
  itemIds: number[];
  collectionType: 'home' | 'hospital';
  address?: string | null;
  phone?: string | null;
  /** 'YYYY-MM-DD'. */
  preferredDate?: string | null;
  preferredTime?: string | null;
  note?: string | null;
  /** The area booked; null on a hospital with no areas. */
  zoneId?: number | null;
  /** The capacity slot booked; null where the fixed windows apply. */
  slotId?: number | null;
  landmark?: string | null;
  /** home, office or other. */
  addressLabel?: 'home' | 'office' | 'other' | null;
  lat?: number | null;
  lng?: number | null;
  /** Kept on the order; the hospital checks it on the bill. */
  couponCode?: string | null;
}

const toText = (value: any): string => String(value ?? '').trim();
const toNumber = (value: any): number => Number(value ?? 0) || 0;
const toArray = (value: any): any[] => (Array.isArray(value) ? value : []);
/** A text the writer wrote over lines — only its ends are trimmed. */
const toBlock = (value: any): string => String(value ?? '').trim();

/** A number the server may leave out: null, not 0, when absent. */
const toNumberOrNull = (value: any): number | null =>
  value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

const toSlot = (raw: any): HomeCollectionSlot => ({
  slotId: toNumber(raw?.slotId),
  startTime: toText(raw?.startTime).slice(0, 5),
  endTime: toText(raw?.endTime).slice(0, 5),
  left: toNumberOrNull(raw?.left),
  available: Boolean(raw?.available),
  reason: toText(raw?.reason),
});

export const toLabOrderTrack = (raw: any): LabOrderTrack => ({
  live: Boolean(raw?.live),
  collectorName: toText(raw?.collectorName),
  collectorLat: toNumberOrNull(raw?.collectorLat),
  collectorLng: toNumberOrNull(raw?.collectorLng),
  seenAt: toText(raw?.seenAt),
  patientLat: toNumberOrNull(raw?.patientLat),
  patientLng: toNumberOrNull(raw?.patientLng),
  distanceKm: toNumberOrNull(raw?.distanceKm),
  etaMinutes: toNumberOrNull(raw?.etaMinutes),
});

const toInstrument = (raw: any): LabInstrument => ({
  itemId: toNumber(raw?.itemId),
  itemName: toText(raw?.itemName),
  price: toNumber(raw?.price),
  shareKey: raw?.shareKey === null || raw?.shareKey === undefined || raw?.shareKey === '' ? null : toText(raw.shareKey),
});

export const toLabTestItem = (raw: any): LabTestItem => ({
  itemId: toNumber(raw?.itemId),
  itemName: toText(raw?.itemName),
  itemCode: toText(raw?.itemCode),
  price: toNumber(raw?.price),
  kind: toText(raw?.kind).toLowerCase() === 'radiology' ? 'radiology' : 'pathology',
  instruments: toArray(raw?.instruments).map(toInstrument).filter(line => (line?.itemId ?? 0) > 0),
  // Absent on an older backend, which had no branch-only tests.
  homeCollection: raw?.homeCollection !== false,
  fasting: toText(raw?.fasting),
  patientInstruction: toBlock(raw?.patientInstruction),
  sampleType: toText(raw?.sampleType),
  container: toText(raw?.container),
  category: toText(raw?.category),
});

export const toHomeCollectionZone = (raw: any): HomeCollectionZone => ({
  zoneId: toNumber(raw?.zoneId),
  zoneName: toText(raw?.zoneName),
  charge: Math.max(0, toNumber(raw?.charge)),
  freeAbove: Math.max(0, toNumber(raw?.freeAbove)),
  status: toText(raw?.status).toLowerCase() || 'active',
  lat: toNumberOrNull(raw?.lat),
  lng: toNumberOrNull(raw?.lng),
  radiusKm: toNumberOrNull(raw?.radiusKm),
});

const toOrderItem = (raw: any): LabOrderItem => ({
  itemId: toNumber(raw?.itemId),
  itemName: toText(raw?.itemName),
  price: toNumber(raw?.price),
  kind: toText(raw?.kind).toLowerCase(),
});

const toEvent = (raw: any): LabOrderEvent => ({
  eventId: toNumber(raw?.eventId),
  actorType: toText(raw?.actorType).toLowerCase(),
  eventType: toText(raw?.eventType).toLowerCase(),
  status: toText(raw?.status).toLowerCase(),
  note: toBlock(raw?.note),
  createdAt: toText(raw?.createdAt),
});

export const toLabOrder = (raw: any): LabOrder => {
  const billId = toNumber(raw?.billId);
  return {
    orderId: toNumber(raw?.orderId),
    orderCode: toText(raw?.orderCode),
    status: toText(raw?.status).toLowerCase(),
    collectionType: toText(raw?.collectionType).toLowerCase(),
    address: toBlock(raw?.address),
    landmark: toText(raw?.landmark),
    zoneId: toNumber(raw?.zoneId),
    zoneName: toText(raw?.zoneName),
    slotId: toNumber(raw?.slotId),
    phone: toText(raw?.phone),
    preferredDate: toText(raw?.preferredDate).slice(0, 10),
    preferredTime: toText(raw?.preferredTime),
    note: toBlock(raw?.note),
    staffNote: toBlock(raw?.staffNote),
    totalAmount: toNumber(raw?.totalAmount),
    homeCollectionFee: toNumber(raw?.homeCollectionFee),
    feeItemName: toText(raw?.feeItemName),
    billId: billId > 0 ? billId : null,
    billCode: toText(raw?.billCode),
    paymentMethod: toText(raw?.paymentMethod).toLowerCase(),
    rxFileId: toText(raw?.rxFileId),
    rating: Math.min(5, Math.max(0, Math.round(toNumber(raw?.rating)))),
    ratingComment: toBlock(raw?.ratingComment),
    collectorName: toText(raw?.collectorName),
    scheduledAt: toText(raw?.scheduledAt),
    acceptedAt: toText(raw?.acceptedAt),
    arrivedAt: toText(raw?.arrivedAt),
    otp: toText(raw?.otp),
    createdAt: toText(raw?.createdAt),
    updatedAt: toText(raw?.updatedAt),
    items: toArray(raw?.items).map(toOrderItem),
    events: toArray(raw?.events).map(toEvent),
    patientRegistrationId: toNumber(raw?.patientRegistrationId),
    patientName: toText(raw?.patientName),
    patientCode: toText(raw?.patientCode),
    patientPhone: toText(raw?.patientPhone),
  };
};

/** The order's instrument lines — every picked test's, a shared one once. The backend's own rule. */
export const mergeInstruments = (tests: LabTestItem[] | null | undefined): LabInstrument[] => {
  const seen = new Set<string>();
  return (tests ?? [])
    .flatMap(test => test?.instruments ?? [])
    .filter(line => {
      if (line?.shareKey === null || line?.shareKey === undefined) return true;
      if (seen.has(line.shareKey)) return false;
      seen.add(line.shareKey);
      return true;
    });
};

/**
 * What an order will come to, as the portal adds it up: the tests, their
 * instruments, and the home-collection charge — the charge only once a test is picked.
 */
export const labOrderTotals = (
  tests: LabTestItem[] | null | undefined,
  fee: number | null | undefined,
): { tests: number; instruments: number; fee: number; total: number; lines: LabInstrument[] } => {
  const picked = tests ?? [];
  const lines = mergeInstruments(picked);
  const testsTotal = picked.reduce((sum, test) => sum + (test?.price ?? 0), 0);
  const instrumentsTotal = lines.reduce((sum, line) => sum + (line?.price ?? 0), 0);
  const charge = picked.length > 0 ? Math.max(0, Number(fee ?? 0) || 0) : 0;
  return {
    tests: testsTotal,
    instruments: instrumentsTotal,
    fee: charge,
    total: testsTotal + instrumentsTotal + charge,
    lines,
  };
};

export const LabOrderRepository = {
  /** `GET GetInfo` — the home-collection charge for this registration's hospital. */
  getInfo: async (patientRegistrationId: number): Promise<HomeCollectionInfo> => {
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabOrderInfo,
      method: 'GET',
      baseUrl: API_URL,
      params: { patientRegistrationId: toNumber(patientRegistrationId) },
    };
    const response = await apiRequest<any>(api_params);
    return { fee: Math.max(0, toNumber(response?.fee)), feeItemName: toText(response?.feeItemName) };
  },

  /**
   * `GET GetTestItems` — one page of the hospital's tests by name, as the portal
   * pages them: a search and a group narrow them; `take` is at most 50.
   */
  getTestItems: async (
    patientRegistrationId: number,
    search?: string,
    category?: string | null,
    skip = 0,
    take = 50,
  ): Promise<LabTestItem[]> => {
    const term = toText(search);
    // Sent as received: the server matches the group exactly.
    const group = String(category ?? '');
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabTestItems,
      method: 'GET',
      baseUrl: API_URL,
      params: {
        patientRegistrationId: toNumber(patientRegistrationId),
        ...(term ? { search: term } : {}),
        ...(group ? { category: group } : {}),
        skip: Math.max(0, Math.floor(toNumber(skip))),
        take: Math.min(50, Math.max(1, Math.floor(toNumber(take) || 50))),
      },
    };
    const response = await apiRequest<any>(api_params);
    if (!Array.isArray(response)) throw new Error('Unexpected lab test items response');
    return response.map(toLabTestItem).filter(item => (item?.itemId ?? 0) > 0);
  },

  /** `GET GetTestCategories` — the groups of tests, biggest first. */
  getTestCategories: async (patientRegistrationId: number): Promise<string[]> => {
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabTestCategories,
      method: 'GET',
      baseUrl: API_URL,
      params: { patientRegistrationId: toNumber(patientRegistrationId) },
    };
    const response = await apiRequest<any>(api_params);
    if (!Array.isArray(response)) throw new Error('Unexpected test categories response');
    return response.map(value => String(value ?? '')).filter(value => value.trim().length > 0);
  },

  /** `GET GetZones` — the hospital's areas; none means one charge for all and no area to pick. */
  getZones: async (patientRegistrationId: number): Promise<HomeCollectionZone[]> => {
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabOrderZones,
      method: 'GET',
      baseUrl: API_URL,
      params: { patientRegistrationId: toNumber(patientRegistrationId) },
    };
    const response = await apiRequest<any>(api_params);
    if (!Array.isArray(response)) throw new Error('Unexpected zones response');
    return response.map(toHomeCollectionZone).filter(zone => (zone?.zoneId ?? 0) > 0);
  },

  /** `POST PreviewCoupon` — what the code would take off these tests; the server's reason when it would not. */
  previewCoupon: async (patientRegistrationId: number, itemIds: number[], code: string): Promise<CouponPreview> => {
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabOrderPreviewCoupon,
      method: 'POST',
      baseUrl: API_URL,
      data: {
        patientRegistrationId: toNumber(patientRegistrationId),
        itemIds: (itemIds ?? []).map(toNumber).filter(id => id > 0),
        code: toText(code),
      },
    };
    const response = await apiRequest<any>(api_params);
    return {
      ok: Boolean(response?.ok),
      error: toText(response?.error),
      discount: Math.max(0, toNumber(response?.discount)),
    };
  },

  /**
   * `POST Create` — 400 with the reason (no test, no address, a test no longer
   * offered); the server's words come with it. Answers with the order.
   */
  create: async (input: CreateLabOrderInput): Promise<LabOrder> => {
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabOrderCreate,
      method: 'POST',
      baseUrl: API_URL,
      data: {
        patientRegistrationId: toNumber(input?.patientRegistrationId),
        itemIds: (input?.itemIds ?? []).map(toNumber).filter(id => id > 0),
        collectionType: input?.collectionType === 'hospital' ? 'hospital' : 'home',
        address: input?.address ?? null,
        phone: input?.phone || null,
        preferredDate: input?.preferredDate || null,
        preferredTime: input?.preferredTime || null,
        note: input?.note || null,
        zoneId: toNumber(input?.zoneId) > 0 ? toNumber(input?.zoneId) : null,
        slotId: toNumber(input?.slotId) > 0 ? toNumber(input?.slotId) : null,
        landmark: input?.landmark || null,
        addressLabel: input?.addressLabel ?? null,
        lat: input?.lat ?? null,
        lng: input?.lng ?? null,
        // The backend keeps cash for every home order; sent as the portal sends it.
        paymentMethod: 'cash',
        couponCode: input?.couponCode || null,
      },
    };
    const response = await apiRequest<any>(api_params);
    return toLabOrder(response);
  },

  /** `GET GetMyOrders` — every order on the account, newest first. A non-list answer is a failure. */
  getMyOrders: async (): Promise<LabOrder[]> => {
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabOrders,
      method: 'GET',
      baseUrl: API_URL,
    };
    const response = await apiRequest<any>(api_params);
    if (!Array.isArray(response)) throw new Error('Unexpected lab orders response');
    return response.map(toLabOrder).filter(order => (order?.orderId ?? 0) > 0);
  },

  /** `PATCH Cancel` — a requested, confirmed or accepted order only; 400 with the reason otherwise. */
  cancel: async (orderId: number): Promise<LabOrder | null> => {
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabOrderCancel,
      method: 'PATCH',
      baseUrl: API_URL,
      params: { orderId: toNumber(orderId) },
    };
    const response = await apiRequest<any>(api_params);
    return toNumber(response?.orderId) ? toLabOrder(response) : null;
  },

  /**
   * `GET GetSlots` — a day's slots for the registration's branch (and zone).
   * 400 with the reason for a bad date; a failure is thrown, not read as "no slots".
   */
  getSlots: async (patientRegistrationId: number, date: string, zoneId?: number | null): Promise<HomeCollectionSlots> => {
    const zone = toNumber(zoneId);
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabOrderSlots,
      method: 'GET',
      baseUrl: API_URL,
      params: {
        patientRegistrationId: toNumber(patientRegistrationId),
        date: toText(date),
        ...(zone > 0 ? { zoneId: zone } : {}),
      },
    };
    const response = await apiRequest<any>(api_params);
    return {
      closed: toText(response?.closed),
      slots: toArray(response?.slots).map(toSlot).filter(slot => (slot?.slotId ?? 0) > 0),
    };
  },

  /** `PATCH Reschedule` — the server checks the day and slot again and answers with the order. */
  reschedule: async (input: RescheduleLabOrderInput): Promise<LabOrder | null> => {
    const slotId = toNumber(input?.slotId);
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabOrderReschedule,
      method: 'PATCH',
      baseUrl: API_URL,
      data: {
        orderId: toNumber(input?.orderId),
        preferredDate: toText(input?.preferredDate),
        slotId: slotId > 0 ? slotId : null,
        preferredTime: slotId > 0 ? null : input?.preferredTime || null,
      },
    };
    const response = await apiRequest<any>(api_params);
    return toNumber(response?.orderId) ? toLabOrder(response) : null;
  },

  /** `PATCH Rate` — 1 to 5 and an optional comment, once the sample is taken; again later to change it. */
  rate: async (orderId: number, rating: number, comment?: string | null): Promise<LabOrder | null> => {
    const text = toBlock(comment);
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabOrderRate,
      method: 'PATCH',
      baseUrl: API_URL,
      data: {
        orderId: toNumber(orderId),
        // A whole number always: the backend's rating is not nullable.
        rating: Math.round(toNumber(rating)),
        comment: text || null,
      },
    };
    const response = await apiRequest<any>(api_params);
    return toNumber(response?.orderId) ? toLabOrder(response) : null;
  },

  /** `GET Track` — the collector's last reported position for this order. */
  track: async (orderId: number): Promise<LabOrderTrack> => {
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.portalLabOrderTrack,
      method: 'GET',
      baseUrl: API_URL,
      params: { orderId: toNumber(orderId) },
    };
    const response = await apiRequest<any>(api_params);
    return toLabOrderTrack(response);
  },
};

export default LabOrderRepository;
