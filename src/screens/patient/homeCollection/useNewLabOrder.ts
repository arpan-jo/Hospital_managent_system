import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CouponPreview,
  HomeCollectionSlot,
  HomeCollectionZone,
  LabOrder,
  LabOrderRepository,
  LabTestItem,
  PatientProfile,
  PatientRepository,
  isBdMobile,
  toLocalBdMobile,
  labOrderTotals,
  readLocation,
  reverseGeocode,
  serverMessageOf,
  to12Hour,
  toISODate,
  useStores,
} from '@app/core';
import {
  AddressLabel,
  BOOKING_LIMITS,
  BOOKING_TEST_PAGE,
  LAB_ORDER_SLOTS,
  bookingFee,
  couponKey,
  isLastTestPage,
  slotLabel,
  zoneAt,
} from './labOrderUi';

/** As the portal waits before it searches — a word is typed, not each letter sent. */
export const SEARCH_DEBOUNCE_MS = 300;

export type BookingStep = 1 | 2 | 3 | 4;

/** A coupon check, and the code and tests it was made for. */
type CouponCheck = CouponPreview & { key: string };

/** Why "Use my location" found nothing, in the app's words. */
const LOCATE_FAILED_KEY = {
  denied: 'homeCollection.location.denied',
  unsupported: 'homeCollection.location.unsupported',
  unavailable: 'homeCollection.location.unavailable',
} as const;

const todayISO = () => toISODate(new Date());
const tomorrowISO = () => {
  const now = new Date();
  return toISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
};

/**
 * Booking a home collection, as the portal's four screens run it:
 * 1. the tests, a page at a time, searched and grouped — a hospital-only test
 *    cannot be picked;
 * 2. the address — the area where the hospital has areas (its charge), the
 *    house and road, a landmark, the kind of place, and a mobile number the
 *    collector can call (the profile's to begin with);
 * 3. the day (today and four more) and a slot, or a fixed window where the
 *    hospital has no slots — today is skipped once when nothing is left on it;
 * 4. the review: every line, the charge, an optional coupon checked against
 *    the tests, cash to the collector.
 * Choosing another profile starts the tests, area and slot afresh, as on the
 * portal. Going back keeps what was entered.
 *
 * Unlike the portal, a failed read of the day's slots shows as a failure with
 * a retry, not as "no slots" — that would book a fixed window past the slots'
 * limits.
 */
