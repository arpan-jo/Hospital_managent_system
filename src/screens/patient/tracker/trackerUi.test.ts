import { TrackerPerson, TrackerStep, TrackerTest, TrackerVisit, TrackerWhereNow } from '@app/core';
import {
  captionKeyOf,
  cardHintOf,
  dayKindOf,
  dayText,
  dayTileOf,
  hasOpenReports,
  initialsOf,
  isLiveVisit,
  latestDayOf,
  personNoteOf,
  roomText,
  stageOf,
  stageText,
  stepNoteOf,
  stepTimeText,
  pickVisitDay,
  stepTitleOf,
  testIconOf,
  testStatusOf,
  testWhenOf,
  trackerCardOf,
  visitDaysOf,
  whenText,
} from './trackerUi';

jest.mock('@app/core', () => jest.requireActual('../../../../packages/core/src/utils/format'));

/** Echoes the key and its values, so a test sees which words were picked and what went in. */
const t = (key: string, options?: Record<string, unknown>) =>
  options ? `${key} ${JSON.stringify(options)}` : key;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TODAY = '2026-12-08';

const where = (fields: Partial<TrackerWhereNow>): TrackerWhereNow => ({
  group: '',
  code: '',
  label: '',
  room: '',
  items: '',
  ...fields,
});

const test_ = (fields: Partial<TrackerTest>): TrackerTest => ({
  billRowId: 1,
  testName: 'CBC',
  type: 'Pathology',
  room: '',
  statusCode: 'InLab',
  status: 'Received at lab',
  collectedAt: '',
  atLabAt: '',
  reportAt: '',
  deliveredAt: '',
  dueAt: '',
  isOverdue: false,
  ...fields,
});

const step = (fields: Partial<TrackerStep>): TrackerStep => ({
  at: '2026-12-08T10:00:00',
  kind: '',
  title: '',
  detail: '',
  place: '',
  amount: null,
  ...fields,
});

describe('stageOf', () => {
  it('asks for the sample, naming the room when there is one', () => {
    const current = stageOf(where({ group: 'WaitingSample', code: 'WaitingSample', room: '105' }));
    expect(current).toMatchObject({ headlineKey: 'tracker.now.waitingSample', tone: 'waiting', step: 1 });
    expect(current).toMatchObject({ hintKey: 'tracker.hint.sampleRoom', withRoom: true });
    expect(stageOf(where({ group: 'WaitingSample', code: 'WaitingSample' })).hintKey).toBe('tracker.hint.sample');
  });

  it('reads every lab stage as "in the lab", on the third step', () => {
    ['SampleCollected', 'SentToLab', 'Outsourced', 'InLab', 'ResultEntry'].forEach(code => {
      expect(stageOf(where({ group: 'InLab', code }))).toMatchObject({ headlineKey: 'tracker.now.inLab', step: 2 });
    });
  });

  it('splits imaging into waiting, being done and the report being written', () => {
    expect(stageOf(where({ group: 'Imaging', code: 'WaitingImaging' }))).toMatchObject({
      headlineKey: 'tracker.now.waitingImaging',
      step: 1,
    });
    expect(stageOf(where({ group: 'Imaging', code: 'AtImaging' })).headlineKey).toBe('tracker.now.atImaging');
    expect(stageOf(where({ group: 'Imaging', code: 'Reporting' }))).toMatchObject({
      headlineKey: 'tracker.now.reporting',
      step: 2,
    });
  });

  it('sends the patient to collect a finished report, and is done when all are delivered', () => {
    expect(stageOf(where({ group: 'ReadyDelivery', code: 'Finalized', room: '101' }))).toMatchObject({
      headlineKey: 'tracker.now.ready',
      tone: 'ready',
      step: 3,
      hintKey: 'tracker.hint.collectRoom',
    });
    expect(stageOf(where({ group: 'AllDelivered', code: 'AllDelivered' }))).toMatchObject({
      headlineKey: 'tracker.now.allDone',
      step: 4,
    });
  });

  it('reads the OPD step from the backend words, with no bar', () => {
    expect(stageOf(where({ group: 'Opd', code: 'Opd', label: 'Waiting for doctor' }))).toMatchObject({
      headlineKey: 'tracker.now.waitingDoctor',
      step: -1,
    });
    expect(stageOf(where({ group: 'Opd', code: 'Opd', label: 'Seen by doctor' })).headlineKey).toBe(
      'tracker.now.seenDoctor',
    );
  });

  it('does not say "waiting for the doctor" on a past or future day', () => {
    const queued = where({ group: 'Opd', code: 'Opd', label: 'Waiting for doctor' });
    expect(stageOf(queued, 'past')).toMatchObject({ headlineKey: 'tracker.now.pastAppointment', tone: 'neutral' });
    expect(stageOf(where({ group: 'Opd', code: 'Opd', label: 'With doctor' }), 'past').headlineKey).toBe(
      'tracker.now.pastAppointment',
    );
    expect(stageOf(queued, 'future').headlineKey).toBe('tracker.now.upcomingAppointment');
    expect(stageOf(queued, 'all').headlineKey).toBe('tracker.now.waitingDoctor');
    expect(stageOf(where({ group: 'Opd', code: 'Opd', label: 'Seen by doctor' }), 'past').headlineKey).toBe(
      'tracker.now.seenDoctor',
    );
  });

  it('falls back to the backend label for a stage the app does not know', () => {
    const current = stageOf(where({ group: 'Pharmacy', code: 'Pharmacy', label: 'At pharmacy' }));
    expect(current.headlineKey).toBe('');
    expect(stageText(current, t)).toBe('At pharmacy');
  });

  it('survives a missing where-now', () => {
    expect(stageOf(undefined)).toMatchObject({ headlineKey: '', step: -1, label: '' });
  });
});

