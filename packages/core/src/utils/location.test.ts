const mockGetCurrentPosition = jest.fn();
const mockSetRNConfiguration = jest.fn();
const mockWatchPosition = jest.fn((..._args: any[]) => 7);
const mockClearWatch = jest.fn();
jest.mock('@react-native-community/geolocation', () => ({
  __esModule: true,
  default: {
    getCurrentPosition: (...args: any[]) => mockGetCurrentPosition(...args),
    setRNConfiguration: (...args: any[]) => mockSetRNConfiguration(...args),
    watchPosition: (...args: any[]) => mockWatchPosition(...args),
    clearWatch: (...args: any[]) => mockClearWatch(...args),
  },
}));

import { PermissionsAndroid, Platform } from 'react-native';
import { readLocation, watchLocation } from './location';

/** The phone's answer; once given, `check` reports it, as Android does. `coarse` = "approximate" only. */
const answer = (result: 'granted' | 'denied', already = false, coarse = false) => {
  let given = already;
  jest
    .spyOn(PermissionsAndroid, 'check')
    .mockImplementation(async permission =>
      given && !(coarse && permission === 'android.permission.ACCESS_FINE_LOCATION'),
    );
  return jest.spyOn(PermissionsAndroid, 'requestMultiple').mockImplementation(async () => {
    given = result === 'granted';
    return {
      'android.permission.ACCESS_FINE_LOCATION': coarse ? 'denied' : result,
      'android.permission.ACCESS_COARSE_LOCATION': result,
    } as any;
  });
};

