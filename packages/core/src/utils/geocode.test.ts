import { addressCandidates, geocodeAddress, reverseGeocode, roadRoute, toPostalAddress } from './geocode';

describe('toPostalAddress', () => {
  it('writes an address the way addresses are written here, as the portal does', () => {
    expect(
      toPostalAddress({
        name: 'Shah Ali Plaza',
        address: {
          house_number: '12',
          road: 'Road 7',
          neighbourhood: 'Section 10',
          city_district: 'Mirpur',
          city: 'Dhaka',
          postcode: '1216',
        },
      }),
    ).toEqual({ address: 'House 12, Road 7, Section 10, Mirpur, Dhaka-1216', place: 'Shah Ali Plaza' });
  });

  it('leaves out what it does not know, and a place already in the address', () => {
    expect(toPostalAddress({ name: 'Mirpur', address: { suburb: 'Mirpur', town: 'Savar' } })).toEqual({
      address: 'Mirpur, Savar',
      place: null,
    });
    expect(toPostalAddress({ address: { postcode: '1216' } })).toEqual({ address: '1216', place: null });
  });

  it('is null when nothing is known', () => {
    expect(toPostalAddress({ address: {} })).toBeNull();
    expect(toPostalAddress(null)).toBeNull();
  });
});

describe('reverseGeocode', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('asks Nominatim with the app named, and only the coordinates', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ address: { road: 'Road 7', city: 'Dhaka' } }),
    });
    globalThis.fetch = fetchMock as any;

    await expect(reverseGeocode(23.8041, 90.3667)).resolves.toEqual({ address: 'Road 7, Dhaka', place: null });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=23.8041&lon=90.3667',
    );
    expect(init.headers).toEqual({ 'Accept-Language': 'en', 'User-Agent': 'AkijMediplex-PatientApp (com.ibos.hms)' });
  });

  it('is null when refused, unreachable, or given no point', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({ ok: false }) as any;
    await expect(reverseGeocode(23.8, 90.3)).resolves.toBeNull();

    globalThis.fetch = jest.fn().mockRejectedValue(new Error('offline')) as any;
    await expect(reverseGeocode(23.8, 90.3)).resolves.toBeNull();

    await expect(reverseGeocode(NaN, 90.3)).resolves.toBeNull();
  });
});

describe('finding an address and the road to it', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('tries the ever shorter forms the portal tries, in Dhaka', () => {
    expect(addressCandidates('6/2 Road 7, Mirpur 10, Dhaka-1216', 'Mirpur')).toEqual([
      '6/2 Road 7, Mirpur 10, Dhaka',
      'Road 7, Mirpur 10, Dhaka',
      'Mirpur 10, Dhaka',
      'Mirpur, Dhaka',
    ]);
  });

  it('stops at the first form the map knows, a second apart', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => [{ lat: '23.80', lon: '90.36' }] });
    globalThis.fetch = fetchMock as any;
    const waits: number[] = [];
    const hit = await geocodeAddress('House 6, Road 7', null, 'Dhaka', async ms => {
      waits.push(ms);
    });
    expect(hit).toEqual({ lat: 23.8, lng: 90.36 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([1100]);
    expect(String(fetchMock.mock.calls[0][0])).toContain('countrycodes=bd');
  });

  it('reads the OSRM road route as lat/lng pairs, km and whole minutes', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ routes: [{ distance: 2400, duration: 610, geometry: { coordinates: [[90.36, 23.8], [90.37, 23.81]] } }] }),
    }) as any;
    await expect(roadRoute({ lat: 23.8, lng: 90.36 }, { lat: 23.81, lng: 90.37 })).resolves.toEqual({
      path: [[23.8, 90.36], [23.81, 90.37]],
      km: 2.4,
      mins: 10,
    });
    await expect(roadRoute(null, { lat: 1, lng: 2 })).resolves.toBeNull();
    globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ routes: [] }) }) as any;
    await expect(roadRoute({ lat: 1, lng: 2 }, { lat: 3, lng: 4 })).resolves.toBeNull();
  });
});
