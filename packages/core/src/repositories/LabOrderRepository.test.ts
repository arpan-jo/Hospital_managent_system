import apiRequest from '../network/apiRequest';
import {
  LabOrder,
  LabOrderRepository,
  LabTestItem,
  canCancelLabOrder,
  hasCollectorArrived,
  isActiveLabOrder,
  labOrderStepAt,
  labOrderStepIndex,
  labOrderTotals,
  mergeInstruments,
  showsLabOrderOtp,
  toLabOrder,
} from './LabOrderRepository';

jest.mock('../network/apiRequest', () => ({ __esModule: true, default: jest.fn() }));

const request = apiRequest as jest.MockedFunction<typeof apiRequest>;

const labTest = (over: Partial<LabTestItem>): LabTestItem => ({
  itemId: 1,
  itemName: 'CBC',
  itemCode: '',
  price: 400,
  kind: 'pathology',
  instruments: [],
  homeCollection: true,
  fasting: '',
  patientInstruction: '',
  sampleType: '',
  container: '',
  category: '',
  ...over,
});

describe('mergeInstruments', () => {
  it('counts a shared tube once and an unshared line every time', () => {
    const tube = { itemId: 90, itemName: 'EDTA tube', price: 20, shareKey: 'c:90:1:2' };
    const needle = { itemId: 91, itemName: 'Needle', price: 10, shareKey: null };
    const lines = mergeInstruments([
      labTest({ itemId: 1, instruments: [tube, needle] }),
      labTest({ itemId: 2, instruments: [tube, needle] }),
    ]);
    expect(lines.map(line => line.itemName)).toEqual(['EDTA tube', 'Needle', 'Needle']);
  });

  it('is empty for nothing', () => {
    expect(mergeInstruments(null)).toEqual([]);
  });
});

describe('labOrderTotals', () => {
  it('adds the tests, their instruments and the charge', () => {
    const totals = labOrderTotals(
      [
        labTest({ price: 400, instruments: [{ itemId: 90, itemName: 'Tube', price: 20, shareKey: 'k' }] }),
        labTest({ itemId: 2, price: 600, instruments: [{ itemId: 90, itemName: 'Tube', price: 20, shareKey: 'k' }] }),
      ],
      150,
    );
    expect(totals).toMatchObject({ tests: 1000, instruments: 20, fee: 150, total: 1170 });
  });

  it('leaves the charge out until a test is picked', () => {
    expect(labOrderTotals([], 150)).toMatchObject({ fee: 0, total: 0 });
  });
});

