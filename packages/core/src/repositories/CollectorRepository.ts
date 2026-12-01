/**
 * Collector mode — the hospital's home-collection staff, on the same login as
 * patients, as the portal runs it on `/hms/home-collection/collector`. A
 * collector is an ordinary patient-portal account the desk linked to a
 * collector record; `Me` answers 404 for everyone else (never 403).
 *
 * Every time the server sends is Bangladesh wall-clock, without a zone.
 * Collect and Handover are not safe to repeat (a second bill, a second
 * deposit): the screens send each once and wait.
 */
import { API_URL } from '@env';
import apiRequest, { ApiRequestOptions } from '../network/apiRequest';
import { ENDPOINTS } from '../network/endpoints';

export interface CollectorMe {
  collectorId: number;
  name: string;
  /** The areas the collector serves, by name; '' for all. */
  zones: string;
  /** The branch's pre-collection checklist, one line each. */
  checklist: string[];
  onDuty: boolean;
}

export interface CollectorTube {
  tubeId: number;
  container: string;
  sampleType: string;
  /** The tests this tube is for, as the server joins them ("CBC, ESR"); '' when none. */
  tests: string;
  /** Set once the sample is collected and a finished bill exists; '' until then. */
  barcode: string;
}

export interface CollectorJob {
  orderId: number;
  /** "HC-2611-000123". */
  orderCode: string;
  status: string;
  /** 'YYYY-MM-DD'; '' when the order has no date. */
  visitDate: string;
  /** "HH:mm-HH:mm" for a booked slot, else the patient's window as sent. */
  slot: string;
  patientName: string;
  gender: string;
  phone: string;
  /** 'YYYY-MM-DD'; '' when unknown. */
  patientDob: string;
  address: string;
  landmark: string;
  zoneName: string;
  /** The patient's pin; null when they shared none. */
  lat: number | null;
  lng: number | null;
  /** The patient's note. */
  note: string;
  /** Test names (supplies are not tests). */
  tests: string[];
  /** "FBS: 8–10 hours" per test that needs fasting. */
  fasting: string[];
  /** What the order comes to: tests, supplies and the charge. */
  amount: number;
  /** "cash" for a home collection. */
  paymentMethod: string;
  /** The patient sent a prescription instead of tests. */
  hasPrescription: boolean;
  /** The patient has a door OTP to tell. */
  needsOtp: boolean;
  assignedAt: string;
  acceptedAt: string;
  arrivedAt: string;
  otpVerifiedAt: string;
  collectedAt: string;
  handoverAt: string;
  /** Cash taken at the door; null until collected (or when it was billed first). */
  cashCollected: number | null;
  /** The least the collector may take, while the order is unbilled and the branch sets a minimum; null otherwise. */
  minCash: number | null;
  minCashPercent: number | null;
  billCode: string;
  /** The bill's public id — its invoice and report links; '' until billed. */
  billPublicId: string;
  billTotal: number | null;
  billPaid: number | null;
  billDue: number | null;
  tubes: CollectorTube[];
}

/** The collector's day, as `Jobs` reads it. The lists overlap; a job is the same order in each. */
export interface CollectorJobs {
  /** Mine on the day asked for, any status but cancelled. */
  jobs: CollectorJob[];
  /** Collected, not yet handed over — any day. */
  toHandOver: CollectorJob[];
  /** The cash on those. */
  cashInHand: number;
  /** Nobody's yet, in my areas — the first to take one gets it. */
  open: CollectorJob[];
  /** Mine, assigned or on the way, on other days (coming and missed). */
  otherDays: CollectorJob[];
  /** Collected and after, the last 60 days, newest first. */
  history: CollectorJob[];
}

export interface HandoverResult {
  orders: number;
  cash: number;
  /** The cash-deposit codes the head cashier will receive. */
  deposits: string[];
  /** Why no deposit was made, in the server's words; '' when none. */
  depositProblem: string;
}

/** Where the phone is, sent with a step when it is known. */
export type CollectorPosition = { lat: number; lng: number } | null | undefined;

const toText = (value: any): string => String(value ?? '').trim();
const toNumber = (value: any): number => Number(value ?? 0) || 0;
const toNumberOrNull = (value: any): number | null =>
  value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
const toArray = (value: any): any[] => (Array.isArray(value) ? value : []);
const toTextList = (value: any): string[] => toArray(value).map(toText).filter(Boolean);

export const toCollectorMe = (raw: any): CollectorMe => ({
  collectorId: toNumber(raw?.collectorId),
  name: toText(raw?.name),
  zones: toText(raw?.zones),
  checklist: toTextList(raw?.checklist),
  onDuty: Boolean(raw?.onDuty),
});

