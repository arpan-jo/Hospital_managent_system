/**
 * How the Visit Tracker reads on screen: the backend's stage codes turned into
 * plain words, colours and the four-step bar a patient follows at a glance.
 * The backend's own English label is the fallback for anything it adds later.
 */
import {
  TrackerPerson,
  TrackerStep,
  TrackerTest,
  TrackerVisit,
  TrackerVisitDay,
  TrackerWhereNow,
  formatTaka,
  toISODateFromApi,
} from '@app/core';
import { formatRecordDate, formatRecordTime } from '../reports/reportsUi';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export type TrackerTone = 'waiting' | 'progress' | 'ready' | 'done' | 'late' | 'neutral';

const TONES: Record<'light' | 'dark', Record<TrackerTone, { color: string; tint: string }>> = {
  light: {
    waiting: { color: '#9A6200', tint: '#FEF3E0' },
    progress: { color: '#2F55D4', tint: '#EAF0FF' },
    ready: { color: '#1B7A43', tint: '#E6F6EC' },
    done: { color: '#1B7A43', tint: '#E6F6EC' },
    late: { color: '#B3261E', tint: '#FDECEC' },
    neutral: { color: '#4A4F63', tint: '#EEEFF4' },
  },
  dark: {
    waiting: { color: '#F5C26B', tint: '#3A2E14' },
    progress: { color: '#9FB4FF', tint: '#1F2A4F' },
    ready: { color: '#6FD3A0', tint: '#173126' },
    done: { color: '#6FD3A0', tint: '#173126' },
    late: { color: '#F2B8B5', tint: '#3A1F1E' },
    neutral: { color: '#B9BFD4', tint: '#272B3A' },
  },
};

export const trackerTone = (tone: TrackerTone, isDark?: boolean) => TONES[isDark ? 'dark' : 'light'][tone];

/** The bar under the headline: Doctor → Test taken → In lab → Report ready. */
export const STEP_KEYS = ['tracker.stepDoctor', 'tracker.stepTest', 'tracker.stepLab', 'tracker.stepReport'];

export interface TrackerStage {
  /** '' when the code is new to the app: show `label`. */
  headlineKey: string;
  label: string;
  tone: TrackerTone;
  icon: string;
  /** The step in progress (0–3); 4 = every step done; -1 = no bar (no tests yet). */
  step: number;
  /** What the patient should do now; '' = nothing to say. Takes `{{room}}` when `withRoom`. */
  hintKey: string;
  withRoom: boolean;
}

const LAB_CODES = ['SampleCollected', 'SentToLab', 'Outsourced', 'InLab', 'ResultEntry'];
const REPORTING_CODES = ['ImagingDone', 'Reporting'];

const stage = (
  headlineKey: string,
  tone: TrackerTone,
  icon: string,
  step: number,
  hintKey = '',
  withRoom = false,
): Omit<TrackerStage, 'label'> => ({ headlineKey, tone, icon, step, hintKey, withRoom });

/** Whether a visit day is today, gone, still to come, or every visit at once (''). */
export type TrackerDay = 'today' | 'past' | 'future' | 'all';

const dayOf = (value: string | null | undefined): string => {
  const day = String(value ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '';
};

export const dayKindOf = (date: string | null | undefined, today: string): TrackerDay => {
  const day = dayOf(date);
  if (!day || !today) return 'all';
  if (day === today) return 'today';
  return day < today ? 'past' : 'future';
};

/**
 * The day to open first: today if the patient came today, else their most
 * recent day, and only when every day is still to come, the nearest of those.
 * The list's lastAt can't tell this — it is the last thing done (a booking
 * made on the 25th for the 26th), not the last visit day.
 */
export const pickVisitDay = (dates: (string | null | undefined)[] | null | undefined, today: string): string => {
  const days = (dates ?? []).map(dayOf).filter(Boolean);
  if (days.includes(today)) return today;
  const past = days.filter(day => day < today).sort();
  if (past.length) return past[past.length - 1];
  return days.filter(day => day > today).sort()[0] ?? '';
};

/**
 * Every day the patient came, newest first, for the day strip — the backend's
 * per-day summary where it sent one, an empty one otherwise.
 */
export const visitDaysOf = (all: TrackerVisit | null | undefined): TrackerVisitDay[] => {
  const summaries = new Map((all?.visits ?? []).map(day => [dayOf(day?.date), day] as const));
  const dates = Array.from(new Set((all?.visitDates ?? []).map(dayOf).filter(Boolean)));
  return dates
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .map(date => ({ doctors: [], tests: 0, delivered: 0, ...summaries.get(date), date }));
};

/** A day with a report still to collect gets a dot on its tile. */
export const hasOpenReports = (day: TrackerVisitDay | null | undefined): boolean =>
  (day?.tests ?? 0) > (day?.delivered ?? 0);

const weekdayOf = (day: string): number => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, (month ?? 1) - 1, date ?? 1).getDay();
};