describe('order stages', () => {
  it('counts every order but a completed or cancelled one as still going, as the portal does', () => {
    for (const status of ['requested', 'confirmed', 'assigned', 'on_the_way', 'collected', 'in_lab', 'report_ready']) {
      expect(isActiveLabOrder({ status })).toBe(true);
    }
    expect(isActiveLabOrder({ status: 'completed' })).toBe(false);
    expect(isActiveLabOrder({ status: 'cancelled' })).toBe(false);
    expect(isActiveLabOrder(null)).toBe(false);
  });

  it('lets the patient cancel until the collector is on the way, as the backend allows', () => {
    expect(canCancelLabOrder({ status: 'requested' })).toBe(true);
    expect(canCancelLabOrder({ status: 'confirmed' })).toBe(true);
    expect(canCancelLabOrder({ status: 'assigned' })).toBe(true);
    expect(canCancelLabOrder({ status: 'on_the_way' })).toBe(false);
    expect(canCancelLabOrder({ status: 'collected' })).toBe(false);
    expect(canCancelLabOrder(null)).toBe(false);
  });

  it('puts each status on the seven steps of the portal, arrival included', () => {
    expect(labOrderStepIndex({ status: 'requested' })).toBe(0);
    expect(labOrderStepIndex({ status: 'confirmed' })).toBe(0);
    expect(labOrderStepIndex({ status: 'assigned' })).toBe(1);
    expect(labOrderStepIndex({ status: 'on_the_way' })).toBe(2);
    expect(labOrderStepIndex({ status: 'on_the_way', arrivedAt: '2026-11-30T10:05:00' })).toBe(3);
    expect(labOrderStepIndex({ status: 'collected' })).toBe(4);
    expect(labOrderStepIndex({ status: 'in_lab' })).toBe(5);
    expect(labOrderStepIndex({ status: 'report_ready' })).toBe(6);
    expect(labOrderStepIndex({ status: 'completed' })).toBe(6);
    expect(labOrderStepIndex({ status: 'cancelled' })).toBe(-1);
    expect(labOrderStepIndex({ status: 'something_new' })).toBe(-1);
    expect(hasCollectorArrived({ status: 'collected', arrivedAt: '2026-11-30T10:05:00' })).toBe(false);
  });

  it('stamps each step as the portal does', () => {
    const order = {
      createdAt: '2026-11-30T09:00:00',
      acceptedAt: '',
      arrivedAt: '2026-11-30T10:05:00',
      events: [
        { eventType: 'status', status: 'assigned', createdAt: '2026-11-30T09:10:00' },
        { eventType: 'status', status: 'on_the_way', createdAt: '2026-11-30T09:40:00' },
        { eventType: 'status', status: 'on_the_way', createdAt: '2026-11-30T09:55:00' },
        { eventType: 'handover', status: 'collected', createdAt: '2026-11-30T11:00:00' },
      ],
    } as unknown as LabOrder;
    expect(labOrderStepAt(order, 'placed')).toBe('2026-11-30T09:00:00');
    // No acceptance time: the first "assigned" status entry.
    expect(labOrderStepAt(order, 'assigned')).toBe('2026-11-30T09:10:00');
    expect(labOrderStepAt({ ...order, acceptedAt: '2026-11-30T09:12:00' }, 'assigned')).toBe('2026-11-30T09:12:00');
    expect(labOrderStepAt(order, 'on_the_way')).toBe('2026-11-30T09:40:00');
    expect(labOrderStepAt(order, 'arrived')).toBe('2026-11-30T10:05:00');
    // Only status entries count.
    expect(labOrderStepAt(order, 'collected')).toBe('');
  });

  it('shows the door OTP from booking until the sample is taken — at the door too — never without one', () => {
    for (const status of ['requested', 'confirmed', 'assigned', 'on_the_way']) {
      expect(showsLabOrderOtp({ status, otp: '4821' })).toBe(true);
    }
    // The collector is at the door: the notice says to share the OTP below, so it must be there.
    expect(showsLabOrderOtp({ status: 'on_the_way', otp: '4821', arrivedAt: '2026-11-30T10:05:00' } as any)).toBe(true);
    for (const status of ['collected', 'in_lab', 'report_ready', 'completed', 'cancelled']) {
      expect(showsLabOrderOtp({ status, otp: '4821' })).toBe(false);
    }
    expect(showsLabOrderOtp({ status: 'requested', otp: '' })).toBe(false);
    expect(showsLabOrderOtp(null)).toBe(false);
  });

  it('reads the door OTP and the collector times; a hospital visit has no OTP', () => {
    expect(
      toLabOrder({ orderId: 4, status: 'On_The_Way', otp: 4821, acceptedAt: '2026-11-30T09:12:00', arrivedAt: null }),
    ).toMatchObject({ status: 'on_the_way', otp: '4821', acceptedAt: '2026-11-30T09:12:00', arrivedAt: '' });
    expect(toLabOrder({ orderId: 5, otp: null }).otp).toBe('');
  });
});

