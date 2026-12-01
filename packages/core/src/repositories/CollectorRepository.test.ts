import apiRequest from '../network/apiRequest';
import { CollectorRepository, toCollectorJob } from './CollectorRepository';

jest.mock('../network/apiRequest', () => ({ __esModule: true, default: jest.fn() }));

const request = apiRequest as jest.MockedFunction<typeof apiRequest>;
const here = { lat: 23.81, lng: 90.37 };

describe('CollectorRepository', () => {
  beforeEach(() => request.mockReset());

  it('reads who the collector is, and says "not one" on a 404 or 403 only', async () => {
    request.mockResolvedValueOnce({ collectorId: 4, name: 'Md. Emdad Karim', zones: null, checklist: ['A', ''], onDuty: true });
    await expect(CollectorRepository.getMe()).resolves.toEqual({
      collectorId: 4,
      name: 'Md. Emdad Karim',
      zones: '',
      checklist: ['A'],
      onDuty: true,
    });
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/hms/home-collection/collector/Me', method: 'GET' }));

    request.mockRejectedValueOnce(Object.assign(new Error('Not Found'), { status: 404 }));
    await expect(CollectorRepository.getMe()).resolves.toBeNull();

    // A 403 (collector routes outside the backend's patient list) is "not for you" too — asked
    // quietly, so a patient is never told their session ended.
    request.mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { status: 403 }));
    await expect(CollectorRepository.getMe()).resolves.toBeNull();
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ quietForbidden: true }));

    // Offline or a server fault is no answer: it is thrown, not taken as "not a collector".
    request.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { status: undefined }));
    await expect(CollectorRepository.getMe()).rejects.toThrow('Network Error');

    // A 200 that is no collector (a Wi-Fi login page) is a failed read too, never "not a collector".
    request.mockResolvedValueOnce('<html>Sign in to the Wi-Fi</html>');
    await expect(CollectorRepository.getMe()).rejects.toThrow('Unexpected collector Me response');
  });

  it("reads the day's lists, asking for a day only when one is given", async () => {
    request.mockResolvedValueOnce({
      jobs: [{ orderId: 1, orderCode: 'HC-2612-000001', status: 'Assigned', lat: '23.8', lng: null, tubes: [{ tubeId: 3, tests: 'CBC, ESR', barcode: null }] }],
      toHandOver: null,
      cashInHand: 500,
      open: [{ orderId: 0 }],
    });
    const day = await CollectorRepository.getJobs();
    expect(request).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ params: expect.anything() }),
    );
    expect(day.jobs[0]).toMatchObject({ status: 'assigned', lat: 23.8, lng: null, tubes: [{ tubeId: 3, barcode: '', tests: 'CBC, ESR' }] });
    expect(day).toMatchObject({ toHandOver: [], open: [], otherDays: [], history: [], cashInHand: 500 });

    request.mockResolvedValueOnce({});
    await CollectorRepository.getJobs('2026-12-02');
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ params: { date: '2026-12-02' } }));
  });

  it('sends each step with the position only when both halves are real', async () => {
    request.mockResolvedValue({ orderId: 7, orderCode: 'HC-2612-000007', status: 'on_the_way' });

    await CollectorRepository.start(7, here);
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: '/hms/home-collection/collector/Start', method: 'PATCH', data: { orderId: 7, lat: 23.81, lng: 90.37 } }),
    );

    await CollectorRepository.arrive(7, null);
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ data: { orderId: 7 } }));

    await CollectorRepository.verifyOtp(7, ' 4821 ', { lat: NaN, lng: 90 });
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ data: { orderId: 7, otp: '4821' } }));

    await CollectorRepository.accept(7);
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/hms/home-collection/collector/Accept', data: { orderId: 7 } }));

    const claimed = await CollectorRepository.claim(7, here);
    expect(claimed?.orderCode).toBe('HC-2612-000007');
  });

  it('collects with the cash only for an unbilled cash order, and a blank remark as none', async () => {
    request.mockResolvedValue({ orderId: 7, orderCode: 'HC', status: 'collected' });
    await CollectorRepository.collect(7, 450, '  ', here);
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: { orderId: 7, cashCollected: 450, note: null, lat: 23.81, lng: 90.37 } }),
    );
    await CollectorRepository.collect(7, null, 'Left arm');
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ data: { orderId: 7, cashCollected: null, note: 'Left arm' } }));
  });

  it('rejects and fails with the reason, and pings duty only when told', async () => {
    request.mockResolvedValue({ orderId: 7, status: 'requested' });
    await CollectorRepository.reject(7, ' far away ');
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/hms/home-collection/collector/Reject', data: { orderId: 7, note: 'far away' } }));
    await CollectorRepository.fail(7, 'not home', null);
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/hms/home-collection/collector/Fail', data: { orderId: 7, note: 'not home' } }));

    request.mockResolvedValueOnce({ onDuty: true });
    await expect(CollectorRepository.ping(here, true)).resolves.toBe(true);
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: '/hms/home-collection/collector/Ping', method: 'POST', data: { lat: 23.81, lng: 90.37, onDuty: true } }),
    );
    request.mockResolvedValueOnce({ onDuty: false });
    await CollectorRepository.ping(here);
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ data: { lat: 23.81, lng: 90.37 } }));
  });

  it('hands over and keeps the deposit codes or the reason there are none', async () => {
    request.mockResolvedValueOnce({ orders: 2, cash: 900, deposits: ['CD-1', null], depositProblem: null });
    await expect(CollectorRepository.handover()).resolves.toEqual({ orders: 2, cash: 900, deposits: ['CD-1'], depositProblem: '' });
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/hms/home-collection/collector/Handover', method: 'POST' }));

    request.mockResolvedValueOnce({ message: 'SMS sent to 01711000000' });
    await expect(CollectorRepository.sendInvoiceSms(7)).resolves.toBe('SMS sent to 01711000000');
  });

  it('maps a job, keeping what is unknown as empty or null', () => {
    expect(toCollectorJob({ orderId: 9, minCash: 200, minCashPercent: '50', billTotal: null })).toMatchObject({
      orderId: 9,
      minCash: 200,
      minCashPercent: 50,
      billTotal: null,
      cashCollected: null,
      tests: [],
      tubes: [],
      needsOtp: false,
    });
  });
});