/** A tile on the day strip: "Today" or the weekday over the date and month. */
export const dayTileOf = (date: string, today: string, months: string[], t: Translate) => {
  const day = dayOf(date);
  if (!day) return { top: '', day: '', month: '' };
  return {
    top: day === today ? t('tracker.today') : t(`days.${weekdayOf(day)}`),
    day: String(Number(day.slice(8, 10))),
    month: months[Number(day.slice(5, 7)) - 1] ?? '',
  };
};

/** The day in words on the visit card: "Today" or "Wed, 26 Nov 2026". */
export const dayText = (date: string, today: string, months: string[], t: Translate): string => {
  const day = dayOf(date);
  if (!day) return '';
  if (day === today) return t('tracker.today');
  return `${t(`days.${weekdayOf(day)}`)}, ${formatRecordDate(day, months)}`;
};

/** A test's icon: an X-ray or scan, or a lab test. */
export const testIconOf = (test: TrackerTest | null | undefined): string =>
  /radiology|imaging/i.test(test?.type ?? '') ? 'radiology-box-outline' : 'test-tube';

/** The caption over the headline: what is true now, what was last seen on a past day, or what is coming. */
export const captionKeyOf = (day: TrackerDay): string =>
  day === 'past' ? 'tracker.lastUpdate' : day === 'future' ? 'tracker.upcoming' : 'tracker.rightNow';

/**
 * Where the patient is now, in the app's words. A room is named only when the
 * patient has to go there. A test's stage holds on any day (a report from last
 * week can still be waiting at the desk), but a queue does not: an appointment
 * left "waiting" on a past day is only an appointment that day, and one on a
 * coming day is upcoming.
 */
export const stageOf = (where: TrackerWhereNow | null | undefined, day: TrackerDay = 'today'): TrackerStage => {
  const code = where?.code ?? '';
  const group = where?.group ?? '';
  const label = where?.label ?? '';
  const room = !!where?.room;

  const found = (() => {
    if (code === 'WaitingSample' || (!code && group === 'WaitingSample'))
      return stage('tracker.now.waitingSample', 'waiting', 'water-outline', 1, room ? 'tracker.hint.sampleRoom' : 'tracker.hint.sample', room);
    if (code === 'WaitingImaging')
      return stage('tracker.now.waitingImaging', 'waiting', 'radiology-box-outline', 1, room ? 'tracker.hint.imagingRoom' : 'tracker.hint.imaging', room);
    if (code === 'AtImaging') return stage('tracker.now.atImaging', 'progress', 'radiology-box-outline', 1, 'tracker.hint.wait');
    if (REPORTING_CODES.includes(code) || (group === 'Imaging' && !code))
      return stage('tracker.now.reporting', 'progress', 'file-document-edit-outline', 2, 'tracker.hint.wait');
    if (LAB_CODES.includes(code) || group === 'InLab') return stage('tracker.now.inLab', 'progress', 'flask-outline', 2, 'tracker.hint.wait');
    if (code === 'Finalized' || group === 'ReadyDelivery')
      return stage('tracker.now.ready', 'ready', 'file-check-outline', 3, room ? 'tracker.hint.collectRoom' : 'tracker.hint.collect', room);
    if (group === 'AllDelivered') return stage('tracker.now.allDone', 'done', 'check-circle-outline', 4, 'tracker.hint.done');
    if (group === 'Opd') {
      const said = label.toLowerCase();
      const queued = said === 'waiting for doctor' || said === 'with doctor';
      if (queued && day === 'past') return stage('tracker.now.pastAppointment', 'neutral', 'calendar-check-outline', -1);
      if (queued && day === 'future') return stage('tracker.now.upcomingAppointment', 'progress', 'calendar-clock', -1);
      if (said === 'waiting for doctor') return stage('tracker.now.waitingDoctor', 'waiting', 'stethoscope', -1, 'tracker.hint.waitTurn');
      if (said === 'with doctor') return stage('tracker.now.withDoctor', 'progress', 'stethoscope', -1);
      if (said === 'seen by doctor') return stage('tracker.now.seenDoctor', 'done', 'stethoscope', -1);
      return stage('', 'progress', 'stethoscope', -1);
    }
    if (group === 'Registered') return stage('tracker.now.registered', 'neutral', 'account-check-outline', -1);
    return stage('', 'neutral', 'timeline-clock-outline', -1);
  })();

  return { ...found, label };
};