describe('roomText', () => {
  it('words a bare number as a room and keeps a named one', () => {
    expect(roomText('105', t)).toBe('tracker.room {"room":"105"}');
    expect(roomText('X-Ray Room 2', t)).toBe('X-Ray Room 2');
    expect(roomText('  ', t)).toBe('');
  });
});

describe('testStatusOf', () => {
  it('ranks collected over ready over late', () => {
    expect(testStatusOf(test_({ deliveredAt: '2026-12-08T15:00:00', isOverdue: true })).key).toBe(
      'tracker.test.collected',
    );
    expect(testStatusOf(test_({ reportAt: '2026-12-08T14:00:00', isOverdue: true })).key).toBe('tracker.test.ready');
    expect(testStatusOf(test_({ isOverdue: true }))).toEqual({ key: 'tracker.test.late', tone: 'late' });
  });

  it('tells waiting, in the lab and an imaging report being written apart', () => {
    expect(testStatusOf(test_({ statusCode: 'WaitingSample' })).key).toBe('tracker.test.waiting');
    expect(testStatusOf(test_({ statusCode: 'ResultEntry' })).key).toBe('tracker.test.inLab');
    expect(testStatusOf(test_({ type: 'Radiology', statusCode: 'Reporting' })).key).toBe('tracker.test.preparing');
  });
});

describe('whenText', () => {
  it('says today and tomorrow in words, and dates anything else', () => {
    expect(whenText('2026-12-08T16:00:00', TODAY, MONTHS, t)).toBe('tracker.todayAt {"time":"4:00 PM"}');
    expect(whenText('2026-12-09T12:00:00', TODAY, MONTHS, t)).toBe('tracker.tomorrowAt {"time":"12:00 PM"}');
    expect(whenText('2026-11-25T09:30:00', TODAY, MONTHS, t)).toBe('25 Nov 2026, 9:30 AM');
  });

  it('rolls tomorrow over a month end', () => {
    expect(whenText('2026-12-01T08:00:00', '2026-11-30', MONTHS, t)).toBe('tracker.tomorrowAt {"time":"8:00 AM"}');
  });

  it('gives a bare date as a date and nothing for nothing', () => {
    expect(whenText('2026-11-25', TODAY, MONTHS, t)).toBe('25 Nov 2026');
    expect(whenText('', TODAY, MONTHS, t)).toBe('');
  });
});