describe('readLocation', () => {
  beforeEach(() => {
    mockGetCurrentPosition.mockReset();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });
  afterEach(() => jest.restoreAllMocks());

  it('asks the permission, then reads the position, rounded to six places', async () => {
    answer('granted');
    mockGetCurrentPosition.mockImplementation(success =>
      success({ coords: { latitude: 23.80412345678, longitude: 90.36671234567 } }),
    );

    await expect(readLocation()).resolves.toEqual({ ok: true, lat: 23.804123, lng: 90.366712 });
    expect(mockGetCurrentPosition.mock.calls[0][2]).toEqual({ enableHighAccuracy: false, maximumAge: 120000, timeout: 10000 });
  });

  it('asks nothing when the permission is already there, and keeps the module from asking again', async () => {
    const request = answer('granted', true);
    mockGetCurrentPosition.mockImplementation(success => success({ coords: { latitude: 23.8, longitude: 90.3 } }));

    await expect(readLocation()).resolves.toEqual({ ok: true, lat: 23.8, lng: 90.3 });
    expect(request).not.toHaveBeenCalled();
    expect(mockSetRNConfiguration).toHaveBeenCalledWith(
      expect.objectContaining({ skipPermissionRequests: true, enableBackgroundLocationUpdates: false }),
    );
  });

  it('counts a read the module never answers as a timeout, then tries again', async () => {
    jest.useFakeTimers();
    answer('granted', true);
    mockGetCurrentPosition
      .mockImplementationOnce(() => undefined)
      .mockImplementationOnce(success => success({ coords: { latitude: 1, longitude: 2 } }));

    const reading = readLocation();
    await jest.advanceTimersByTimeAsync(15_001);
    await expect(reading).resolves.toEqual({ ok: true, lat: 1, lng: 2 });
    jest.useRealTimers();
  });

  it('says so when the permission is refused, without reading', async () => {
    answer('denied');
    await expect(readLocation()).resolves.toEqual({ ok: false, reason: 'denied' });
    expect(mockGetCurrentPosition).not.toHaveBeenCalled();
  });

  it('tries once more, precisely, when the quick try finds nothing', async () => {
    answer('granted');
    mockGetCurrentPosition
      .mockImplementationOnce((_success, error) => error({ code: 3, message: 'timeout' }))
      .mockImplementationOnce(success => success({ coords: { latitude: 23.8, longitude: 90.3 } }));

    await expect(readLocation()).resolves.toEqual({ ok: true, lat: 23.8, lng: 90.3 });
    expect(mockGetCurrentPosition.mock.calls[1][2]).toEqual({ enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
  });

  it('with "approximate" only, takes a coarse fix up to 10 minutes old — Android has no GPS for it', async () => {
    answer('granted', false, true);
    mockGetCurrentPosition
      .mockImplementationOnce((_success, error) => error({ code: 3, message: 'timeout' }))
      .mockImplementationOnce(success => success({ coords: { latitude: 23.8, longitude: 90.3 } }));

    await expect(readLocation()).resolves.toEqual({ ok: true, lat: 23.8, lng: 90.3 });
    expect(mockGetCurrentPosition.mock.calls[0][2]).toEqual({ enableHighAccuracy: false, maximumAge: 600000, timeout: 10000 });
    expect(mockGetCurrentPosition.mock.calls[1][2]).toEqual({ enableHighAccuracy: false, maximumAge: 600000, timeout: 15000 });

    // The quick read (a duty ping) too.
    mockGetCurrentPosition.mockReset().mockImplementation(success => success({ coords: { latitude: 1, longitude: 2 } }));
    await readLocation(false, { ask: false });
    expect(mockGetCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: false, maximumAge: 600000 });
  });

  it('stops at a refusal from the phone, and gives up after the second try', async () => {
    answer('granted');
    mockGetCurrentPosition.mockImplementationOnce((_success, error) => error({ code: 1 }));
    await expect(readLocation()).resolves.toEqual({ ok: false, reason: 'denied' });
    expect(mockGetCurrentPosition).toHaveBeenCalledTimes(1);

    mockGetCurrentPosition.mockReset().mockImplementation((_success, error) => error({ code: 2 }));
    await expect(readLocation()).resolves.toEqual({ ok: false, reason: 'unavailable' });
    expect(mockGetCurrentPosition).toHaveBeenCalledTimes(2);
  });

  it('reads at once on iOS, where the system asks itself', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const ask = jest.spyOn(PermissionsAndroid, 'requestMultiple');
    mockGetCurrentPosition.mockImplementation(success => success({ coords: { latitude: 1, longitude: 2 } }));
    await expect(readLocation(false)).resolves.toEqual({ ok: true, lat: 1, lng: 2 });
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('watchLocation', () => {
  const FINE = 'android.permission.ACCESS_FINE_LOCATION';
  beforeEach(() => {
    mockWatchPosition.mockClear();
    mockClearWatch.mockClear();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });
  afterEach(() => jest.restoreAllMocks());

  it('follows the phone with GPS when precise location is allowed, and stops on request', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
    const onFix = jest.fn();
    const stop = await watchLocation(onFix, { ask: false });
    expect(mockWatchPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true, distanceFilter: 0 });

    mockWatchPosition.mock.calls[0][0]({ coords: { latitude: 23.81234567, longitude: 90.36712345 } });
    expect(onFix).toHaveBeenCalledWith({ lat: 23.812346, lng: 90.367123 });
    stop();
    expect(mockClearWatch).toHaveBeenCalledWith(7);
  });

  it('uses the network with "approximate" only — GPS would find no provider and send nothing', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockImplementation(async permission => permission !== FINE);
    await watchLocation(jest.fn(), { ask: false });
    expect(mockWatchPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: false });
  });

  it('starts nothing without a permission when it may not ask', async () => {
    jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
    const ask = jest.spyOn(PermissionsAndroid, 'requestMultiple');
    await watchLocation(jest.fn(), { ask: false });
    expect(ask).not.toHaveBeenCalled();
    expect(mockWatchPosition).not.toHaveBeenCalled();
  });
});

describe('readLocation without the native module', () => {
  it('reports the phone cannot, and never crashes', async () => {
    jest.resetModules();
    jest.doMock('@react-native-community/geolocation', () => {
      throw new Error('native module missing');
    });
    const { readLocation: read } = require('./location');
    await expect(read()).resolves.toEqual({ ok: false, reason: 'unsupported' });
  });
});