/** The stage headline: the app's words, else the backend's. */
export const stageText = (current: TrackerStage | null | undefined, t: Translate): string =>
  current?.headlineKey ? t(current?.headlineKey) : current?.label ?? '';

/** "Room 105" — a room the backend already words as one ("Room 105", "X-Ray Room") is kept as it is. */
export const roomText = (room: string | null | undefined, t: Translate): string => {
  const text = String(room ?? '').trim();
  if (!text) return '';
  return /room/i.test(text) ? text : t('tracker.room', { room: text });
};

/** One test's pill. */
export const testStatusOf = (test: TrackerTest): { key: string; tone: TrackerTone } => {
  if (test?.deliveredAt) return { key: 'tracker.test.collected', tone: 'done' };
  if (test?.reportAt || test?.statusCode === 'Finalized') return { key: 'tracker.test.ready', tone: 'ready' };
  if (test?.isOverdue) return { key: 'tracker.test.late', tone: 'late' };
  if (test?.statusCode === 'WaitingSample' || test?.statusCode === 'WaitingImaging') {
    return { key: 'tracker.test.waiting', tone: 'waiting' };
  }
  if (test?.statusCode === 'AtImaging') return { key: 'tracker.test.inProgress', tone: 'progress' };
  if (REPORTING_CODES.includes(test?.statusCode ?? '')) return { key: 'tracker.test.preparing', tone: 'progress' };
  return { key: 'tracker.test.inLab', tone: 'progress' };
};

const addDays = (iso: string, days: number): string => {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, (month ?? 1) - 1, (day ?? 1) + days);
  const pad2 = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};

/** "4:00 PM today", "12:00 PM tomorrow", or "25 Nov 2026, 4:00 PM". '' when unreadable. */
export const whenText = (value: string | null | undefined, today: string, months: string[], t: Translate): string => {
  // A no-break space inside the time, so a narrow line never leaves "PM" alone on the next one.
  const time = formatRecordTime(value).replace(/ /g, '\u00A0');
  const day = toISODateFromApi(value);
  if (!time) return formatRecordDate(value, months);
  if (day && day === today) return t('tracker.todayAt', { time });
  if (day && today && day === addDays(today, 1)) return t('tracker.tomorrowAt', { time });
  const date = formatRecordDate(value, months);
  return date ? `${date}, ${time}` : time;
};

/**
 * The line under a test — when it was collected, became ready, was due, or
 * will be ready — cut around its time ("Ready by " · "4:00 PM today" · ""), so
 * the time can stand out. A wording that does not hold the time whole keeps
 * everything in `before`.
 */
export const testWhenPartsOf = (
  test: TrackerTest | null | undefined,
  today: string,
  months: string[],
  t: Translate,
): { before: string; when: string; after: string } => {
  const [key, value] = test?.deliveredAt
    ? ['tracker.when.collected', test?.deliveredAt ?? '']
    : test?.reportAt
      ? ['tracker.when.readyAt', test?.reportAt ?? '']
      : test?.dueAt && test?.isOverdue
        ? ['tracker.when.wasDue', test?.dueAt ?? '']
        : test?.dueAt
          ? ['tracker.when.readyBy', test?.dueAt ?? '']
          : ['', ''];
  if (!key) return { before: '', when: '', after: '' };
  const when = whenText(value, today, months, t);
  const text = t(key, { when });
  const at = when ? text.indexOf(when) : -1;
  return at < 0
    ? { before: text, when: '', after: '' }
    : { before: text.slice(0, at), when, after: text.slice(at + when.length) };
};