describe('testWhenOf', () => {
  it('says when the report will be ready, or that it is late', () => {
    expect(testWhenOf(test_({ dueAt: '2026-12-08T16:00:00' }), TODAY, MONTHS, t)).toContain('tracker.when.readyBy');
    expect(testWhenOf(test_({ dueAt: '2026-12-08T11:30:00', isOverdue: true }), TODAY, MONTHS, t)).toContain(
      'tracker.when.wasDue',
    );
  });

  it('says when it became ready or was collected, and nothing with no times', () => {
    expect(testWhenOf(test_({ reportAt: '2026-12-08T14:00:00' }), TODAY, MONTHS, t)).toContain('tracker.when.readyAt');
    expect(testWhenOf(test_({ deliveredAt: '2026-12-08T15:00:00' }), TODAY, MONTHS, t)).toContain(
      'tracker.when.collected',
    );
    expect(testWhenOf(test_({}), TODAY, MONTHS, t)).toBe('');
  });
});

describe('day', () => {
  it('tells today, a past day and a future day apart', () => {
    expect(dayKindOf('2026-12-08', TODAY)).toBe('today');
    expect(dayKindOf('2026-12-08T09:30:00', TODAY)).toBe('today');
    expect(dayKindOf('2026-11-25', TODAY)).toBe('past');
    expect(dayKindOf('2026-12-20', TODAY)).toBe('future');
    expect(dayKindOf('', TODAY)).toBe('all');
    expect(dayKindOf(undefined, TODAY)).toBe('all');
    expect(dayKindOf('junk', TODAY)).toBe('all');
  });

  it('opens today, else the most recent day, and a coming day only when nothing else is there', () => {
    expect(pickVisitDay(['2026-12-20', TODAY, '2026-11-25'], TODAY)).toBe(TODAY);
    // The list's lastAt said the 25th (a booking made that day); the visit was the 26th.
    expect(pickVisitDay(['2026-11-26', '2026-11-25', '2026-11-17'], TODAY)).toBe('2026-11-26');
    expect(pickVisitDay(['2026-12-20', '2026-11-17', '2026-11-26'], TODAY)).toBe('2026-11-26');
    expect(pickVisitDay(['2027-01-05', '2026-12-20'], TODAY)).toBe('2026-12-20');
    expect(pickVisitDay([], TODAY)).toBe('');
    expect(pickVisitDay(null, TODAY)).toBe('');
    expect(pickVisitDay(['', 'junk', null], TODAY)).toBe('');
  });

  it('lists every visit day newest first, with the backend summary where there is one', () => {
    const all = {
      visitDates: ['2026-11-17', '2026-11-26', '2026-11-25', '2026-11-26'],
      visits: [{ date: '2026-11-26', doctors: ['Dr. Aysha Akther'], tests: 3, delivered: 1 }],
    } as unknown as TrackerVisit;
    expect(visitDaysOf(all)).toEqual([
      { date: '2026-11-26', doctors: ['Dr. Aysha Akther'], tests: 3, delivered: 1 },
      { date: '2026-11-25', doctors: [], tests: 0, delivered: 0 },
      { date: '2026-11-17', doctors: [], tests: 0, delivered: 0 },
    ]);
    expect(visitDaysOf(null)).toEqual([]);
  });

  it('marks a day that still has a report to collect', () => {
    expect(hasOpenReports({ date: TODAY, doctors: [], tests: 3, delivered: 1 })).toBe(true);
    expect(hasOpenReports({ date: TODAY, doctors: [], tests: 2, delivered: 2 })).toBe(false);
    expect(hasOpenReports({ date: TODAY, doctors: [], tests: 0, delivered: 0 })).toBe(false);
    expect(hasOpenReports(undefined)).toBe(false);
  });

  it('writes a strip tile and the day in words', () => {
    // 2026-11-26 is a Thursday (days.4).
    expect(dayTileOf('2026-11-26', TODAY, MONTHS, t)).toEqual({ top: 'days.4', day: '26', month: 'Nov' });
    expect(dayTileOf(TODAY, TODAY, MONTHS, t)).toEqual({ top: 'tracker.today', day: '8', month: 'Dec' });
    expect(dayTileOf('', TODAY, MONTHS, t)).toEqual({ top: '', day: '', month: '' });
    expect(dayText('2026-11-26', TODAY, MONTHS, t)).toBe('days.4, 26 Nov 2026');
    expect(dayText(TODAY, TODAY, MONTHS, t)).toBe('tracker.today');
    expect(dayText('', TODAY, MONTHS, t)).toBe('');
  });

  it('picks the caption for the day', () => {
    expect(captionKeyOf('today')).toBe('tracker.rightNow');
    expect(captionKeyOf('all')).toBe('tracker.rightNow');
    expect(captionKeyOf('past')).toBe('tracker.lastUpdate');
    expect(captionKeyOf('future')).toBe('tracker.upcoming');
  });
});

