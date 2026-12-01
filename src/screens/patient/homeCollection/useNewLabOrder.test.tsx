// Stable across renders, as the real stores are — a new object each render would re-run the hook's effects.
const mockStores = { toastStore: { show: jest.fn() } };
const mockT = (key: string) => key;
const mockServerMessage = jest.fn((_e?: unknown) => '');

const mockRepos = {
  getAllProfiles: jest.fn(),
  getTestItems: jest.fn(),
  getTestCategories: jest.fn(),
  getInfo: jest.fn(),
  getZones: jest.fn(),
  getSlots: jest.fn(),
  previewCoupon: jest.fn(),
  create: jest.fn(),
};
const mockReadLocation = jest.fn();
const mockReverseGeocode = jest.fn();

// The real rules (totals, phone check, dates), without the network layer behind the repository.
jest.mock('../../../../packages/core/src/network/apiRequest', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@app/core', () => {
  const repo = jest.requireActual('../../../../packages/core/src/repositories/LabOrderRepository');
  const format = jest.requireActual('../../../../packages/core/src/utils/format');
  const phone = jest.requireActual('../../../../packages/core/src/utils/bdPhone');
  return {
    LabOrderRepository: {
      getTestItems: (...args: any[]) => mockRepos.getTestItems(...args),
      getTestCategories: (...args: any[]) => mockRepos.getTestCategories(...args),
      getInfo: (...args: any[]) => mockRepos.getInfo(...args),
      getZones: (...args: any[]) => mockRepos.getZones(...args),
      getSlots: (...args: any[]) => mockRepos.getSlots(...args),
      previewCoupon: (...args: any[]) => mockRepos.previewCoupon(...args),
      create: (...args: any[]) => mockRepos.create(...args),
    },
    PatientRepository: { getAllProfiles: (...args: any[]) => mockRepos.getAllProfiles(...args) },
    labOrderTotals: repo.labOrderTotals,
    isBdMobile: phone.isBdMobile,
    toLocalBdMobile: phone.toLocalBdMobile,
    readLocation: (...args: any[]) => mockReadLocation(...args),
    reverseGeocode: (...args: any[]) => mockReverseGeocode(...args),
    toISODate: format.toISODate,
    to12Hour: format.to12Hour,
    serverMessageOf: (e: unknown) => mockServerMessage(e),
    useStores: () => mockStores,
  };
});
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT }) }));

import React from 'react';
import TestRenderer, { act, ReactTestRenderer } from 'react-test-renderer';
import { useNewLabOrder } from './useNewLabOrder';

const test = (itemId: number, price: number, over: Record<string, unknown> = {}) => ({
  itemId,
  itemName: `Test ${itemId}`,
  price,
  instruments: [],
  homeCollection: true,
  fasting: '',
  ...over,
});
const page = (from: number, count: number) => Array.from({ length: count }, (_, i) => test(from + i, 100));
const slot = (slotId: number, startTime: string, endTime: string, available = true) => ({
  slotId,
  startTime,
  endTime,
  left: available ? 2 : 0,
  available,
  reason: available ? '' : 'Full',
});
const mirpur = { zoneId: 1, zoneName: 'Mirpur', charge: 300, freeAbove: 1000, status: 'active' };
const uttara = { zoneId: 2, zoneName: 'Uttara', charge: 200, freeAbove: 0, status: 'coming_soon' };

let viewModel: ReturnType<typeof useNewLabOrder>;
const Probe = () => {
  viewModel = useNewLabOrder();
  return null;
};

const settle = async (run?: () => unknown) => {
  await act(async () => {
    await run?.();
  });
};

