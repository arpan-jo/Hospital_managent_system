/**
 * Visit Tracker — the backend's Patient Tracker, opened to portal patients on
 * 2026-12-07 (`GET /hms/PatientTracker/List` and `/Detail`): where each of the
 * account's registrations is in the hospital now, what each test has reached,
 * and the time-stamped steps of a visit. Read only.
 *
 * A patient token sees only its own registrations; any other id answers a bare
 * 403, which is an answer here, not an ended session. Times are Bangladesh
 * wall-clock with no zone. Who did each step (`by`, a staff member's name) is
 * left out on purpose.
 */
import { API_URL } from '@env';
import apiRequest, { ApiRequestOptions } from '../network/apiRequest';
import { ENDPOINTS } from '../network/endpoints';

/** Where a registration is now — the least advanced of its undelivered tests. */
export interface TrackerWhereNow {
  /** Registered / Opd / WaitingSample / InLab / Imaging / ReadyDelivery / AllDelivered. */
  group: string;
  /** The stage itself (WaitingImaging, ResultEntry, Finalized…); for Opd the same as the group. */
  code: string;
  /** The backend's English words ("Waiting for doctor", "Received at lab"). */
  label: string;
  room: string;
  /** The tests at that stage, comma separated. */
  items: string;
}

/** One of the account's registrations, as the List gives it. */
export interface TrackerPerson {
  patientId: number;
  uhid: string;
  patientName: string;
  /** The latest step on record. */
  lastAt: string;
  testTotal: number;
  testReported: number;
  testDelivered: number;
  whereNow: TrackerWhereNow;
}

export interface TrackerTest {
  billRowId: number;
  testName: string;
  /** Pathology / Radiology. */
  type: string;
  room: string;
  statusCode: string;
  status: string;
  /** Sample taken (lab) / taken in for imaging (radiology). */
  collectedAt: string;
  /** Received at the lab (lab) / imaging done (radiology). */
  atLabAt: string;
  reportAt: string;
  deliveredAt: string;
  dueAt: string;
  isOverdue: boolean;
}

/** One step of a visit. */
export interface TrackerStep {
  at: string;
  /** Registration / Appointment / Consultation / Billing / Payment / Sample / Lab / Imaging / Delivery. */
  kind: string;
  title: string;
  detail: string;
  place: string;
  amount: number | null;
}

/** One day the patient came. */
export interface TrackerVisitDay {
  /** "YYYY-MM-DD". */
  date: string;
  doctors: string[];
  tests: number;
  delivered: number;
}

/** One registration's day, or every visit when no day was asked for. */
export interface TrackerVisit {
  patientId: number;
  uhid: string;
  patientName: string;
  /** The day shown, "YYYY-MM-DD"; '' = every visit. */
  date: string;
  /** Every day with activity, newest first. */
  visitDates: string[];
  testCount: number;
  pendingReports: number;
  whereNow: TrackerWhereNow;
  /** Every test of the day's bills, in the backend's order (least advanced first, bill by bill). */
  tests: TrackerTest[];
  /** Newest first. */
  steps: TrackerStep[];
  visits: TrackerVisitDay[];
}

const toText = (value: any): string => String(value ?? '').trim();
const toCount = (value: any): number => Math.max(0, Number(value ?? 0) || 0);
const toList = (value: any): any[] => (Array.isArray(value) ? value : []);
const toAmount = (value: any): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
};

export const toTrackerWhereNow = (raw: any): TrackerWhereNow => ({
  group: toText(raw?.group),
  code: toText(raw?.code),
  label: toText(raw?.label),
  room: toText(raw?.room),
  items: toText(raw?.items),
});

export const toTrackerPerson = (raw: any): TrackerPerson => ({
  patientId: toCount(raw?.patientId),
  uhid: toText(raw?.uhid),
  patientName: toText(raw?.patientName),
  lastAt: toText(raw?.lastAt),
  testTotal: toCount(raw?.testTotal),
  testReported: toCount(raw?.testReported),
  testDelivered: toCount(raw?.testDelivered),
  whereNow: toTrackerWhereNow(raw?.whereNow),
});

export const toTrackerTest = (raw: any): TrackerTest => ({
  billRowId: toCount(raw?.billRowId),
  testName: toText(raw?.testName),
  type: toText(raw?.type),
  room: toText(raw?.room),
  statusCode: toText(raw?.statusCode),
  status: toText(raw?.status),
  collectedAt: toText(raw?.collectedAt),
  atLabAt: toText(raw?.atLabAt),
  reportAt: toText(raw?.reportAt),
  deliveredAt: toText(raw?.deliveredAt),
  dueAt: toText(raw?.dueAt),
  isOverdue: raw?.isOverdue === true,
});

export const toTrackerStep = (raw: any): TrackerStep => ({
  at: toText(raw?.at),
  kind: toText(raw?.kind),
  title: toText(raw?.title),
  detail: toText(raw?.detail),
  place: toText(raw?.place),
  amount: toAmount(raw?.amount),
});

export const toTrackerVisit = (raw: any): TrackerVisit => ({
  patientId: toCount(raw?.patientId),
  uhid: toText(raw?.uhid),
  patientName: toText(raw?.patientName),
  date: toText(raw?.date).slice(0, 10),
  visitDates: toList(raw?.visitDates).map(day => toText(day).slice(0, 10)).filter(Boolean),
  testCount: toCount(raw?.testCount),
  pendingReports: toCount(raw?.pendingReports),
  whereNow: toTrackerWhereNow(raw?.whereNow),
  tests: toList(raw?.bills).flatMap(bill => toList(bill?.tests).map(toTrackerTest)),
  steps: toList(raw?.journey).map(toTrackerStep),
  visits: toList(raw?.visits).map(day => ({
    date: toText(day?.date).slice(0, 10),
    doctors: toList(day?.doctors).map(toText).filter(Boolean),
    tests: toCount(day?.tests),
    delivered: toCount(day?.delivered),
  })),
});

export const PatientTrackerRepository = {
  /** `GET List` — every registration of the account, latest activity first. A reply with no row list is a failure. */
  getPeople: async (): Promise<TrackerPerson[]> => {
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.patientTrackerList,
      method: 'GET',
      baseUrl: API_URL,
      quietForbidden: true,
    };
    const response = await apiRequest<any>(api_params);
    if (!Array.isArray(response?.rows)) throw new Error('Unexpected tracker response');
    return response.rows.map(toTrackerPerson).filter((person: TrackerPerson) => person.patientId > 0);
  },

  /** `GET Detail` — one registration's `date` ("YYYY-MM-DD"), or every visit when '' . */
  getVisit: async (patientId: number, date = ''): Promise<TrackerVisit> => {
    const api_params: ApiRequestOptions = {
      url: ENDPOINTS.patientTrackerDetail,
      method: 'GET',
      params: date ? { patientId, date } : { patientId },
      baseUrl: API_URL,
      quietForbidden: true,
    };
    const response = await apiRequest<any>(api_params);
    if (!response || typeof response !== 'object' || Array.isArray(response)) {
      throw new Error('Unexpected tracker response');
    }
    return toTrackerVisit(response);
  },
};

export default PatientTrackerRepository;
