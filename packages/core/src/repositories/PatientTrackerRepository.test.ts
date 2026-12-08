import apiRequest from '../network/apiRequest';
import { ENDPOINTS } from '../network/endpoints';
import { PatientTrackerRepository } from './PatientTrackerRepository';

jest.mock('../network/apiRequest', () => ({ __esModule: true, default: jest.fn() }));

const request = apiRequest as jest.MockedFunction<typeof apiRequest>;

describe('PatientTrackerRepository.getPeople', () => {
  beforeEach(() => request.mockReset());

  it('reads every registration on the account, with a bare 403 kept as an answer', async () => {
    request.mockResolvedValueOnce({
      total: 2,
      rows: [
        {
          patientId: 2339,
          uhid: 'REG-2026-0205',
          patientName: 'Md Jahed Hossain',
          lastAt: '2026-12-02T16:26:04.83',
          testTotal: 3,
          testReported: 1,
          testDelivered: 0,
          whereNow: { group: 'InLab', code: 'InLab', label: 'Received at lab', room: '302', items: 'Lipid Profile' },
        },
        { patientId: 0, patientName: 'No id' },
      ],
    });

    const people = await PatientTrackerRepository.getPeople();

    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ url: ENDPOINTS.patientTrackerList, method: 'GET', quietForbidden: true }),
    );
    expect(people).toEqual([
      {
        patientId: 2339,
        uhid: 'REG-2026-0205',
        patientName: 'Md Jahed Hossain',
        lastAt: '2026-12-02T16:26:04.83',
        testTotal: 3,
        testReported: 1,
        testDelivered: 0,
        whereNow: { group: 'InLab', code: 'InLab', label: 'Received at lab', room: '302', items: 'Lipid Profile' },
      },
    ]);
  });

  it('fills a row the backend left short', async () => {
    request.mockResolvedValueOnce({ rows: [{ patientId: 5 }] });
    const [person] = await PatientTrackerRepository.getPeople();
    expect(person).toEqual({
      patientId: 5,
      uhid: '',
      patientName: '',
      lastAt: '',
      testTotal: 0,
      testReported: 0,
      testDelivered: 0,
      whereNow: { group: '', code: '', label: '', room: '', items: '' },
    });
  });

  it('fails on a reply with no row list', async () => {
    request.mockResolvedValueOnce({ message: 'oops' });
    await expect(PatientTrackerRepository.getPeople()).rejects.toThrow('Unexpected tracker response');
  });
});

describe('PatientTrackerRepository.getVisit', () => {
  beforeEach(() => request.mockReset());

  it('asks for one day, and every visit when no day is given', async () => {
    request.mockResolvedValue({ patientId: 2339 });

    await PatientTrackerRepository.getVisit(2339, '2026-12-02');
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: ENDPOINTS.patientTrackerDetail,
        params: { patientId: 2339, date: '2026-12-02' },
        quietForbidden: true,
      }),
    );

    await PatientTrackerRepository.getVisit(2339);
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ params: { patientId: 2339 } }));
  });

  it('lays every bill’s tests out in order and keeps the steps without staff names', async () => {
    request.mockResolvedValueOnce({
      patientId: 2339,
      uhid: 'REG-2026-0205',
      patientName: 'Md Jahed Hossain',
      date: '2026-12-02',
      visitDates: ['2026-12-02', '2026-11-25'],
      testCount: 2,
      pendingReports: 1,
      whereNow: { group: 'InLab', code: 'ResultEntry', label: 'Result entry in progress', room: null, items: 'CBC' },
      bills: [
        {
          billId: 1,
          billCode: 'BILL-1',
          tests: [
            {
              billRowId: 11,
              testName: 'CBC',
              type: 'Pathology',
              room: '302',
              statusCode: 'ResultEntry',
              status: 'Result entry in progress',
              collectedAt: '2026-12-02T10:35:00',
              atLabAt: '2026-12-02T11:05:00',
              reportAt: null,
              deliveredAt: null,
              dueAt: '2026-12-02T16:00:00',
              isOverdue: false,
            },
          ],
        },
        { billId: 2, billCode: 'BILL-2', tests: [{ billRowId: 21, testName: 'Chest X-ray', isOverdue: true }] },
      ],
      visits: [{ date: '2026-12-02', doctors: ['Dr. A', null], bills: 2, tests: 2, delivered: 0 }],
      journey: [
        {
          at: '2026-12-02T10:10:00',
          kind: 'Payment',
          title: 'Payment received',
          detail: 'Payment(cash)',
          place: 'Cash counter • BILL-1',
          by: 'Cashier Karim',
          amount: 2450,
          gapMinutes: 2,
        },
      ],
    });

    const visit = await PatientTrackerRepository.getVisit(2339, '2026-12-02');

    expect(visit.whereNow.room).toBe('');
    expect(visit.visitDates).toEqual(['2026-12-02', '2026-11-25']);
    expect(visit.tests.map(test => test.billRowId)).toEqual([11, 21]);
    expect(visit.tests[0]).toMatchObject({ reportAt: '', dueAt: '2026-12-02T16:00:00', isOverdue: false });
    expect(visit.tests[1]).toMatchObject({ testName: 'Chest X-ray', statusCode: '', isOverdue: true });
    expect(visit.visits).toEqual([{ date: '2026-12-02', doctors: ['Dr. A'], tests: 2, delivered: 0 }]);
    expect(visit.steps).toEqual([
      {
        at: '2026-12-02T10:10:00',
        kind: 'Payment',
        title: 'Payment received',
        detail: 'Payment(cash)',
        place: 'Cash counter • BILL-1',
        amount: 2450,
      },
    ]);
    expect(JSON.stringify(visit)).not.toContain('Cashier Karim');
  });

  it('fails on a reply that is not an object', async () => {
    request.mockResolvedValueOnce([]);
    await expect(PatientTrackerRepository.getVisit(1)).rejects.toThrow('Unexpected tracker response');
  });
});