let renderer: ReactTestRenderer | undefined;
const mount = async () => {
  await settle(() => {
    renderer = TestRenderer.create(<Probe />);
  });
  // The search waits for the typing to pause.
  await settle(() => jest.advanceTimersByTime(400));
};

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
  jest.setSystemTime(new Date(2026, 10, 30, 9, 0));
  Object.values(mockRepos).forEach(fn => fn.mockReset());
  mockStores.toastStore.show.mockReset();
  mockServerMessage.mockReset().mockReturnValue('');
  mockRepos.getAllProfiles.mockResolvedValue([
    { registrationId: 1, fullName: 'Al Amin', phone: '01711000000' },
    { registrationId: 2, fullName: 'Rahima', phone: '01811000000' },
  ]);
  mockRepos.getTestItems.mockResolvedValue([test(10, 400)]);
  mockRepos.getTestCategories.mockResolvedValue([]);
  mockRepos.getInfo.mockResolvedValue({ fee: 150 });
  mockRepos.getZones.mockResolvedValue([]);
  mockRepos.getSlots.mockResolvedValue({ closed: '', slots: [] });
  mockReadLocation.mockReset();
  mockReverseGeocode.mockReset().mockResolvedValue(null);
});

afterEach(async () => {
  await settle(() => renderer?.unmount());
  renderer = undefined;
  jest.useRealTimers();
});

describe('useNewLabOrder — whose tests', () => {
  it("drops the old hospital's tests at once, and starts the picks, area and phone afresh", async () => {
    let finishSecondList: (rows: unknown[]) => void = () => {};
    mockRepos.getTestItems.mockImplementation((registrationId: number) =>
      registrationId === 2
        ? new Promise(resolve => {
            finishSecondList = resolve;
          })
        : Promise.resolve([test(10, 400)]),
    );
    mockRepos.getZones.mockResolvedValue([mirpur]);
    await mount();
    expect(viewModel.activeReg).toBe(1);
    expect(viewModel.phone).toBe('01711000000');
    await settle(() => viewModel.toggle(viewModel.catalogue[0]));
    await settle(() => viewModel.pickZone(1));

    await settle(() => viewModel.pickProfile(2));

    expect(viewModel.catalogue).toEqual([]);
    expect(viewModel.isCatalogueLoading).toBe(true);
    expect(viewModel.picked).toEqual([]);
    expect(viewModel.zone).toBeNull();
    expect(viewModel.phone).toBe('01811000000');

    await settle(() => finishSecondList([test(20, 900)]));
    expect(viewModel.catalogue.map(item => item.itemId)).toEqual([20]);
  });
});

describe('useNewLabOrder — profiles', () => {
  it('keeps the picks when the patient taps the profile already chosen', async () => {
    await mount();
    await settle(() => viewModel.toggle(viewModel.catalogue[0]));
    await settle(() => viewModel.pickProfile(1));
    expect(viewModel.picked).toHaveLength(1);
  });

  it('shows a failed profile read with a retry, and says when no profile can book', async () => {
    mockServerMessage.mockReturnValue('Network Error');
    mockRepos.getAllProfiles.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([
      { registrationId: 0, fullName: 'No registration' },
    ]);
    await mount();
    expect(viewModel.profilesError).toBe('Network Error');
    expect(viewModel.hasNoProfile).toBe(false);

    await settle(() => viewModel.retryProfiles());
    expect(viewModel.profilesError).toBeNull();
    expect(viewModel.hasNoProfile).toBe(true);
  });
});