const toTube = (raw: any): CollectorTube => ({
  tubeId: toNumber(raw?.tubeId),
  container: toText(raw?.container),
  sampleType: toText(raw?.sampleType),
  tests: toText(raw?.tests),
  barcode: toText(raw?.barcode),
});

export const toCollectorJob = (raw: any): CollectorJob => ({
  orderId: toNumber(raw?.orderId),
  orderCode: toText(raw?.orderCode),
  status: toText(raw?.status).toLowerCase(),
  visitDate: toText(raw?.visitDate).slice(0, 10),
  slot: toText(raw?.slot),
  patientName: toText(raw?.patientName),
  gender: toText(raw?.gender),
  phone: toText(raw?.phone),
  patientDob: toText(raw?.patientDob).slice(0, 10),
  address: toText(raw?.address),
  landmark: toText(raw?.landmark),
  zoneName: toText(raw?.zoneName),
  lat: toNumberOrNull(raw?.lat),
  lng: toNumberOrNull(raw?.lng),
  note: toText(raw?.note),
  tests: toTextList(raw?.tests),
  fasting: toTextList(raw?.fasting),
  amount: toNumber(raw?.amount),
  paymentMethod: toText(raw?.paymentMethod).toLowerCase(),
  hasPrescription: Boolean(raw?.hasPrescription),
  needsOtp: Boolean(raw?.needsOtp),
  assignedAt: toText(raw?.assignedAt),
  acceptedAt: toText(raw?.acceptedAt),
  arrivedAt: toText(raw?.arrivedAt),
  otpVerifiedAt: toText(raw?.otpVerifiedAt),
  collectedAt: toText(raw?.collectedAt),
  handoverAt: toText(raw?.handoverAt),
  cashCollected: toNumberOrNull(raw?.cashCollected),
  minCash: toNumberOrNull(raw?.minCash),
  minCashPercent: toNumberOrNull(raw?.minCashPercent),
  billCode: toText(raw?.billCode),
  billPublicId: toText(raw?.billPublicId),
  billTotal: toNumberOrNull(raw?.billTotal),
  billPaid: toNumberOrNull(raw?.billPaid),
  billDue: toNumberOrNull(raw?.billDue),
  tubes: toArray(raw?.tubes).map(toTube),
});

const toJobList = (value: any): CollectorJob[] =>
  toArray(value)
    .map(toCollectorJob)
    .filter(job => (job?.orderId ?? 0) > 0);

export const toCollectorJobs = (raw: any): CollectorJobs => ({
  jobs: toJobList(raw?.jobs),
  toHandOver: toJobList(raw?.toHandOver),
  cashInHand: toNumber(raw?.cashInHand),
  open: toJobList(raw?.open),
  otherDays: toJobList(raw?.otherDays),
  history: toJobList(raw?.history),
});

/** The position, only when both halves are real numbers — the server keeps it only then. */
const positionFields = (here: CollectorPosition): { lat?: number; lng?: number } =>
  Number.isFinite(here?.lat) && Number.isFinite(here?.lng) ? { lat: here?.lat as number, lng: here?.lng as number } : {};

/** A step that answers with the job. */
const stepCall = async (step: string, data: Record<string, unknown>): Promise<CollectorJob | null> => {
  const api_params: ApiRequestOptions = {
    url: `${ENDPOINTS.collector}/${step}`,
    method: 'PATCH',
    baseUrl: API_URL,
    data,
  };
  const response = await apiRequest<any>(api_params);
  return toNumber(response?.orderId) > 0 && response?.orderCode !== undefined ? toCollectorJob(response) : null;
};