describe('steps', () => {
  it('gives an X-ray or scan its own icon', () => {
    expect(testIconOf(test_({ type: 'Radiology' }))).toBe('radiology-box-outline');
    expect(testIconOf(test_({ type: 'Pathology' }))).toBe('test-tube');
    expect(testIconOf(undefined)).toBe('test-tube');
  });

  it('shows only the time for a step on the visit day, and the date too otherwise', () => {
    expect(stepTimeText(step({ at: '2026-11-25T13:16:00' }), '2026-11-25', MONTHS)).toBe('1:16 PM');
    expect(stepTimeText(step({ at: '2026-11-27T09:05:00' }), '2026-11-25', MONTHS)).toBe('27 Nov 2026\n9:05 AM');
    expect(stepTimeText(step({ at: '2026-11-27T09:05:00' }), '', MONTHS)).toBe('27 Nov 2026\n9:05 AM');
    expect(stepTimeText(step({ at: '' }), '2026-11-25', MONTHS)).toBe('');
  });

  it('puts the backend titles in plain words, and keeps a new one as sent', () => {
    expect(stepTitleOf(step({ title: 'Sample received at lab' }), t)).toBe('tracker.step.sampleAtLab');
    expect(stepTitleOf(step({ title: 'Radiology report delivered' }), t)).toBe('tracker.step.reportCollected');
    expect(stepTitleOf(step({ title: 'Vaccine given' }), t)).toBe('Vaccine given');
  });

  it('notes the amount, the doctor or the tests — never who on the staff did it', () => {
    expect(stepNoteOf(step({ kind: 'Payment', amount: 2450, detail: 'Payment(cash)' }))).toBe('৳2,450');
    expect(stepNoteOf(step({ kind: 'Payment', amount: -500 }))).toBe('৳500');
    expect(stepNoteOf(step({ kind: 'Consultation', place: 'Dr. Farhana Akter • Medicine' }))).toBe(
      'Dr. Farhana Akter • Medicine',
    );
    expect(stepNoteOf(step({ kind: 'Lab', detail: 'Haematology • 2 test(s) • CBC, ESR' }))).toBe('CBC, ESR');
    expect(stepNoteOf(step({ kind: 'Sample', detail: 'CBC' }))).toBe('CBC');
    expect(stepNoteOf(step({ kind: 'Registration', detail: 'UHID 2611' }))).toBe('');
  });
});

describe('people', () => {
  const person = (fields: Partial<TrackerPerson>): TrackerPerson => ({
    patientId: 1,
    uhid: '2611',
    patientName: 'Rahim Uddin',
    lastAt: '2026-12-08T11:40:00',
    testTotal: 0,
    testReported: 0,
    testDelivered: 0,
    whereNow: where({}),
    ...fields,
  });

  it('counts ready reports while some are pending, else gives the last visit', () => {
    expect(personNoteOf(person({ testTotal: 3, testReported: 1, whereNow: where({ group: 'InLab' }) }), MONTHS, t)).toBe(
      'tracker.reportsReady {"ready":1,"total":3}',
    );
    expect(personNoteOf(person({ testTotal: 2, whereNow: where({ group: 'AllDelivered' }) }), MONTHS, t)).toBe(
      'tracker.lastUpdateOn {"date":"8 Dec 2026"}',
    );
    expect(personNoteOf(person({ lastAt: '' }), MONTHS, t)).toBe('');
  });

  it('opens on the day of the latest activity', () => {
    expect(latestDayOf(person({}))).toBe('2026-12-08');
    expect(latestDayOf(null)).toBe('');
  });

  it('makes a two-letter badge', () => {
    expect(initialsOf('Rahim Uddin')).toBe('RU');
    expect(initialsOf('Md. Abdul Karim')).toBe('MK');
    expect(initialsOf('ayesha')).toBe('A');
    expect(initialsOf('')).toBe('?');
  });
});