describe('useNewLabOrder — the test list', () => {
  it('reads 20 at a time and asks for the next page from where it stopped', async () => {
    mockRepos.getTestItems.mockResolvedValueOnce(page(1, 20)).mockResolvedValueOnce(page(21, 5));
    await mount();
    expect(mockRepos.getTestItems).toHaveBeenLastCalledWith(1, '', null, 0, 20);
    expect(viewModel.hasMore).toBe(true);

    await settle(() => viewModel.loadMore());

    expect(mockRepos.getTestItems).toHaveBeenLastCalledWith(1, '', null, 20, 20);
    expect(viewModel.catalogue).toHaveLength(25);
    expect(viewModel.hasMore).toBe(false);
  });

  it('never leaves the next page stuck when the list changes while it is out', async () => {
    let finishMore!: (rows: unknown[]) => void;
    mockRepos.getTestItems
      .mockResolvedValueOnce(page(1, 20))
      .mockReturnValueOnce(new Promise(resolve => (finishMore = resolve)))
      .mockResolvedValue(page(101, 20));
    await mount();
    await settle(() => viewModel.loadMore());
    expect(viewModel.isLoadingMore).toBe(true);

    await settle(() => viewModel.setSearch('cbc'));
    await settle(() => jest.advanceTimersByTime(400));
    expect(viewModel.isLoadingMore).toBe(false);
    expect(viewModel.catalogue[0].itemId).toBe(101);

    // The old page comes in late: it is dropped, and more can still be read.
    await settle(() => finishMore(page(21, 20)));
    expect(viewModel.catalogue[0].itemId).toBe(101);
    await settle(() => viewModel.loadMore());
    expect(mockRepos.getTestItems).toHaveBeenLastCalledWith(1, 'cbc', null, 20, 20);
  });

  it('stops at a page with nothing new, and never lists a test twice', async () => {
    mockRepos.getTestItems.mockResolvedValueOnce(page(1, 20)).mockResolvedValueOnce(page(1, 20));
    await mount();
    await settle(() => viewModel.loadMore());
    expect(viewModel.catalogue).toHaveLength(20);
    expect(viewModel.hasMore).toBe(false);
  });

  it('narrows by group, sending it as received', async () => {
    mockRepos.getTestCategories.mockResolvedValue(['BIO-CHEMISTRY', 'HAEMATOLOGY']);
    await mount();
    await settle(() => viewModel.setCategory('BIO-CHEMISTRY'));
    expect(mockRepos.getTestItems).toHaveBeenLastCalledWith(1, '', 'BIO-CHEMISTRY', 0, 20);
    expect(viewModel.categories).toEqual(['BIO-CHEMISTRY', 'HAEMATOLOGY']);
  });

  it('never picks a hospital-only test', async () => {
    mockRepos.getTestItems.mockResolvedValue([test(30, 3000, { homeCollection: false })]);
    await mount();
    await settle(() => viewModel.toggle(viewModel.catalogue[0]));
    expect(viewModel.picked).toEqual([]);
    expect(viewModel.canContinueTests).toBe(false);
  });
});

describe('useNewLabOrder — the charge and the address', () => {
  it("uses the hospital's one charge where it has no areas", async () => {
    await mount();
    await settle(() => viewModel.toggle(viewModel.catalogue[0]));
    expect(viewModel.fee).toBe(150);
    expect(viewModel.totals.total).toBe(550);
    // The tests step shows the tests alone; the charge comes with the area.
    expect(viewModel.subtotal).toBe(400);
  });

  it("charges the picked area's fee, none above its free line, and never books a closed area", async () => {
    mockRepos.getZones.mockResolvedValue([mirpur, uttara]);
    mockRepos.getTestItems.mockResolvedValue([test(10, 400), test(11, 700)]);
    await mount();
    await settle(() => viewModel.toggle(viewModel.catalogue[0]));
    expect(viewModel.fee).toBe(0);

    await settle(() => viewModel.pickZone(2));
    expect(viewModel.zone).toBeNull();

    await settle(() => viewModel.pickZone(1));
    expect(viewModel.fee).toBe(300);

    await settle(() => viewModel.toggle(viewModel.catalogue[1]));
    expect(viewModel.fee).toBe(0);
  });

  it('needs the house and road, a Bangladesh mobile, and an area where there are areas', async () => {
    mockRepos.getZones.mockResolvedValue([mirpur]);
    await mount();
    expect(viewModel.addressMissing).toBe('homeCollection.missing.address');

    await settle(() => viewModel.setAddress('House 6, Road 2'));
    await settle(() => viewModel.setPhone('12345'));
    expect(viewModel.addressMissing).toBe('homeCollection.missing.phone');

    await settle(() => viewModel.setPhone('+880 1711-000000'));
    expect(viewModel.addressMissing).toBe('homeCollection.missing.zone');
    expect(viewModel.canContinueAddress).toBe(false);

    await settle(() => viewModel.pickZone(1));
    expect(viewModel.addressMissing).toBeNull();
    expect(viewModel.canContinueAddress).toBe(true);
  });

  it('holds the address step while the areas cannot be read, and reads them again on retry', async () => {
    mockRepos.getZones
      .mockRejectedValueOnce(Object.assign(new Error('timeout'), { status: undefined }))
      .mockResolvedValue([mirpur]);
    mockServerMessage.mockReturnValue('Server busy, try again.');
    await mount();
    await settle(() => viewModel.setAddress('House 6, Road 2'));
    // No "no areas, branch charge" by mistake: the step says why it waits.
    expect(viewModel.setupError).toBe('Server busy, try again.');
    expect(viewModel.hasZones).toBe(false);
    expect(viewModel.addressMissing).toBe('homeCollection.missing.areasFailed');
    expect(viewModel.canContinueAddress).toBe(false);

    await settle(() => viewModel.retrySetup());
    expect(viewModel.setupError).toBeNull();
    expect(viewModel.hasZones).toBe(true);
    expect(viewModel.addressMissing).toBe('homeCollection.missing.zone');
  });

  it('takes a 404 for the areas as an older backend with none, as the portal does', async () => {
    mockRepos.getZones.mockRejectedValue(Object.assign(new Error('Not Found'), { status: 404 }));
    await mount();
    await settle(() => viewModel.setAddress('House 6, Road 2'));
    expect(viewModel.setupError).toBeNull();
    expect(viewModel.hasZones).toBe(false);
    expect(viewModel.addressMissing).toBeNull();
    expect(viewModel.canContinueAddress).toBe(true);
  });

  it('keeps each field within what the server stores', async () => {
    await mount();
    await settle(() => viewModel.setLandmark('x'.repeat(250)));
    await settle(() => viewModel.setCoupon('winter10'));
    expect(viewModel.landmark).toHaveLength(200);
    expect(viewModel.coupon).toBe('WINTER10');
  });
});