/** The backend's step titles, in plain words. A title it adds later shows as sent. */
const STEP_TITLE_KEY: Record<string, string> = {
  registered: 'tracker.step.registered',
  'appointment booked': 'tracker.step.appointment',
  'consultation fee paid': 'tracker.step.feePaid',
  'consultation fee refund': 'tracker.step.refund',
  refund: 'tracker.step.refund',
  'called in by doctor': 'tracker.step.calledIn',
  'seen by doctor': 'tracker.step.seenDoctor',
  'diagnostic bill': 'tracker.step.bill',
  'payment received': 'tracker.step.paid',
  'sample collected': 'tracker.step.sampleTaken',
  'sample dispatched to lab': 'tracker.step.sampleSent',
  'sent to outsource lab': 'tracker.step.outsourced',
  'sample received at lab': 'tracker.step.sampleAtLab',
  'imaging acknowledged': 'tracker.step.imagingStarted',
  'imaging done': 'tracker.step.imagingDone',
  'lab report finalized': 'tracker.step.reportReady',
  'radiology report finalized': 'tracker.step.reportReady',
  'lab report delivered': 'tracker.step.reportCollected',
  'radiology report delivered': 'tracker.step.reportCollected',
};

export const stepTitleOf = (step: TrackerStep, t: Translate): string => {
  const key = STEP_TITLE_KEY[(step?.title ?? '').toLowerCase()];
  return key ? t(key) : step?.title ?? '';
};

/** The short line under a step: the doctor, the amount, or the tests — never who on the staff did it. */
export const stepNoteOf = (step: TrackerStep): string => {
  switch (step?.kind) {
    case 'Payment':
    case 'Billing':
      return step?.amount !== null && step?.amount !== undefined ? formatTaka(Math.abs(step?.amount ?? 0)) : '';
    case 'Appointment':
    case 'Consultation':
      return step?.place ?? '';
    case 'Sample':
    case 'Lab':
    case 'Imaging':
    case 'Delivery':
      // "Haematology • 2 test(s) • CBC, ESR" → the test names.
      return (step?.detail ?? '').split(' • ').pop()?.trim() ?? '';
    default:
      return '';
  }
};

/** A step's time — with its date too when it happened on another day than the visit shown (a booking made earlier). */
export const stepTimeText = (step: TrackerStep, visitDate: string, months: string[]): string => {
  const at = step?.at ?? '';
  const time = formatRecordTime(at);
  if (visitDate && toISODateFromApi(at) === visitDate && time) return time;
  // Two lines, so the time column stays narrow: "25 Nov 2026" over "1:16 PM".
  return [formatRecordDate(at, months), time].filter(Boolean).join('\n');
};

/** The day a person's tracker opens on: their latest activity. '' = let the backend show every visit. */
export const latestDayOf = (person: TrackerPerson | null | undefined): string => toISODateFromApi(person?.lastAt);

/** After its last step, a visit stays "going on" on the Home card this many days; older ones are on the tracker itself. */
export const LIVE_VISIT_DAYS = 7;

const LIVE_TONES: TrackerTone[] = ['waiting', 'progress', 'ready'];

/** Whole days from `from` to `to` ("YYYY-MM-DD"); NaN when either is unreadable. */
const daysBetween = (from: string, to: string): number => {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((new Date(ty, tm - 1, td).getTime() - new Date(fy, fm - 1, fd).getTime()) / 86400000);
};

/**
 * Whether a person's visit is going on, for the Home card: a test waiting, in
 * the lab or a report waiting at the desk, with a step in the last week; or
 * the doctor's queue today. A booking still ahead is the next-appointment
 * card's, and a finished or older visit is left to the tracker itself.
 */
export const isLiveVisit = (person: TrackerPerson | null | undefined, today: string): boolean => {
  const last = latestDayOf(person);
  if (!last || !today) return false;
  const day = dayKindOf(last, today);
  const current = stageOf(person?.whereNow, day);
  if (!LIVE_TONES.includes(current.tone)) return false;
  if (person?.whereNow?.group === 'Opd') return day === 'today';
  const age = daysBetween(last, today);
  return Number.isFinite(age) && age <= LIVE_VISIT_DAYS;
};