describe('LabOrderRepository', () => {
  beforeEach(() => request.mockReset());

  it('reads the test list for a registration, with the search only when there is one', async () => {
    request.mockResolvedValueOnce([
      {
        itemId: 5,
        itemName: 'Lipid Profile',
        itemCode: null,
        price: 1200,
        kind: 'pathology',
        instruments: [{ itemId: 90, itemName: 'Tube', price: 20, shareKey: null }, { itemId: 0 }],
      },
      { itemId: 6, itemName: 'X-Ray Chest', price: 500, kind: 'Radiology' },
      { itemId: 0, itemName: 'Broken' },
    ]);

    const items = await LabOrderRepository.getTestItems(2313, '  ');

    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/hms/portal/lab-orders/GetTestItems',
        params: { patientRegistrationId: 2313, skip: 0, take: 50 },
      }),
    );
    expect(items).toHaveLength(2);
    expect(items[0].instruments).toEqual([{ itemId: 90, itemName: 'Tube', price: 20, shareKey: null }]);
    expect(items[1]).toMatchObject({ kind: 'radiology', instruments: [] });

    request.mockResolvedValueOnce([]);
    await LabOrderRepository.getTestItems(2313, ' cbc ');
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ params: { patientRegistrationId: 2313, search: 'cbc', skip: 0, take: 50 } }),
    );

    // A page of a group, as the portal asks: the group as received, take held to 50.
    request.mockResolvedValueOnce([]);
    await LabOrderRepository.getTestItems(2313, '', 'BIO-CHEMISTRY', 20, 500);
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        params: { patientRegistrationId: 2313, category: 'BIO-CHEMISTRY', skip: 20, take: 50 },
      }),
    );
  });

  it('reads what a test needs before a home visit, and whether it can have one', async () => {
    request.mockResolvedValueOnce([
      {
        itemId: 5,
        itemName: 'FBS',
        price: 200,
        homeCollection: true,
        fasting: '8–10 hours',
        patientInstruction: ' No food after 10 pm ',
        sampleType: 'Blood',
        container: 'Grey top',
        category: 'BIO-CHEMISTRY',
      },
      { itemId: 6, itemName: 'Bone marrow', price: 3000, homeCollection: false },
      { itemId: 7, itemName: 'CBC', price: 400 },
    ]);

    const [fbs, marrow, cbc] = await LabOrderRepository.getTestItems(2313);

    expect(fbs).toMatchObject({
      homeCollection: true,
      fasting: '8–10 hours',
      patientInstruction: 'No food after 10 pm',
      sampleType: 'Blood',
      container: 'Grey top',
      category: 'BIO-CHEMISTRY',
    });
    expect(marrow.homeCollection).toBe(false);
    // An older backend sends no flag: every test could be collected at home then.
    expect(cbc).toMatchObject({ homeCollection: true, fasting: '', patientInstruction: '' });
  });

  it('reads the groups and the areas, dropping blanks and rows without an id', async () => {
    request.mockResolvedValueOnce(['BIO-CHEMISTRY', '', null, 'HAEMATOLOGY']);
    expect(await LabOrderRepository.getTestCategories(2313)).toEqual(['BIO-CHEMISTRY', 'HAEMATOLOGY']);

    request.mockResolvedValueOnce([
      { zoneId: 1, zoneName: 'Mirpur', charge: 300, freeAbove: 3000, lat: 23.8, lng: 90.36, radiusKm: 4, status: 'active' },
      { zoneId: 2, zoneName: 'Uttara', charge: null, freeAbove: null, status: 'Coming_Soon' },
      { zoneId: 0, zoneName: 'Broken' },
    ]);
    expect(await LabOrderRepository.getZones(2313)).toEqual([
      { zoneId: 1, zoneName: 'Mirpur', charge: 300, freeAbove: 3000, status: 'active', lat: 23.8, lng: 90.36, radiusKm: 4 },
      { zoneId: 2, zoneName: 'Uttara', charge: 0, freeAbove: 0, status: 'coming_soon', lat: null, lng: null, radiusKm: null },
    ]);
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: '/hms/portal/lab-orders/GetZones', params: { patientRegistrationId: 2313 } }),
    );
  });

  it('previews a coupon on the picked tests and keeps the server reason', async () => {
    request.mockResolvedValueOnce({ ok: false, error: 'This coupon expired on 01 Nov 2026', discount: 0 });

    const preview = await LabOrderRepository.previewCoupon(2313, [5, 0, 6], ' WINTER10 ');

    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/hms/portal/lab-orders/PreviewCoupon',
        method: 'POST',
        data: { patientRegistrationId: 2313, itemIds: [5, 6], code: 'WINTER10' },
      }),
    );
    expect(preview).toEqual({ ok: false, error: 'This coupon expired on 01 Nov 2026', discount: 0 });
  });

  it('places a v2 booking with its area, slot, landmark and coupon', async () => {
    request.mockResolvedValueOnce({ orderId: 13, status: 'requested', otp: '4821' });

    await LabOrderRepository.create({
      patientRegistrationId: 2313,
      itemIds: [5],
      collectionType: 'home',
      address: 'House 6, Road 2',
      phone: '01711000000',
      preferredDate: '2026-12-02',
      preferredTime: '09:00-10:00',
      note: '',
      zoneId: 3,
      slotId: 12,
      landmark: 'Near the mosque',
      addressLabel: 'office',
      couponCode: 'WINTER10',
    });

    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          patientRegistrationId: 2313,
          itemIds: [5],
          collectionType: 'home',
          address: 'House 6, Road 2',
          phone: '01711000000',
          preferredDate: '2026-12-02',
          preferredTime: '09:00-10:00',
          note: null,
          zoneId: 3,
          slotId: 12,
          landmark: 'Near the mosque',
          addressLabel: 'office',
          lat: null,
          lng: null,
          paymentMethod: 'cash',
          couponCode: 'WINTER10',
        },
      }),
    );
  });

  it('places a home collection with the fields the portal sends', async () => {
    request.mockResolvedValueOnce({ orderId: 12, status: 'Requested', items: [], billId: null });

    const order = await LabOrderRepository.create({
      patientRegistrationId: 2313,
      itemIds: [5, 6],
      collectionType: 'home',
      address: 'House 6, Road 2',
      phone: '',
      preferredDate: '2026-11-09',
      preferredTime: '08:00-11:00',
      note: '',
    });

    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/hms/portal/lab-orders/Create',
        method: 'POST',
        data: {
          patientRegistrationId: 2313,
          itemIds: [5, 6],
          collectionType: 'home',
          address: 'House 6, Road 2',
          phone: null,
          preferredDate: '2026-11-09',
          preferredTime: '08:00-11:00',
          note: null,
          zoneId: null,
          slotId: null,
          landmark: null,
          addressLabel: null,
          lat: null,
          lng: null,
          paymentMethod: 'cash',
          couponCode: null,
        },
      }),
    );
    expect(order).toMatchObject({ orderId: 12, status: 'requested', billId: null });
  });

  it('reads the orders and drops one without an id', async () => {
    request.mockResolvedValueOnce([
      {
        orderId: 3,
        status: 'confirmed',
        preferredDate: '2026-11-09T00:00:00',
        billId: 0,
        items: [{ itemId: 5, itemName: 'CBC', price: 400, kind: 'Instrument' }],
        events: [{ eventId: 1, eventType: 'Created', createdAt: '2026-11-08T10:00:00' }],
      },
      { orderId: 0 },
    ]);

    const orders = await LabOrderRepository.getMyOrders();

    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ preferredDate: '2026-11-09', billId: null });
    expect(orders[0].items[0].kind).toBe('instrument');
    expect(orders[0].events[0].eventType).toBe('created');
  });

  it('treats an answer that is not a list as a failure', async () => {
    request.mockResolvedValueOnce({ message: 'nope' });
    await expect(LabOrderRepository.getMyOrders()).rejects.toThrow();
  });

  it('cancels by id in the query', async () => {
    request.mockResolvedValueOnce({ orderId: 3, status: 'cancelled' });

    const order = await LabOrderRepository.cancel(3);

    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/hms/portal/lab-orders/Cancel',
        method: 'PATCH',
        params: { orderId: 3 },
      }),
    );
    expect(order?.status).toBe('cancelled');
  });

  it('reads the v2 order fields the portal shows', async () => {
    request.mockResolvedValueOnce([
      {
        orderId: 7,
        orderCode: 'HC-2611-000007',
        status: 'report_ready',
        landmark: ' Near the mosque ',
        zoneId: 3,
        zoneName: 'Mirpur',
        slotId: 12,
        billId: 55,
        billCode: 'BILL-2611-0055',
        paymentMethod: 'Cash',
        rxFileId: 'rx-blob.pdf',
        rating: 4,
        ratingComment: 'Quick',
      },
      { orderId: 8, rating: null, zoneId: null, slotId: null, billCode: null },
    ]);

    const [full, bare] = await LabOrderRepository.getMyOrders();

    expect(full).toMatchObject({
      orderCode: 'HC-2611-000007',
      landmark: 'Near the mosque',
      zoneId: 3,
      zoneName: 'Mirpur',
      slotId: 12,
      billCode: 'BILL-2611-0055',
      paymentMethod: 'cash',
      rxFileId: 'rx-blob.pdf',
      rating: 4,
      ratingComment: 'Quick',
    });
    expect(bare).toMatchObject({ orderCode: '', rating: 0, zoneId: 0, slotId: 0, billCode: '', rxFileId: '' });
  });

  it('reads a day of slots, leaving the zone out when there is none', async () => {
    request.mockResolvedValueOnce({
      closed: null,
      slots: [
        { slotId: 1, startTime: '09:00:00', endTime: '10:00:00', left: 2, available: true, reason: null },
        { slotId: 2, startTime: '10:00', endTime: '11:00', left: null, available: false, reason: 'Full' },
        { slotId: 0, startTime: '11:00', endTime: '12:00' },
      ],
    });

    const day = await LabOrderRepository.getSlots(2313, '2026-12-02', 0);

    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/hms/portal/lab-orders/GetSlots',
        method: 'GET',
        params: { patientRegistrationId: 2313, date: '2026-12-02' },
      }),
    );
    expect(day).toEqual({
      closed: '',
      slots: [
        { slotId: 1, startTime: '09:00', endTime: '10:00', left: 2, available: true, reason: '' },
        { slotId: 2, startTime: '10:00', endTime: '11:00', left: null, available: false, reason: 'Full' },
      ],
    });

    request.mockResolvedValueOnce({ closed: 'Holiday — no home collection on this day.', slots: null });
    const shut = await LabOrderRepository.getSlots(2313, '2026-12-03', 4);
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ params: { patientRegistrationId: 2313, date: '2026-12-03', zoneId: 4 } }),
    );
    expect(shut).toEqual({ closed: 'Holiday — no home collection on this day.', slots: [] });
  });

  it('reschedules to a slot, or to a fixed window where there are no slots', async () => {
    request.mockResolvedValueOnce({ orderId: 3, status: 'assigned', preferredDate: '2026-12-02' });
    const moved = await LabOrderRepository.reschedule({
      orderId: 3,
      preferredDate: '2026-12-02',
      slotId: 12,
      preferredTime: '08:00-11:00',
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/hms/portal/lab-orders/Reschedule',
        method: 'PATCH',
        data: { orderId: 3, preferredDate: '2026-12-02', slotId: 12, preferredTime: null },
      }),
    );
    expect(moved?.preferredDate).toBe('2026-12-02');

    request.mockResolvedValueOnce(null);
    const unanswered = await LabOrderRepository.reschedule({
      orderId: 3,
      preferredDate: '2026-12-03',
      slotId: null,
      preferredTime: '16:00-19:00',
    });
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: { orderId: 3, preferredDate: '2026-12-03', slotId: null, preferredTime: '16:00-19:00' } }),
    );
    expect(unanswered).toBeNull();
  });

  it('rates with a whole number and a trimmed comment, null when blank', async () => {
    request.mockResolvedValueOnce({ orderId: 3, rating: 5 });
    await LabOrderRepository.rate(3, 4.6, '  Very polite  ');
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/hms/portal/lab-orders/Rate',
        method: 'PATCH',
        data: { orderId: 3, rating: 5, comment: 'Very polite' },
      }),
    );

    request.mockResolvedValueOnce({ orderId: 3, rating: 3 });
    await LabOrderRepository.rate(3, 3, '   ');
    expect(request).toHaveBeenLastCalledWith(expect.objectContaining({ data: { orderId: 3, rating: 3, comment: null } }));
  });

  it('reads the collector position, keeping what is missing as null', async () => {
    request.mockResolvedValueOnce({
      live: true,
      collectorName: 'Rahim',
      collectorLat: 23.8,
      collectorLng: 90.36,
      seenAt: '2026-11-30T10:09:30',
      patientLat: null,
      patientLng: null,
      distanceKm: null,
      etaMinutes: 0,
    });

    const track = await LabOrderRepository.track(3);

    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/hms/portal/lab-orders/Track', method: 'GET', params: { orderId: 3 } }),
    );
    expect(track).toEqual({
      live: true,
      collectorName: 'Rahim',
      collectorLat: 23.8,
      collectorLng: 90.36,
      seenAt: '2026-11-30T10:09:30',
      patientLat: null,
      patientLng: null,
      distanceKm: null,
      etaMinutes: 0,
    });
  });

  it('reads the charge, 0 when none is set', async () => {
    request.mockResolvedValueOnce({ fee: null, feeItemName: null });
    expect(await LabOrderRepository.getInfo(2313)).toEqual({ fee: 0, feeItemName: '' });
  });
});
