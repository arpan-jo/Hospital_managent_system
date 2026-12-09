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
  meterOf,
  reportsEtaOf,
  stepIconOf,
  stopTimesOf,
  testWhenPartsOf,
  trackerRestOf,
  updatedAtText,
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
    expect(whenText('2026-12-08T16:00:00', TODAY, MONTHS, t)).toBe('tracker.todayAt {"time":"4:00\u00A0PM"}');
    expect(whenText('2026-12-09T12:00:00', TODAY, MONTHS, t)).toBe('tracker.tomorrowAt {"time":"12:00\u00A0PM"}');
    expect(whenText('2026-11-25T09:30:00', TODAY, MONTHS, t)).toBe('25 Nov 2026, 9:30\u00A0AM');
  });

  it('rolls tomorrow over a month end', () => {
    expect(whenText('2026-12-01T08:00:00', '2026-11-30', MONTHS, t)).toBe('tracker.tomorrowAt {"time":"8:00\u00A0AM"}');
  });

  it('keeps the time in one piece, so a narrow line breaks before it, not inside it', () => {
    expect(whenText('2026-12-08T13:00:00', TODAY, MONTHS, t)).not.toContain('1:00 PM');
    expect(whenText('2026-12-08T13:00:00', TODAY, MONTHS, t)).toContain('1:00\u00A0PM');
  });

  it('gives a bare date as a date and nothing for nothing', () => {
    expect(whenText('2026-11-25', TODAY, MONTHS, t)).toBe('25 Nov 2026');
    expect(whenText('', TODAY, MONTHS, t)).toBe('');
  });
});