/** What the Home card shows: the newest visit going on (the List is newest first), and how many more there are. */
export const trackerCardOf = (
  people: TrackerPerson[] | null | undefined,
  today: string,
): { person: TrackerPerson | null; day: TrackerDay; more: number } => {
  const live = (people ?? []).filter(person => isLiveVisit(person, today));
  const person = live[0] ?? null;
  return { person, day: person ? dayKindOf(latestDayOf(person), today) : 'all', more: Math.max(0, live.length - 1) };
};

/** On the Home card only the hints that ask the patient to go somewhere; the rest point at the tracker's own lists. */
const CARD_HINT_KEYS = [
  'tracker.hint.sample',
  'tracker.hint.sampleRoom',
  'tracker.hint.imaging',
  'tracker.hint.imagingRoom',
  'tracker.hint.collect',
  'tracker.hint.collectRoom',
  'tracker.hint.waitTurn',
];

export const cardHintOf = (current: TrackerStage | null | undefined, room: string, t: Translate): string =>
  current?.hintKey && CARD_HINT_KEYS.includes(current.hintKey) ? t(current.hintKey, { room: roomText(room, t) }) : '';

/** The line under a person's status on the list. */
export const personNoteOf = (person: TrackerPerson, months: string[], t: Translate): string => {
  if ((person?.testTotal ?? 0) > 0 && person?.whereNow?.group !== 'AllDelivered') {
    return t('tracker.reportsReady', { ready: person?.testReported ?? 0, total: person?.testTotal ?? 0 });
  }
  const date = formatRecordDate(person?.lastAt, months);
  return date ? t('tracker.lastUpdateOn', { date }) : '';
};

/** The two-letter badge of a name ("Rahim Uddin" → "RU"). */
export const initialsOf = (name: string | null | undefined): string => {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map(word => word.charAt(0).toUpperCase()).join('') || '?';
};

/** A time from the backend in milliseconds; NaN when there is none or it cannot be read. */
const timeOf = (value: string | null | undefined): number => {
  const text = String(value ?? '').trim();
  return text ? new Date(text).getTime() : NaN;
};

/** The latest of some times; '' when none can be read. */
const latestOf = (values: (string | null | undefined)[]): string =>
  values.reduce<string>((best, value) => (timeOf(value) > (best ? timeOf(best) : -Infinity) ? String(value) : best), '');

/** The earliest of some times; '' when none can be read. */
const earliestOf = (values: (string | null | undefined)[]): string =>
  values.reduce<string>((best, value) => (timeOf(value) < (best ? timeOf(best) : Infinity) ? String(value) : best), '');

/** A test whose report is still being made: neither ready nor collected. */
const isPendingTest = (test: TrackerTest | null | undefined): boolean =>
  !!test && !test?.deliveredAt && !test?.reportAt && test?.statusCode !== 'Finalized';

/**
 * When the reports still being made will be ready, in one line: the latest
 * due time when every one of them has one ("All reports ready by 5:30 PM
 * today"), or how many are late — past due by the backend's word or by the
 * clock. '' when nothing is pending or a due time is missing: no promise is
 * better than a wrong one.
 */
export const reportsEtaOf = (
  tests: TrackerTest[] | null | undefined,
  today: string,
  months: string[],
  t: Translate,
  now: number = Date.now(),
): { text: string; late: boolean } => {
  const pending = (tests ?? []).filter(isPendingTest);
  if (!pending.length) return { text: '', late: false };
  const late = pending.filter(test => test?.isOverdue || timeOf(test?.dueAt) < now).length;
  if (late > 0) return { text: t('tracker.etaLate', { count: late }), late: true };
  if (!pending.every(test => Number.isFinite(timeOf(test?.dueAt)))) return { text: '', late: false };
  const due = latestOf(pending.map(test => test?.dueAt));
  return { text: t('tracker.etaReady', { count: pending.length, when: whenText(due, today, months, t) }), late: false };
};

/** When the tracker last heard of a visit: the time on the day itself, the date on any other. */
export const updatedAtText = (value: string | null | undefined, today: string, months: string[]): string => {
  const day = toISODateFromApi(value);
  if (!day) return '';
  return (day === today && formatRecordTime(value)) || formatRecordDate(value, months);
};