export const useNewLabOrder = () => {
  const { t } = useTranslation();
  const { toastStore } = useStores();

  // ── Whose tests ──
  const [profiles, setProfiles] = useState<PatientProfile[]>([]);
  /** Null once read (or while reading); the server's words ('' for none) when the profiles could not be read. */
  const [profilesError, setProfilesError] = useState<string | null>(null);
  const [profilesLoaded, setProfilesLoaded] = useState(false);
  const [regId, setRegId] = useState<number | null>(null);
  const activeReg = regId ?? profiles?.[0]?.registrationId ?? null;
  const activeProfile = useMemo(
    () => (profiles ?? []).find(profile => profile?.registrationId === activeReg) ?? null,
    [profiles, activeReg],
  );

  const [step, setStep] = useState<BookingStep>(1);

  // ── The test list ──
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [catalogue, setCatalogue] = useState<LabTestItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isCatalogueLoading, setIsCatalogueLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  /** Null once read; the server's words ('' for none) when the list could not be read. */
  const [catalogueError, setCatalogueError] = useState<string | null>(null);
  const [picked, setPicked] = useState<LabTestItem[]>([]);

  // ── Where ──
  const [branchFee, setBranchFee] = useState(0);
  const [zones, setZones] = useState<HomeCollectionZone[]>([]);
  const [zoneId, setZoneId] = useState<number | null>(null);
  const [address, setAddressText] = useState('');
  const [landmark, setLandmarkText] = useState('');
  const [addressLabel, setAddressLabel] = useState<AddressLabel>('home');
  const [phone, setPhoneText] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  /** A word on the location — why it failed, or that it is outside every area; null for none. */
  const [locationNote, setLocationNote] = useState<string | null>(null);

  // ── When ──
  const [date, setDate] = useState(todayISO);
  const [slot, setSlot] = useState<HomeCollectionSlot | null>(null);
  const [fixedWindow, setFixedWindow] = useState<string>(LAB_ORDER_SLOTS[0]?.value ?? '');
  const [slots, setSlots] = useState<HomeCollectionSlot[]>([]);
  const [closed, setClosed] = useState('');
  const [isSlotsLoading, setIsSlotsLoading] = useState(false);
  /** Null once read; the server's words ('' for none) when the day could not be read. */
  const [slotsError, setSlotsError] = useState<string | null>(null);
  /** The hospital's areas and charge are being read. */
  const [isSetupLoading, setIsSetupLoading] = useState(false);
  /** Null once the areas and charge are known; the server's words ('' for none) when they could not be read. */
  const [setupError, setSetupError] = useState<string | null>(null);
  /** Bumped by Retry to read them again. */
  const [setupTry, setSetupTry] = useState(0);
  const [skippedToday, setSkippedToday] = useState(false);

  // ── Review ──
  const [note, setNoteText] = useState('');
  const [coupon, setCouponText] = useState('');
  const [couponCheck, setCouponCheck] = useState<CouponCheck | null>(null);
  /** The key of a check that failed to reach the server. */
  const [couponFailedKey, setCouponFailedKey] = useState('');
  /** The server's words for that failed check — shown before ours. */
  const [couponFailMessage, setCouponFailMessage] = useState('');
  const [isCheckingCoupon, setIsCheckingCoupon] = useState(false);
  const [isPlacing, setIsPlacing] = useState(false);

  const isMountedRef = useRef(true);
  const catalogueReadRef = useRef(0);
  const slotsReadRef = useRef(0);
  /** Rows read so far for this list (repeats included) — the next page's skip, as the portal counts. */
  const loadedRef = useRef(0);
  const seenRef = useRef<Set<number>>(new Set());
  /** What the last location lookup wrote, so a second may replace it — never what the patient typed. */
  const autoFilledRef = useRef({ address: '', landmark: '' });
  const addressRef = useRef('');
  const landmarkRef = useRef('');
  addressRef.current = address;
  landmarkRef.current = landmark;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadProfiles = useCallback(() => {
    setProfilesError(null);
    PatientRepository.getAllProfiles()
      .then(rows => {
        if (!isMountedRef.current) return;
        setProfiles((rows ?? []).filter(profile => (profile?.registrationId ?? 0) > 0));
        setProfilesLoaded(true);
      })
      .catch((e: any) => {
        console.log('getAllProfiles (home collection) error ==>', e?.message);
        if (isMountedRef.current) setProfilesError(serverMessageOf(e));
      });
  }, []);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  // The search goes out once the typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => setTerm((search ?? '').trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  /** The list's first page afresh, or the next one. */
  const loadTests = useCallback(
    async (more = false) => {
      if (!activeReg) return;
      const read = more ? catalogueReadRef.current : ++catalogueReadRef.current;
      if (more) {
        setIsLoadingMore(true);
      } else {
        loadedRef.current = 0;
        seenRef.current = new Set();
        // A page still out for the old list is dropped: its spinner goes with it.
        setIsLoadingMore(false);
        setIsCatalogueLoading(true);
        setCatalogueError(null);
        setHasMore(false);
      }
      try {
        const page = await LabOrderRepository.getTestItems(activeReg, term, category, loadedRef.current, BOOKING_TEST_PAGE);
        if (!isMountedRef.current || read !== catalogueReadRef.current) return;
        const rows = page ?? [];
        const last = isLastTestPage(rows, seenRef.current, !more);
        const fresh = rows.filter(item => !seenRef.current.has(item?.itemId ?? 0));
        fresh.forEach(item => seenRef.current.add(item?.itemId ?? 0));
        loadedRef.current += rows.length;
        setCatalogue(previous => (more ? [...previous, ...fresh] : fresh));
        setHasMore(!last);
      } catch (e: any) {
        if (!isMountedRef.current || read !== catalogueReadRef.current) return;
        console.log('getLabTestItems error ==>', e?.message);
        if (more) {
          // The rows already shown stay; the next scroll tries again.
          toastStore.show(serverMessageOf(e) || t('homeCollection.testsFailed'), 'error');
        } else {
          setCatalogue([]);
          setCatalogueError(serverMessageOf(e));
        }
      } finally {
        if (isMountedRef.current && read === catalogueReadRef.current) {
          if (more) setIsLoadingMore(false);
          else setIsCatalogueLoading(false);
        }
      }
    },
    [activeReg, term, category, toastStore, t],
  );

  const loadMore = useCallback(() => {
    if (!hasMore || isLoadingMore || isCatalogueLoading) return;
    loadTests(true);
  }, [hasMore, isLoadingMore, isCatalogueLoading, loadTests]);

  // Another profile can be another hospital's list: the old one goes at once, as
  // on the portal, so none of its tests can be picked while the new one is read.
  useEffect(() => {
    setCatalogue([]);
  }, [activeReg]);

  useEffect(() => {
    loadTests();
  }, [loadTests]);

  // The hospital's groups, charge and areas belong to the profile's hospital. A failed read of
  // the groups only hides the chips. The areas and the charge decide where and what is booked: a
  // failed read is said, with a retry, and the address step waits — an order must not go out with
  // no area or a "free" charge just because the network dropped (the slots are read the same way).
  // A 404 is an older backend with no areas, as the portal takes it: one branch charge, no areas.
  useEffect(() => {
    if (!activeReg) return;
    let isCurrent = true;
    setCategories([]);
    setBranchFee(0);
    setZones([]);
    setIsSetupLoading(true);
    setSetupError(null);
    LabOrderRepository.getTestCategories(activeReg)
      .then(rows => {
        if (isCurrent && isMountedRef.current) setCategories(rows ?? []);
      })
      .catch((e: any) => console.log('getTestCategories error ==>', e?.message));
    const info = LabOrderRepository.getInfo(activeReg)
      .then(answer => ({ fee: answer?.fee ?? 0, error: null as any }))
      .catch((e: any) => {
        console.log('getHomeCollectionInfo error ==>', e?.message);
        return { fee: 0, error: e?.status === 404 ? null : e ?? {} };
      });
    const areas = LabOrderRepository.getZones(activeReg)
      .then(rows => ({ rows: rows ?? [], error: null as any }))
      .catch((e: any) => {
        console.log('getHomeCollectionZones error ==>', e?.message);
        return { rows: [] as HomeCollectionZone[], error: e?.status === 404 ? null : e ?? {} };
      });
    Promise.all([info, areas]).then(([charge, zoneList]) => {
      if (!isCurrent || !isMountedRef.current) return;
      setBranchFee(charge?.fee ?? 0);
      setZones(zoneList?.rows ?? []);
      // The branch charge only counts where there are no areas.
      const failed = zoneList?.error ?? ((zoneList?.rows?.length ?? 0) === 0 ? charge?.error : null);
      setSetupError(failed ? serverMessageOf(failed) ?? '' : null);
      setIsSetupLoading(false);
    });
    return () => {
      isCurrent = false;
    };
  }, [activeReg, setupTry]);

  // The collector's number starts as the profile's mobile; the patient can change it.
  const profilePhone = activeProfile?.phone ?? '';
  useEffect(() => {
    setPhoneText(String(profilePhone ?? '').slice(0, BOOKING_LIMITS.phone));
  }, [activeReg, profilePhone]);

  const zone = useMemo(() => (zones ?? []).find(row => row?.zoneId === zoneId) ?? null, [zones, zoneId]);
  const hasZones = (zones?.length ?? 0) > 0;

  // ── The day's slots, read on the time step for the day and area ──
  const loadSlots = useCallback(async () => {
    if (step !== 3 || !activeReg || !date) return;
    const read = ++slotsReadRef.current;
    setIsSlotsLoading(true);
    setSlotsError(null);
    try {
      const day = await LabOrderRepository.getSlots(activeReg, date, zone?.zoneId ?? null);
      if (!isMountedRef.current || read !== slotsReadRef.current) return;
      setSlots(day?.slots ?? []);
      setClosed(day?.closed ?? '');
    } catch (e: any) {
      if (!isMountedRef.current || read !== slotsReadRef.current) return;
      console.log('getLabOrderSlots (booking) error ==>', e?.message);
      setSlots([]);
      setClosed('');
      setSlotsError(serverMessageOf(e));
    } finally {
      if (isMountedRef.current && read === slotsReadRef.current) setIsSlotsLoading(false);
    }
  }, [step, activeReg, date, zone?.zoneId]);

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  const hasSlots = (slots?.length ?? 0) > 0;

  // A fresh read of the day can find the chosen slot gone or full: it is chosen no more.
  useEffect(() => {
    setSlot(previous => {
      if (!previous) return previous;
      const now = (slots ?? []).find(row => row?.slotId === previous?.slotId);
      return now?.available ? now : null;
    });
  }, [slots]);

  const pickDate = useCallback((day: string) => {
    setDate(day);
    setSlot(null);
  }, []);

  // Nothing bookable left today: open on tomorrow instead (once — Today can still be tapped to see why).
  useEffect(() => {
    if (step !== 3 || skippedToday || isSlotsLoading || slotsError !== null || date !== todayISO()) return;
    if (!hasSlots || (slots ?? []).some(row => row?.available)) return;
    setSkippedToday(true);
    pickDate(tomorrowISO());
  }, [step, skippedToday, isSlotsLoading, slotsError, date, hasSlots, slots, pickDate]);

  // ── Picking ──
  const pickProfile = useCallback((registrationId: number) => {
    // The one already chosen: nothing changes, nothing is lost.
    if ((registrationId || null) === activeReg) return;
    setRegId(registrationId || null);
    setPicked([]);
    setZoneId(null);
    setSlot(null);
    // The groups are the new hospital's: an old one could match nothing there.
    setCategory(null);
  }, [activeReg]);

  const isPicked = useCallback((itemId: number) => (picked ?? []).some(item => item?.itemId === itemId), [picked]);

  /** A hospital-only test is never picked for a home visit. */
  const toggle = useCallback((item: LabTestItem) => {
    if (!item?.itemId || item?.homeCollection === false) return;
    setPicked(previous =>
      (previous ?? []).some(row => row?.itemId === item?.itemId)
        ? (previous ?? []).filter(row => row?.itemId !== item?.itemId)
        : [...(previous ?? []), item],
    );
  }, []);

  /** Only an area that is open — a "coming soon" one is shown, not booked. */
  const pickZone = useCallback(
    (id: number) => {
      const row = (zones ?? []).find(item => item?.zoneId === id);
      if (row?.status !== 'active') return;
      setZoneId(id);
      setSlot(null);
      setLocationNote(null);
    },
    [zones],
  );

  const pickSlot = useCallback((picked: HomeCollectionSlot) => {
    if (picked?.available) setSlot(picked);
  }, []);

  const setAddress = useCallback((text: string) => setAddressText(String(text ?? '').slice(0, BOOKING_LIMITS.address)), []);
  const setLandmark = useCallback((text: string) => setLandmarkText(String(text ?? '').slice(0, BOOKING_LIMITS.landmark)), []);
  const setPhone = useCallback((text: string) => setPhoneText(String(text ?? '').slice(0, BOOKING_LIMITS.phone)), []);
  const setNote = useCallback((text: string) => setNoteText(String(text ?? '').slice(0, BOOKING_LIMITS.note)), []);
  const setCoupon = useCallback(
    (text: string) => setCouponText(String(text ?? '').toUpperCase().slice(0, BOOKING_LIMITS.coupon)),
    [],
  );

  /**
   * "Use my location", as the portal runs it: the phone's position; the area
   * it falls in, picked; and the address and landmark filled in from the map
   * when their boxes are empty or still hold the last lookup's words.
   */
  const locate = useCallback(async () => {
    if (isLocating) return;
    setIsLocating(true);
    setLocationNote(null);
    try {
      const found = await readLocation();
      if (!found?.ok) {
        setLocationNote(LOCATE_FAILED_KEY[found?.reason ?? 'unavailable'] ?? LOCATE_FAILED_KEY.unavailable);
        return;
      }
      const here = { lat: found?.lat ?? 0, lng: found?.lng ?? 0 };
      if (!isMountedRef.current) return;
      setCoords(here);
      const { zone: inside, mapped } = zoneAt(zones, here);
      if (inside?.zoneId) {
        setZoneId(inside?.zoneId ?? null);
        setSlot(null);
      } else if (mapped) {
        setLocationNote('homeCollection.location.outside');
      }

      const hit = await reverseGeocode(here?.lat, here?.lng);
      if (!hit || !isMountedRef.current) return;
      const typed = addressRef.current ?? '';
      if (!typed.trim() || typed === autoFilledRef.current.address) {
        const text = String(hit?.address ?? '').slice(0, BOOKING_LIMITS.address);
        setAddressText(text);
        autoFilledRef.current.address = text;
        toastStore.show(t('homeCollection.location.filled'), 'success');
      }
      const mark = landmarkRef.current ?? '';
      if (hit?.place && (!mark.trim() || mark === autoFilledRef.current.landmark)) {
        const text = String(hit?.place ?? '').slice(0, BOOKING_LIMITS.landmark);
        setLandmarkText(text);
        autoFilledRef.current.landmark = text;
      }
    } finally {
      if (isMountedRef.current) setIsLocating(false);
    }
  }, [isLocating, zones, toastStore, t]);

  // ── Money ──
  const testsTotal = useMemo(() => (picked ?? []).reduce((sum, item) => sum + (item?.price ?? 0), 0), [picked]);
  const fee = bookingFee(zones, zone, testsTotal, branchFee);
  const totals = useMemo(() => labOrderTotals(picked, fee), [picked, fee]);
  /** The tests and their supplies — the charge comes with the area. */
  const subtotal = (totals?.tests ?? 0) + (totals?.instruments ?? 0);

  const currentCouponKey = couponKey(coupon, picked);
  const couponResult = couponCheck?.key === currentCouponKey ? couponCheck : null;
  const couponFailed = !!coupon && couponFailedKey === currentCouponKey && !couponResult;
  const discount = couponResult?.ok ? couponResult?.discount ?? 0 : 0;
  /** What the portal shows as payable: the total less a coupon that checked out. */
  const payable = Math.max(0, (totals?.total ?? 0) - discount);

  const checkCoupon = useCallback(async () => {
    if (!activeReg || !coupon || !(picked?.length ?? 0) || isCheckingCoupon) return;
    const key = couponKey(coupon, picked);
    setIsCheckingCoupon(true);
    setCouponFailedKey('');
    setCouponFailMessage('');
    try {
      const preview = await LabOrderRepository.previewCoupon(
        activeReg,
        (picked ?? []).map(item => item?.itemId ?? 0),
        coupon,
      );
      if (isMountedRef.current) setCouponCheck({ ...preview, key });
    } catch (e: any) {
      console.log('previewCoupon error ==>', e?.message);
      if (isMountedRef.current) {
        setCouponFailMessage(serverMessageOf(e) ?? '');
        setCouponFailedKey(key);
      }
    } finally {
      if (isMountedRef.current) setIsCheckingCoupon(false);
    }
  }, [activeReg, coupon, picked, isCheckingCoupon]);

  // ── What each step needs ──
  const phoneOk = isBdMobile(phone);
  /** Why the address step cannot go on yet — null when it can. */
  const addressMissing: string | null = !address.trim()
    ? 'homeCollection.missing.address'
    : !phoneOk
      ? 'homeCollection.missing.phone'
      : isSetupLoading
        ? 'homeCollection.missing.areasLoading'
        : setupError !== null
          ? 'homeCollection.missing.areasFailed'
          : hasZones && !zone
            ? 'homeCollection.missing.zone'
            : null;
  const canContinueTests = (picked?.length ?? 0) > 0;
  const canContinueAddress = addressMissing === null && (!hasZones || zone?.status === 'active');
  const canContinueTime =
    !!date && !isSlotsLoading && slotsError === null && !closed && (hasSlots ? !!slot?.available : !!fixedWindow);
  const whenLabel = slot
    ? `${to12Hour(slot?.startTime ?? '')} – ${to12Hour(slot?.endTime ?? '')}`
    : hasSlots
      ? ''
      : slotLabel(fixedWindow, t);
  const fastingTests = useMemo(() => (picked ?? []).filter(item => !!item?.fasting), [picked]);
  const canPlace =
    !!activeReg && canContinueTests && canContinueAddress && canContinueTime && !isPlacing;

  /** The order the server made, once placed; null when it was refused. */
  const place = useCallback(async (): Promise<LabOrder | null> => {
    if (!canPlace || !activeReg) return null;
    setIsPlacing(true);
    try {
      const order = await LabOrderRepository.create({
        patientRegistrationId: activeReg,
        itemIds: (picked ?? []).map(item => item?.itemId ?? 0),
        collectionType: 'home',
        address,
        // Sent as 01XXXXXXXXX: the desk and the collector's call button get the plain number.
        phone: toLocalBdMobile(phone) || activeProfile?.phone || null,
        preferredDate: date || null,
        preferredTime: slot ? `${slot?.startTime ?? ''}-${slot?.endTime ?? ''}` : fixedWindow,
        note: note || null,
        zoneId: zone?.zoneId ?? null,
        slotId: slot?.slotId ?? null,
        landmark: landmark || null,
        addressLabel,
        // The pin from "Use my location": the collector's map, and the arrival time on the patient's.
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        couponCode: coupon || null,
      });
      // The backend answers with the order and no words of its own.
      toastStore.show(t('homeCollection.placed'), 'success');
      return order ?? null;
    } catch (e: any) {
      console.log('createLabOrder error ==>', e?.message);
      // A slot can fill up between choosing and confirming: the time step reads
      // the day again when the patient goes back to it, and lets go of a full one.
      toastStore.show(serverMessageOf(e) || t('common.somethingWentWrong'), 'error');
      return null;
    } finally {
      if (isMountedRef.current) setIsPlacing(false);
    }
  }, [
    canPlace,
    activeReg,
    picked,
    address,
    phone,
    activeProfile?.phone,
    date,
    slot,
    fixedWindow,
    note,
    zone?.zoneId,
    landmark,
    addressLabel,
    coords,
    coupon,
    toastStore,
    t,
  ]);

  return {
    profiles,
    profilesError,
    /** Read, and not one profile can book — the account has no patient profile yet. */
    hasNoProfile: profilesLoaded && !(profiles?.length ?? 0),
    retryProfiles: loadProfiles,
    activeReg,
    activeProfile,
    pickProfile,
    step,
    setStep,
    // tests
    search,
    setSearch,
    category,
    setCategory,
    categories,
    catalogue,
    hasMore,
    loadMore,
    isCatalogueLoading,
    isLoadingMore,
    catalogueError,
    retryCatalogue: () => loadTests(),
    picked,
    isPicked,
    toggle,
    // address
    zones,
    zone,
    hasZones,
    pickZone,
    address,
    setAddress,
    landmark,
    setLandmark,
    addressLabel,
    setAddressLabel,
    phone,
    setPhone,
    phoneOk,
    addressMissing,
    coords,
    isLocating,
    locationNote,
    locate,
    // time
    date,
    pickDate,
    slots,
    hasSlots,
    slot,
    pickSlot,
    closed,
    fixedWindow,
    setFixedWindow,
    isSlotsLoading,
    slotsError,
    isSetupLoading,
    setupError,
    retrySetup: () => setSetupTry(previous => previous + 1),
    retrySlots: loadSlots,
    whenLabel,
    fastingTests,
    // review
    note,
    setNote,
    coupon,
    setCoupon,
    couponResult,
    couponFailed,
    couponFailMessage: couponFailed ? couponFailMessage : '',
    isCheckingCoupon,
    checkCoupon,
    discount,
    payable,
    fee,
    totals,
    subtotal,
    canContinueTests,
    canContinueAddress,
    canContinueTime,
    canPlace,
    isPlacing,
    place,
  };
};

export type NewLabOrderViewModel = ReturnType<typeof useNewLabOrder>;