describe('Home card', () => {
  const person = (fields: Partial<TrackerPerson>): TrackerPerson => ({
    patientId: 1,
    uhid: '2611',
    patientName: 'Rahim Uddin',
    lastAt: '2026-12-08T11:40:00',
    testTotal: 2,
    testReported: 0,
    testDelivered: 0,
    whereNow: where({ group: 'InLab', code: 'InLab' }),
    ...fields,
  });

  it('counts a visit with tests on the way, or a report at the desk, as going on for a week after its last step', () => {
    expect(isLiveVisit(person({}), TODAY)).toBe(true);
    expect(isLiveVisit(person({ whereNow: where({ code: 'WaitingSample' }) }), TODAY)).toBe(true);
    expect(isLiveVisit(person({ whereNow: where({ group: 'ReadyDelivery', code: 'Finalized' }) }), TODAY)).toBe(true);
    expect(isLiveVisit(person({ lastAt: '2026-12-01T09:00:00' }), TODAY)).toBe(true);
    expect(isLiveVisit(person({ lastAt: '2026-11-30T09:00:00' }), TODAY)).toBe(false);
  });

  it('leaves out finished visits, bare registrations and anything unreadable', () => {
    expect(isLiveVisit(person({ whereNow: where({ group: 'AllDelivered' }) }), TODAY)).toBe(false);
    expect(isLiveVisit(person({ whereNow: where({ group: 'Registered' }) }), TODAY)).toBe(false);
    expect(isLiveVisit(person({ lastAt: '' }), TODAY)).toBe(false);
    expect(isLiveVisit(null, TODAY)).toBe(false);
  });

  it("counts the doctor's queue only on the day itself", () => {
    const queued = where({ group: 'Opd', code: 'Opd', label: 'Waiting for doctor' });
    expect(isLiveVisit(person({ whereNow: queued }), TODAY)).toBe(true);
    expect(isLiveVisit(person({ whereNow: where({ ...queued, label: 'With doctor' }) }), TODAY)).toBe(true);
    expect(isLiveVisit(person({ whereNow: where({ ...queued, label: 'Seen by doctor' }) }), TODAY)).toBe(false);
    expect(isLiveVisit(person({ whereNow: queued, lastAt: '2026-12-07T18:00:00' }), TODAY)).toBe(false);
    expect(isLiveVisit(person({ whereNow: queued, lastAt: '2026-12-09T10:00:00' }), TODAY)).toBe(false);
  });

  it('shows the newest visit going on and counts the rest', () => {
    const done = person({ patientId: 1, whereNow: where({ group: 'AllDelivered' }) });
    const abir = person({ patientId: 2, patientName: 'Abir' });
    const rahim = person({ patientId: 3, lastAt: '2026-12-06T10:00:00' });
    expect(trackerCardOf([done, abir, rahim], TODAY)).toEqual({ person: abir, day: 'today', more: 1 });
    expect(trackerCardOf([rahim], TODAY)).toEqual({ person: rahim, day: 'past', more: 0 });
    expect(trackerCardOf([done], TODAY)).toEqual({ person: null, day: 'all', more: 0 });
    expect(trackerCardOf(null, TODAY)).toEqual({ person: null, day: 'all', more: 0 });
  });

  it('keeps only the hints that send the patient somewhere', () => {
    const sample = stageOf(where({ code: 'WaitingSample', room: '105' }));
    expect(cardHintOf(sample, '105', t)).toBe('tracker.hint.sampleRoom {"room":"tracker.room {\\"room\\":\\"105\\"}"}');
    expect(cardHintOf(stageOf(where({ group: 'ReadyDelivery' })), '', t)).toBe('tracker.hint.collect {"room":""}');
    expect(cardHintOf(stageOf(where({ code: 'InLab' })), '', t)).toBe('');
    expect(cardHintOf(stageOf(where({ group: 'AllDelivered' })), '', t)).toBe('');
    expect(cardHintOf(null, '', t)).toBe('');
  });
});