describe('useNewLabOrder — the time', () => {
  it('reads the day only on the time step, for the picked area, and needs a free slot there', async () => {
    mockRepos.getZones.mockResolvedValue([mirpur]);
    mockRepos.getSlots.mockResolvedValue({ closed: '', slots: [slot(5, '09:00', '10:00')] });
    await mount();
    await settle(() => viewModel.pickZone(1));
    expect(mockRepos.getSlots).not.toHaveBeenCalled();

    await settle(() => viewModel.setStep(3));
    expect(mockRepos.getSlots).toHaveBeenLastCalledWith(1, '2026-11-30', 1);
    expect(viewModel.canContinueTime).toBe(false);

    await settle(() => viewModel.pickSlot(viewModel.slots[0]));
    expect(viewModel.canContinueTime).toBe(true);
    expect(viewModel.whenLabel).toBe('9:00 AM – 10:00 AM');
  });

  it('moves to tomorrow once when nothing is left today — Today can still be tapped after', async () => {
    mockRepos.getSlots.mockImplementation((_reg: number, day: string) =>
      Promise.resolve({ closed: '', slots: [slot(day === '2026-11-30' ? 5 : 6, '09:00', '10:00', day !== '2026-11-30')] }),
    );
    await mount();
    await settle(() => viewModel.setStep(3));
    expect(viewModel.date).toBe('2026-12-01');

    await settle(() => viewModel.pickDate('2026-11-30'));
    expect(viewModel.date).toBe('2026-11-30');
  });

  it('blocks a shut day, and shows a failed read as a failure', async () => {
    // As the backend sends a holiday: every slot there, each closed.
    const shut = { reason: 'Closed', available: false, left: null };
    mockRepos.getSlots.mockImplementation((_reg: number, day: string) =>
      Promise.resolve(
        day === '2026-12-03'
          ? { closed: 'Holiday — no home collection on this day.', slots: [{ ...slot(5, '09:00', '10:00'), ...shut }] }
          : { closed: '', slots: [slot(6, '09:00', '10:00')] },
      ),
    );
    await mount();
    await settle(() => viewModel.setStep(3));
    await settle(() => viewModel.pickDate('2026-12-03'));
    expect(viewModel.closed).toBe('Holiday — no home collection on this day.');
    expect(viewModel.canContinueTime).toBe(false);

    mockRepos.getSlots.mockRejectedValueOnce(new Error('offline'));
    await settle(() => viewModel.pickDate('2026-12-02'));
    expect(viewModel.slotsError).toBe('');
    expect(viewModel.canContinueTime).toBe(false);
  });

  it('takes a fixed window where the hospital set up no slots', async () => {
    await mount();
    await settle(() => viewModel.setStep(3));
    expect(viewModel.hasSlots).toBe(false);
    expect(viewModel.fixedWindow).toBe('08:00-11:00');
    expect(viewModel.canContinueTime).toBe(true);
  });
});

