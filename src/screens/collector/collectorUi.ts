/** How collector mode reads on screen — the portal's rules for a collector's day and each visit. */
import { CollectorJob, CollectorJobs, CollectorMe, to12Hour, toISODate } from '@app/core';
import { bdInstant, kmBetween } from '../patient/homeCollection/labOrderUi';

/** A visit's step, as the portal counts it: 0 start, 1 arrive, 2 verify, 3 collect, 4 done or not mine to move. */
export type CollectorPhase = 0 | 1 | 2 | 3 | 4;

export const jobPhase = (job: CollectorJob | null | undefined): CollectorPhase => {
  const status = job?.status ?? '';
  if (status === 'assigned') return 0;
  if (status === 'on_the_way') {
    if (!job?.arrivedAt) return 1;
    return job?.otpVerifiedAt ? 3 : 2;
  }
  return 4;
};

/**
 * Sent back to the desk (a failed visit), or given to me by the desk without
 * being made mine yet: nothing a collector can do moves it — the server
 * refuses every step — so it waits for the desk.
 */
export const isWaitingForDesk = (job: CollectorJob | null | undefined): boolean =>
  ['requested', 'confirmed'].includes(job?.status ?? '');

/** The desk gave it to me and I have not said yes yet — the portal's NEW card. */
export const isNewJob = (job: CollectorJob | null | undefined): boolean => job?.status === 'assigned' && !job?.acceptedAt;

/** A collector's word for each status; another is shown as sent. */
export const COLLECTOR_STATUS_KEY: Record<string, string> = {
  requested: 'collector.status.waitingDesk',
  confirmed: 'collector.status.waitingDesk',
  assigned: 'collector.status.accepted',
  on_the_way: 'collector.status.onTheWay',
  collected: 'collector.status.collected',
  in_lab: 'collector.status.inLab',
  report_ready: 'collector.status.reportReady',
  completed: 'collector.status.completed',
};

export const collectorStatusLabel = (job: CollectorJob | null | undefined, t: (key: string) => string): string => {
  // Given to me but not accepted yet: "New", never "Accepted".
  if (job?.status === 'assigned' && !job?.acceptedAt) return t('collector.status.new');
  const key = COLLECTOR_STATUS_KEY[job?.status ?? ''];
  return key ? t(key) : job?.status ?? '';
};

/** Whole years between a birth date and today; null when unknown. */
export const ageOf = (dob: string | null | undefined, today = new Date()): number | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dob ?? ''));
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  let age = today.getFullYear() - year;
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) age -= 1;
  return age >= 0 && age < 150 ? age : null;
};

/** "Abir · M, 43" — the portal's way of naming the patient on a job. */
export const whoOf = (job: CollectorJob | null | undefined, today = new Date()): string => {
  const sex = (job?.gender ?? '').trim().charAt(0).toUpperCase();
  const age = ageOf(job?.patientDob, today);
  const tail = [sex, age === null ? '' : String(age)].filter(Boolean).join(', ');
  return [job?.patientName || job?.orderCode || '—', tail].filter(Boolean).join(' · ');
};

/**
 * "9:00–10:00 AM" for a booked "09:00-10:00", as the portal writes it (the end
 * time's AM/PM for both); anything else as sent.
 */
export const slotText = (slot: string | null | undefined): string => {
  const value = String(slot ?? '').trim();
  const match = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(value);
  if (!match) return value;
  const [start, end] = [to12Hour(match[1]), to12Hour(match[2])];
  const startClock = start.replace(/\s?(AM|PM)$/, '');
  const [endClock, endHalf] = [end.replace(/\s?(AM|PM)$/, ''), /(AM|PM)$/.exec(end)?.[1] ?? ''];
  return `${startClock}–${endClock} ${endHalf}`.trim();
};

/** "HC-…0123" — the short order number on handover rows. */
export const shortCode = (job: CollectorJob | null | undefined): string => {
  const code = job?.orderCode ?? '';
  return code ? `HC-…${code.slice(-4)}` : `#${job?.orderId ?? ''}`;
};