describe('the line under a test', () => {
  /** The whole line, as the screen shows it. */
  const whenLine = (test: TrackerTest) => {
    const { before, when, after } = testWhenPartsOf(test, TODAY, MONTHS, t);
    return `${before}${when}${after}`;
  };

  it('says when the report will be ready, or that it is late', () => {
    expect(whenLine(test_({ dueAt: '2026-12-08T16:00:00' }))).toContain('tracker.when.readyBy');
    expect(whenLine(test_({ dueAt: '2026-12-08T11:30:00', isOverdue: true }))).toContain(
      'tracker.when.wasDue',
    );
  });

  it('says when it became ready or was collected, and nothing with no times', () => {
    expect(whenLine(test_({ reportAt: '2026-12-08T14:00:00' }))).toContain('tracker.when.readyAt');
    expect(whenLine(test_({ deliveredAt: '2026-12-08T15:00:00' }))).toContain(
      'tracker.when.collected',
    );
    expect(whenLine(test_({}))).toBe('');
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

  it('rests on the newest visit\'s last word, with the name only when there is more than one person', () => {
    const done = trackerRestOf(
      [person({ whereNow: where({ group: 'AllDelivered' }), testReported: 2, testDelivered: 2 })],
      TODAY,
      MONTHS,
      t,
    );
    expect(done.headline).toBe('tracker.now.allDone');
    expect(done.note).toContain('tracker.lastUpdateOn');
    expect(done.done).toBe(true);
    const two = trackerRestOf([person({ patientName: 'Karim' }), person({ patientId: 2 })], TODAY, MONTHS, t);
    expect(two.note).toBe('Karim · tracker.reportsReady {"ready":0,"total":2}');
    expect(two.done).toBe(false);
    expect(trackerRestOf([], TODAY, MONTHS, t)).toEqual({ headline: '', note: '', done: false });
    expect(trackerRestOf(null, TODAY, MONTHS, t)).toEqual({ headline: '', note: '', done: false });
  });
});

describe('report times', () => {
  const NOW = new Date('2026-12-08T12:00:00').getTime();
  const visitOf = (fields: Partial<TrackerVisit>) => ({ steps: [], tests: [], ...fields }) as unknown as TrackerVisit;

  it('promises a time only when every report still on the way has one', () => {
    const tests = [
      test_({ dueAt: '2026-12-08T16:00:00' }),
      test_({ dueAt: '2026-12-08T14:00:00' }),
      test_({ reportAt: '2026-12-08T11:00:00' }),
    ];
    const eta = reportsEtaOf(tests, TODAY, MONTHS, t, NOW);
    expect(eta.late).toBe(false);
    expect(eta.text).toContain('tracker.etaReady {"count":2,');
    expect(eta.text).toContain('4:00\u00A0PM');
    expect(reportsEtaOf([...tests, test_({})], TODAY, MONTHS, t, NOW)).toEqual({ text: '', late: false });
  });

  it('counts the late ones, by the lab\'s word or by the clock', () => {
    const tests = [
      test_({ dueAt: '2026-12-08T11:00:00' }),
      test_({ dueAt: '2026-12-08T16:00:00', isOverdue: true }),
      test_({ dueAt: '2026-12-08T17:00:00' }),
    ];
    expect(reportsEtaOf(tests, TODAY, MONTHS, t, NOW)).toEqual({ text: 'tracker.etaLate {"count":2}', late: true });
  });

  it('says nothing once every report is out', () => {
    const tests = [test_({ deliveredAt: '2026-12-08T11:00:00' }), test_({ statusCode: 'Finalized' })];
    expect(reportsEtaOf(tests, TODAY, MONTHS, t, NOW)).toEqual({ text: '', late: false });
    expect(reportsEtaOf(null, TODAY, MONTHS, t, NOW)).toEqual({ text: '', late: false });
  });

  it('says when the card changed: the time today, the date before', () => {
    expect(updatedAtText('2026-12-08T11:30:00', TODAY, MONTHS)).toBe('11:30 AM');
    expect(updatedAtText('2026-11-26T09:00:00', TODAY, MONTHS)).toBe('26 Nov 2026');
    expect(updatedAtText('', TODAY, MONTHS)).toBe('');
    expect(updatedAtText(null, TODAY, MONTHS)).toBe('');
  });

  it('times the four stops: the doctor, the first sample, the first at the lab, the report', () => {
    const visit = visitOf({
      steps: [
        step({ kind: 'Billing', at: '2026-12-08T10:20:00' }),
        step({ kind: 'Consultation', at: '2026-12-08T10:05:00' }),
      ],
      tests: [
        test_({ collectedAt: '2026-12-08T10:40:00', atLabAt: '2026-12-08T11:10:00', dueAt: '2026-12-08T16:00:00' }),
        test_({ collectedAt: '2026-12-08T10:35:00', atLabAt: '2026-12-08T11:00:00', dueAt: '2026-12-08T15:00:00' }),
      ],
    });
    expect(stopTimesOf(visit, TODAY, MONTHS, t, NOW)).toEqual([
      '10:05 AM',
      '10:35 AM',
      '11:00 AM',
      'tracker.stopBy {"when":"4:00 PM"}',
    ]);
  });

  it('gives the last ready time once all are ready, as a date on another day, and no promise when one is late', () => {
    const ready = visitOf({
      tests: [
        test_({ reportAt: '2026-12-08T14:00:00' }),
        test_({ reportAt: '2026-12-10T09:00:00', deliveredAt: '2026-12-10T10:00:00' }),
      ],
    });
    expect(stopTimesOf(ready, TODAY, MONTHS, t, NOW)[3]).toBe('10 Dec 2026');
    const late = visitOf({ tests: [test_({ dueAt: '2026-12-08T11:00:00' }), test_({ dueAt: '2026-12-08T16:00:00' })] });
    expect(stopTimesOf(late, TODAY, MONTHS, t, NOW)).toEqual(['', '', '', '']);
    expect(stopTimesOf(null, TODAY, MONTHS, t, NOW)).toEqual(['', '', '', '']);
  });
});

describe('testWhenPartsOf', () => {
  const english = (key: string, options?: Record<string, unknown>) =>
    key === 'tracker.when.readyBy'
      ? `Ready by ${options?.when}`
      : key === 'tracker.todayAt'
        ? `today, ${options?.time}`
        : key;
  const bangla = (key: string, options?: Record<string, unknown>) =>
    key === 'tracker.when.readyBy' ? `${options?.when}-এর মধ্যে রেডি` : String(options?.time ?? key);

  it('cuts the time out of the words, wherever the language puts it', () => {
    const test = test_({ dueAt: '2026-12-08T16:00:00' });
    expect(testWhenPartsOf(test, TODAY, MONTHS, english)).toEqual({
      before: 'Ready by ',
      when: 'today, 4:00\u00A0PM',
      after: '',
    });
    expect(testWhenPartsOf(test, TODAY, MONTHS, bangla)).toEqual({
      before: '',
      when: '4:00\u00A0PM',
      after: '-এর মধ্যে রেডি',
    });
  });

  it('keeps the words whole when the time is not in them, and gives nothing with no times', () => {
    expect(testWhenPartsOf(test_({ reportAt: '2026-12-08T14:00:00' }), TODAY, MONTHS, english)).toEqual({
      before: 'tracker.when.readyAt',
      when: '',
      after: '',
    });
    expect(testWhenPartsOf(test_({}), TODAY, MONTHS, english)).toEqual({ before: '', when: '', after: '' });
    expect(testWhenPartsOf(null, TODAY, MONTHS, english)).toEqual({ before: '', when: '', after: '' });
  });
});

describe('stepIconOf', () => {
  it('draws each kind of step, and a refund or a finished report by its own', () => {
    expect(stepIconOf(step({ kind: 'Consultation' }))).toBe('stethoscope');
    expect(stepIconOf(step({ kind: 'Sample' }))).toBe('water-outline');
    expect(stepIconOf(step({ kind: 'Payment', title: 'Refund issued' }))).toBe('cash-refund');
    expect(stepIconOf(step({ kind: 'Lab', title: 'Report Finalized' }))).toBe('file-check-outline');
    expect(stepIconOf(step({ kind: 'Something new' }))).toBe('circle-medium');
    expect(stepIconOf(null)).toBe('circle-medium');
  });
});

describe('meterOf', () => {
  it('gives a cell a test, a share past the most, and never shows a part as none or all', () => {
    expect(meterOf(1, 3)).toEqual({ cells: 3, filled: 1 });
    expect(meterOf(0, 3)).toEqual({ cells: 3, filled: 0 });
    expect(meterOf(3, 3)).toEqual({ cells: 3, filled: 3 });
    expect(meterOf(1, 20)).toEqual({ cells: 6, filled: 1 });
    expect(meterOf(19, 20)).toEqual({ cells: 6, filled: 5 });
    expect(meterOf(6, 24, 12)).toEqual({ cells: 12, filled: 3 });
    expect(meterOf(5, 0)).toEqual({ cells: 0, filled: 0 });
    expect(meterOf(null, undefined)).toEqual({ cells: 0, filled: 0 });
  });
});