describe('useNewLabOrder — coupon and placing', () => {
  const fillIn = async () => {
    mockRepos.getZones.mockResolvedValue([mirpur]);
    mockRepos.getSlots.mockResolvedValue({ closed: '', slots: [slot(5, '09:00', '10:00')] });
    await mount();
    await settle(() => viewModel.toggle(viewModel.catalogue[0]));
    await settle(() => viewModel.pickZone(1));
    await settle(() => viewModel.setAddress('House 6, Road 2'));
    await settle(() => viewModel.setLandmark('Near the mosque'));
    await settle(() => viewModel.setAddressLabel('office'));
    await settle(() => viewModel.setStep(3));
    await settle(() => viewModel.pickSlot(viewModel.slots[0]));
    await settle(() => viewModel.setStep(4));
  };

  it('holds a coupon check only for the code and tests it was made for', async () => {
    mockRepos.previewCoupon.mockResolvedValue({ ok: true, error: '', discount: 40 });
    await fillIn();
    await settle(() => viewModel.setCoupon('winter10'));
    await settle(() => viewModel.checkCoupon());

    expect(mockRepos.previewCoupon).toHaveBeenCalledWith(1, [10], 'WINTER10');
    expect(viewModel.discount).toBe(40);
    expect(viewModel.payable).toBe(400 + 300 - 40);

    await settle(() => viewModel.setCoupon('WINTER1'));
    expect(viewModel.couponResult).toBeNull();
    expect(viewModel.discount).toBe(0);
  });

  it("keeps the server's reason a coupon does not apply, and says so when it could not be checked", async () => {
    mockRepos.previewCoupon
      .mockResolvedValueOnce({ ok: false, error: 'This coupon expired on 01 Nov 2026', discount: 0 })
      .mockRejectedValueOnce(new Error('offline'));
    await fillIn();
    await settle(() => viewModel.setCoupon('OLD'));
    await settle(() => viewModel.checkCoupon());
    expect(viewModel.couponResult).toMatchObject({ ok: false, error: 'This coupon expired on 01 Nov 2026' });

    await settle(() => viewModel.setCoupon('NEW'));
    await settle(() => viewModel.checkCoupon());
    expect(viewModel.couponFailed).toBe(true);
    expect(viewModel.couponFailMessage).toBe('');
  });

  it("shows the server's words when the coupon check itself is refused", async () => {
    mockRepos.previewCoupon.mockRejectedValueOnce(new Error('400'));
    mockServerMessage.mockReturnValue('Coupons are paused today.');
    await fillIn();
    await settle(() => viewModel.setCoupon('PAUSED'));
    await settle(() => viewModel.checkCoupon());
    expect(viewModel.couponFailed).toBe(true);
    expect(viewModel.couponFailMessage).toBe('Coupons are paused today.');

    // Another code: the old words go with the old check.
    await settle(() => viewModel.setCoupon('OTHER'));
    expect(viewModel.couponFailMessage).toBe('');
  });

  it('places the booking as the portal sends it and hands back the order', async () => {
    mockRepos.create.mockResolvedValue({ orderId: 77, otp: '4821' });
    await fillIn();
    await settle(() => viewModel.setCoupon('WINTER10'));
    // Typed with the country code and a dash: it goes as the plain local number.
    await settle(() => viewModel.setPhone('+880 1711-000000'));

    let placed: unknown;
    await settle(async () => {
      placed = await viewModel.place();
    });

    expect(mockRepos.create).toHaveBeenCalledWith({
      patientRegistrationId: 1,
      itemIds: [10],
      collectionType: 'home',
      address: 'House 6, Road 2',
      phone: '01711000000',
      preferredDate: '2026-11-30',
      preferredTime: '09:00-10:00',
      note: null,
      zoneId: 1,
      slotId: 5,
      landmark: 'Near the mosque',
      addressLabel: 'office',
      lat: null,
      lng: null,
      couponCode: 'WINTER10',
    });
    expect(placed).toEqual({ orderId: 77, otp: '4821' });
    expect(mockStores.toastStore.show).toHaveBeenCalledWith('homeCollection.placed', 'success');
  });

  it("shows the server's words when refused; back on the time step the full slot is let go", async () => {
    mockRepos.create.mockRejectedValue(new Error('400'));
    mockServerMessage.mockReturnValue('This slot cannot be booked: Full. Please pick another.');
    await fillIn();

    let placed: unknown = 'not yet';
    await settle(async () => {
      placed = await viewModel.place();
    });

    expect(placed).toBeNull();
    expect(mockStores.toastStore.show).toHaveBeenCalledWith(
      'This slot cannot be booked: Full. Please pick another.',
      'error',
    );

    mockRepos.getSlots.mockResolvedValue({ closed: '', slots: [slot(5, '09:00', '10:00', false)] });
    await settle(() => viewModel.setStep(3));
    expect(viewModel.slot).toBeNull();
    expect(viewModel.canContinueTime).toBe(false);
  });
});