/** Every job once, whichever lists it came in — the lists overlap. */
export const uniqueJobs = (...lists: (CollectorJob[] | null | undefined)[]): CollectorJob[] => {
  const seen = new Set<number>();
  return lists
    .flatMap(list => list ?? [])
    .filter(job => {
      const id = job?.orderId ?? 0;
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
};

/** The calendar day of a Bangladesh wall-clock time ('' when unreadable). */
const dayOf = (value: string | null | undefined): string => String(value ?? '').slice(0, 10);

export type VisitGroup = 'onTheWay' | 'missed' | 'today' | 'tomorrow' | 'later' | 'noDate';

export interface VisitRow {
  job: CollectorJob;
  group: VisitGroup;
}

/**
 * The visits ahead, as the portal lists them: on the way first, then by day
 * (missed ones first, a job with no day last), then by slot — each with its
 * heading group. New jobs (not yet accepted) and jobs waiting for the desk are
 * not visits yet.
 */
export const visitsAhead = (data: CollectorJobs | null | undefined, today = toISODate(new Date())): VisitRow[] => {
  const tomorrow = (() => {
    const [y, m, d] = today.split('-').map(Number);
    return toISODate(new Date(y, (m ?? 1) - 1, (d ?? 1) + 1));
  })();
  const rows = uniqueJobs(
    (data?.jobs ?? []).filter(job => ['assigned', 'on_the_way'].includes(job?.status ?? '')),
    data?.otherDays,
  ).filter(job => !isNewJob(job));
  const rank = (job: CollectorJob) => (job?.status === 'on_the_way' ? 0 : 1);
  return rows
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (a?.visitDate || '9999-99-99').localeCompare(b?.visitDate || '9999-99-99') ||
        (a?.slot ?? '').localeCompare(b?.slot ?? ''),
    )
    .map(job => {
      const day = job?.visitDate ?? '';
      const group: VisitGroup =
        job?.status === 'on_the_way'
          ? 'onTheWay'
          : !day
            ? 'noDate'
            : day < today
              ? 'missed'
              : day === today
                ? 'today'
                : day === tomorrow
                  ? 'tomorrow'
                  : 'later';
      return { job, group };
    });
};

/** New jobs from the desk waiting for a yes or no — today's and other days'. */
export const newJobs = (data: CollectorJobs | null | undefined): CollectorJob[] =>
  uniqueJobs(data?.jobs, data?.otherDays).filter(job => isNewJob(job));

/** The jobs on the day that wait for the desk (failed, or not yet made mine). */
export const jobsWaitingForDesk = (data: CollectorJobs | null | undefined): CollectorJob[] =>
  (data?.jobs ?? []).filter(job => isWaitingForDesk(job));

/** Collected today, and earlier — the portal's two history lists. */
export const doneJobs = (
  data: CollectorJobs | null | undefined,
  today = toISODate(new Date()),
): { today: CollectorJob[]; earlier: CollectorJob[] } => {
  const all = uniqueJobs(data?.history);
  return {
    today: all.filter(job => dayOf(job?.collectedAt) === today),
    earlier: all.filter(job => dayOf(job?.collectedAt) !== today),
  };
};

/**
 * The ids that count for the "New job" alert, as on the portal: a job still
 * requested or confirmed, or given to me and not accepted — in my day, my other
 * days or the open list. (The shared state rings only for one not on my lists
 * before, so a visit that failed and went back to the desk does not ring.)
 */
export const alertIds = (data: CollectorJobs | null | undefined): number[] =>
  uniqueJobs(data?.jobs, data?.otherDays, data?.open)
    .filter(
      job =>
        job?.status === 'requested' || job?.status === 'confirmed' || (job?.status === 'assigned' && !job?.acceptedAt),
    )
    .map(job => job?.orderId ?? 0);

/** Every job on my lists and the open one — to tell a new job from one already seen. */
export const listedIds = (data: CollectorJobs | null | undefined): number[] =>
  uniqueJobs(data?.jobs, data?.otherDays, data?.open, data?.toHandOver).map(job => job?.orderId ?? 0);

/** "1.8 km" / "12 km" — straight-line distance, as the portal writes it; '' when either point is unknown. */
export const distanceText = (
  here: { lat: number; lng: number } | null | undefined,
  job: CollectorJob | null | undefined,
): string => {
  if (!here || job?.lat === null || job?.lat === undefined || job?.lng === null || job?.lng === undefined) return '';
  const km = kmBetween(here.lat, here.lng, job.lat, job.lng);
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
};

/** The checklist the collector ticks before the code: the branch's, else the defaults, then this order's. */
export const DEFAULT_CHECKLIST_KEYS = ['collector.checklist.nameAge', 'collector.checklist.consent'];

export const checklistFor = (
  me: CollectorMe | null | undefined,
  job: CollectorJob | null | undefined,
  t: (key: string, options?: Record<string, unknown>) => string,
): string[] => {
  const base = (me?.checklist ?? []).length ? me?.checklist ?? [] : DEFAULT_CHECKLIST_KEYS.map(key => t(key));
  const fasting = (job?.fasting ?? []).length ? [t('collector.checklist.fasting', { what: (job?.fasting ?? []).join('; ') })] : [];
  const tubes = tubeSummary(job);
  return [...base, ...fasting, tubes ? t('collector.checklist.tubes', { what: tubes }) : t('collector.checklist.tubesPlain')];
};

/** "2 × EDTA, 1 × Plain" — the tubes to carry or that were filled. */
export const tubeSummary = (job: CollectorJob | null | undefined): string => {
  const counts = new Map<string, number>();
  (job?.tubes ?? []).forEach(tube => {
    const name = tube?.container || tube?.sampleType || '';
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  });
  return [...counts.entries()].map(([name, count]) => `${count} × ${name}`).join(', ');
};

/** A tube's cap colour from its name, as the portal paints it. */
export const tubeColour = (container: string | null | undefined): string => {
  const name = String(container ?? '').toLowerCase();
  if (/edta|purple|lavender/.test(name)) return '#7C3AED';
  if (/citrate|blue/.test(name)) return '#2563EB';
  if (/fluoride|grey|gray/.test(name)) return '#6B7280';
  if (/heparin|green/.test(name)) return '#16A34A';
  if (/gel|sst|yellow|gold/.test(name)) return '#EAB308';
  if (/urine|pot|stool|container/.test(name)) return '#FDE68A';
  if (/plain|red|clot/.test(name)) return '#DC2626';
  return '#94A3B8';
};

/** The portal's rule for samples waiting to go to the lab: within two hours of collection. */
export const HANDOVER_LIMIT_MIN = 120;

export interface HandoverSummary {
  orders: number;
  tubes: number;
  cash: number;
  /** Minutes since the oldest waiting sample was taken; null when none waits. */
  oldestMinutes: number | null;
}

export const handoverSummary = (data: CollectorJobs | null | undefined, now = Date.now()): HandoverSummary => {
  const waiting = uniqueJobs(data?.toHandOver);
  const oldest = waiting
    .map(job => bdInstant(job?.collectedAt))
    .filter(at => !Number.isNaN(at))
    .sort((a, b) => a - b)[0];
  return {
    orders: waiting.length,
    tubes: waiting.reduce((sum, job) => sum + Math.max(1, job?.tubes?.length ?? 0), 0),
    cash: data?.cashInHand ?? 0,
    oldestMinutes: oldest === undefined ? null : Math.max(0, Math.floor((now - oldest) / 60_000)),
  };
};

/**
 * The day in numbers, as the portal's handover tab counts them: visits today,
 * collected, left; collected and paid in cash, paid without cash, handed over.
 * A job sent back to the desk is neither left nor done.
 */
export const dayCounts = (data: CollectorJobs | null | undefined) => {
  const today = (data?.jobs ?? []).filter(job => !isWaitingForDesk(job));
  const done = today.filter(job => !['assigned', 'on_the_way'].includes(job?.status ?? ''));
  const cash = done.filter(job => job?.paymentMethod === 'cash').length;
  return {
    visits: today.length,
    collected: done.length,
    left: today.length - done.length,
    paidCash: cash,
    paidNoCash: done.length - cash,
    handedOver: done.filter(job => !!job?.handoverAt).length,
  };
};

/** Where to drive: the patient's pin, else the address in Dhaka — the portal's Google Maps link. */
export const directionsUrl = (
  job: CollectorJob | null | undefined,
  here?: { lat: number; lng: number } | null,
): string => {
  const pinned = job?.lat !== null && job?.lat !== undefined && job?.lng !== null && job?.lng !== undefined;
  const written = [job?.address, job?.landmark].filter(Boolean).join(', ');
  const place = written
    ? /dhaka/i.test(written)
      ? written
      : `${written}, Dhaka`
    : job?.zoneName
      ? `${job.zoneName}, Dhaka`
      : '';
  const destination = pinned ? `${job?.lat},${job?.lng}` : place;
  if (!destination) return '';
  const origin = here ? `&origin=${here.lat},${here.lng}` : '';
  return `https://www.google.com/maps/dir/?api=1&travelmode=driving${origin}&destination=${encodeURIComponent(destination)}`;
};

/** The patient's WhatsApp, with the bill, its invoice and the report page — the portal's message. '' without a phone. */
export const whatsappUrl = (
  job: CollectorJob | null | undefined,
  invoiceUrl: string,
  t: (key: string) => string,
  reportUrl = '',
): string => {
  const digits = String(job?.phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  const phone = digits.startsWith('0') ? `88${digits}` : digits;
  const text = [
    `${job?.patientName ?? ''} — ${t('collector.bill')} ${job?.billCode ?? ''}: ৳${(job?.billTotal ?? 0).toLocaleString('en-US')}.`,
    invoiceUrl ? `${t('collector.invoicePdf')}: ${invoiceUrl}` : '',
    reportUrl ? `${t('collector.reports')}: ${reportUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
};

/**
 * The cash a collector may take for an unbilled cash order; null when nothing is asked. The
 * server's test is "the order has a bill", draft or not; a draft has no code yet but its public
 * id is there — cash typed against one would be thrown away.
 */
export const cashRule = (job: CollectorJob | null | undefined) => {
  const asksCash = job?.paymentMethod === 'cash' && !job?.billCode && !job?.billPublicId;
  return asksCash ? { max: job?.amount ?? 0, min: job?.minCash ?? null, percent: job?.minCashPercent ?? null } : null;
};

/** Why the typed cash cannot go: 'empty', 'above', 'below' — null when it can. */
export const cashProblem = (
  job: CollectorJob | null | undefined,
  typed: string,
): 'empty' | 'above' | 'below' | null => {
  const rule = cashRule(job);
  if (!rule) return null;
  if (String(typed ?? '').trim() === '') return 'empty';
  const value = Number(typed);
  if (!Number.isFinite(value) || value < 0) return 'empty';
  if (value > rule.max) return 'above';
  if (rule.min !== null && value < rule.min) return 'below';
  return null;
};