/**
 * Under the bar's four stops on the visit screen, when each happened: the
 * doctor, the first sample or scan, its arrival at the lab, and the report —
 * ready, or due ("by 5:30 PM") while every pending one has a time and none is
 * late. A time on another day than the one shown reads as its date.
 */
export const stopTimesOf = (
  visit: TrackerVisit | null | undefined,
  shownDay: string,
  months: string[],
  t: Translate,
  now: number = Date.now(),
): string[] => {
  const tests = visit?.tests ?? [];
  const at = (value: string): string => {
    const day = toISODateFromApi(value);
    if (!day) return '';
    return (day === shownDay && formatRecordTime(value)) || formatRecordDate(value, months);
  };
  const doctor = latestOf((visit?.steps ?? []).filter(step => step?.kind === 'Consultation').map(step => step?.at));
  const pending = tests.filter(isPendingTest);
  const onTime = pending.length > 0 && pending.every(test => !test?.isOverdue && timeOf(test?.dueAt) >= now);
  const report = !tests.length
    ? ''
    : !pending.length
      ? at(latestOf(tests.map(test => test?.reportAt)))
      : onTime
        ? t('tracker.stopBy', { when: at(latestOf(pending.map(test => test?.dueAt))) })
        : '';
  return [
    at(doctor),
    at(earliestOf(tests.map(test => test?.collectedAt))),
    at(earliestOf(tests.map(test => test?.atLabAt))),
    report,
  ];
};

/** A step's icon on the visit's timeline. */
export const stepIconOf = (step: TrackerStep | null | undefined): string => {
  const title = (step?.title ?? '').toLowerCase();
  if (title.includes('refund')) return 'cash-refund';
  if (title.includes('finalized')) return 'file-check-outline';
  switch (step?.kind) {
    case 'Registration':
      return 'account-check-outline';
    case 'Appointment':
      return 'calendar-check-outline';
    case 'Consultation':
      return 'stethoscope';
    case 'Billing':
      return 'receipt';
    case 'Payment':
      return 'cash';
    case 'Sample':
      return 'water-outline';
    case 'Lab':
      return 'flask-outline';
    case 'Imaging':
      return 'radiology-box-outline';
    case 'Delivery':
      return 'file-send-outline';
    default:
      return 'circle-medium';
  }
};

/**
 * A short meter of reports: a cell a test, at most `max` (then each cell is a
 * share), the ready ones filled. A share never reads as none or all unless it is.
 */
export const meterOf = (
  ready: number | null | undefined,
  total: number | null | undefined,
  max = 6,
): { cells: number; filled: number } => {
  const count = Math.max(0, Math.floor(Number(total) || 0));
  if (!count) return { cells: 0, filled: 0 };
  const done = Math.min(count, Math.max(0, Math.floor(Number(ready) || 0)));
  const cells = Math.min(count, Math.max(1, Math.floor(max)));
  if (done === 0) return { cells, filled: 0 };
  if (done === count) return { cells, filled: cells };
  return { cells, filled: Math.min(cells - 1, Math.max(1, Math.round((done / count) * cells))) };
};

const VIOLET = {
  light: { color: '#7048E8', tint: '#F0EBFF' },
  dark: { color: '#B197FC', tint: '#261E3D' },
};

/** A test's colours by kind: a scan or X-ray violet, a lab test the tracker's blue. */
export const testToneOf = (test: TrackerTest | null | undefined, isDark?: boolean) =>
  /radiology|imaging/i.test(test?.type ?? '') ? VIOLET[isDark ? 'dark' : 'light'] : trackerTone('progress', isDark);

/**
 * The Home card when no visit is going on: the newest registration's last
 * word ("All reports collected" over "Last update 26 Nov 2026"), with the
 * name when the account has more than one person. Nothing without anyone.
 */
export const trackerRestOf = (
  people: TrackerPerson[] | null | undefined,
  today: string,
  months: string[],
  t: Translate,
): { headline: string; note: string; done: boolean } => {
  const person = people?.[0];
  if (!person) return { headline: '', note: '', done: false };
  const current = stageOf(person?.whereNow, dayKindOf(latestDayOf(person), today));
  const name = (people?.length ?? 0) > 1 ? person?.patientName ?? '' : '';
  return {
    headline: stageText(current, t),
    note: [name, personNoteOf(person, months, t)].filter(Boolean).join(' · '),
    done: current.tone === 'done',
  };
};