describe('useNewLabOrder — use my location', () => {
  const mapped = { ...mirpur, lat: 23.8069, lng: 90.3687, radiusKm: 3 };

  it('picks the area the phone is in, fills an empty address and landmark, and sends the pin', async () => {
    mockRepos.getZones.mockResolvedValue([mapped]);
    mockReadLocation.mockResolvedValue({ ok: true, lat: 23.81, lng: 90.37 });
    mockReverseGeocode.mockResolvedValue({ address: 'Road 7, Section 10, Mirpur, Dhaka-1216', place: 'Shah Ali Plaza' });
    mockRepos.create.mockResolvedValue({ orderId: 9 });
    await mount();

    await settle(() => viewModel.locate());

    expect(viewModel.zone?.zoneId).toBe(1);
    expect(viewModel.coords).toEqual({ lat: 23.81, lng: 90.37 });
    expect(viewModel.address).toBe('Road 7, Section 10, Mirpur, Dhaka-1216');
    expect(viewModel.landmark).toBe('Shah Ali Plaza');
    expect(viewModel.locationNote).toBeNull();
    expect(mockStores.toastStore.show).toHaveBeenCalledWith('homeCollection.location.filled', 'success');

    await settle(() => viewModel.toggle(viewModel.catalogue[0]));
    await settle(() => viewModel.setStep(3));
    await settle(async () => {
      await viewModel.place();
    });
    expect(mockRepos.create).toHaveBeenCalledWith(expect.objectContaining({ lat: 23.81, lng: 90.37, zoneId: 1 }));
  });

  it('never writes over what the patient typed, but replaces its own earlier guess', async () => {
    mockReadLocation.mockResolvedValue({ ok: true, lat: 23.81, lng: 90.37 });
    mockReverseGeocode
      .mockResolvedValueOnce({ address: 'First guess', place: null })
      .mockResolvedValueOnce({ address: 'Second guess', place: null });
    await mount();
    await settle(() => viewModel.locate());
    expect(viewModel.address).toBe('First guess');
    await settle(() => viewModel.locate());
    expect(viewModel.address).toBe('Second guess');

    await settle(() => viewModel.setAddress('House 6, my own words'));
    mockReverseGeocode.mockResolvedValueOnce({ address: 'Third guess', place: null });
    await settle(() => viewModel.locate());
    expect(viewModel.address).toBe('House 6, my own words');
  });

  it('says why when the location cannot be read, or falls outside every area', async () => {
    mockRepos.getZones.mockResolvedValue([mapped]);
    mockReadLocation.mockResolvedValueOnce({ ok: false, reason: 'denied' });
    await mount();
    await settle(() => viewModel.locate());
    expect(viewModel.locationNote).toBe('homeCollection.location.denied');
    expect(viewModel.coords).toBeNull();

    mockReadLocation.mockResolvedValueOnce({ ok: true, lat: 23.7, lng: 90.45 });
    await settle(() => viewModel.locate());
    expect(viewModel.locationNote).toBe('homeCollection.location.outside');
    expect(viewModel.zone).toBeNull();

    // Picking the area by hand clears the word.
    await settle(() => viewModel.pickZone(1));
    expect(viewModel.locationNote).toBeNull();
  });
});