export const CollectorRepository = {
  /** `GET Me` — this login as a collector; null when it is not one (404). Any other failure is thrown. */
  getMe: async (): Promise<CollectorMe | null> => {
    try {
      // Every signed-in account asks this. A 403 (the route outside the backend's patient route
      // list) means "not for you", as on the portal, never "your session ended".
      const response = await apiRequest<any>({
        url: `${ENDPOINTS.collector}/Me`,
        method: 'GET',
        baseUrl: API_URL,
        quietForbidden: true,
      });
      const me = toCollectorMe(response);
      // Only a 404 says "not a collector". A 200 that is not a collector (a Wi-Fi login page, a
      // body that could not be read) is a failed read — tried again, never a sign-out of the mode.
      if (me.collectorId > 0) return me;
      throw new Error('Unexpected collector Me response');
    } catch (error: any) {
      if (error?.status === 404 || error?.status === 403) return null;
      throw error;
    }
  },

  /** `GET Jobs?date=` — the day's jobs (today, Bangladesh, when no date) and everything around them. */
  getJobs: async (date?: string): Promise<CollectorJobs> => {
    const day = toText(date);
    const response = await apiRequest<any>({
      url: `${ENDPOINTS.collector}/Jobs`,
      method: 'GET',
      baseUrl: API_URL,
      ...(day ? { params: { date: day } } : {}),
    });
    if (!response || typeof response !== 'object') throw new Error('Unexpected collector jobs response');
    return toCollectorJobs(response);
  },

  /** `PATCH Claim` — take an open job; 409 when someone was quicker. */
  claim: (orderId: number, here?: CollectorPosition) => stepCall('Claim', { orderId: toNumber(orderId), ...positionFields(here) }),

  /** `PATCH Accept` — a job the desk assigned. */
  accept: (orderId: number) => stepCall('Accept', { orderId: toNumber(orderId) }),

  /** `PATCH Reject` — hand a job back, with the reason; it goes back to the open jobs. */
  reject: async (orderId: number, note: string): Promise<void> => {
    await apiRequest<any>({
      url: `${ENDPOINTS.collector}/Reject`,
      method: 'PATCH',
      baseUrl: API_URL,
      data: { orderId: toNumber(orderId), note: toText(note) || null },
    });
  },

  /** `PATCH Start` — on the way. The position goes with it, so the patient's tracking starts from here. */
  start: (orderId: number, here?: CollectorPosition) => stepCall('Start', { orderId: toNumber(orderId), ...positionFields(here) }),

  /** `PATCH Arrive` — at the door. */
  arrive: (orderId: number, here?: CollectorPosition) => stepCall('Arrive', { orderId: toNumber(orderId), ...positionFields(here) }),

  /** `PATCH VerifyOtp` — the code the patient reads out; '' for an order without one. */
  verifyOtp: (orderId: number, otp: string, here?: CollectorPosition) =>
    stepCall('VerifyOtp', { orderId: toNumber(orderId), otp: toText(otp), ...positionFields(here) }),

  /**
   * `PATCH Collect` — the sample is taken. `cashCollected` only for an unbilled
   * cash order (null otherwise); the server checks it against the minimum and
   * the total, raises the bill and makes the tube barcodes.
   */
  collect: (orderId: number, cashCollected: number | null, note: string, here?: CollectorPosition) =>
    stepCall('Collect', {
      orderId: toNumber(orderId),
      cashCollected: cashCollected === null || cashCollected === undefined ? null : toNumber(cashCollected),
      note: toText(note) || null,
      ...positionFields(here),
    }),

  /** `PATCH Fail` — the sample could not be taken; back to the desk with the reason. */
  fail: async (orderId: number, note: string, here?: CollectorPosition): Promise<void> => {
    await apiRequest<any>({
      url: `${ENDPOINTS.collector}/Fail`,
      method: 'PATCH',
      baseUrl: API_URL,
      data: { orderId: toNumber(orderId), note: toText(note), ...positionFields(here) },
    });
  },

  /** `POST SendInvoiceSms` — the bill's link to the patient's mobile. Answers with the server's words. */
  sendInvoiceSms: async (orderId: number): Promise<string> => {
    const response = await apiRequest<any>({
      url: `${ENDPOINTS.collector}/SendInvoiceSms`,
      method: 'POST',
      baseUrl: API_URL,
      data: { orderId: toNumber(orderId) },
    });
    return toText(response?.message);
  },

  /** `POST Handover` — every collected sample and its cash to the branch, at once. */
  handover: async (): Promise<HandoverResult> => {
    const response = await apiRequest<any>({
      url: `${ENDPOINTS.collector}/Handover`,
      method: 'POST',
      baseUrl: API_URL,
      data: {},
    });
    return {
      orders: toNumber(response?.orders),
      cash: toNumber(response?.cash),
      deposits: toTextList(response?.deposits),
      depositProblem: toText(response?.depositProblem),
    };
  },

  /** `POST Ping` — where the phone is, and on or off duty when that changes. Answers whether on duty. */
  ping: async (here?: CollectorPosition, onDuty?: boolean): Promise<boolean | null> => {
    const response = await apiRequest<any>({
      url: `${ENDPOINTS.collector}/Ping`,
      method: 'POST',
      baseUrl: API_URL,
      data: { ...positionFields(here), ...(typeof onDuty === 'boolean' ? { onDuty } : {}) },
    });
    return typeof response?.onDuty === 'boolean' ? response.onDuty : null;
  },
};

export default CollectorRepository;
