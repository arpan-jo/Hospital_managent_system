/**
 * Who the signed-in account is: a collector or a patient, as the portal tells
 * them apart — `GET collector/Me` answers 200 for an account the desk linked
 * to a collector record, 404 for everyone else. Read on sign-in, then every
 * 30 s while the app is open and the account is a collector; a later 404
 * (unlinked by the desk) leaves collector mode. A failed read is not a "no":
 * it is tried again.
 *
 * While a collector is on duty, or on the way to a patient, the phone's
 * position goes to the hospital as on the portal: every 30 s on duty, every
 * 10 s from a precise watch while on the way. Only while the app is open.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Vibration } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  CollectorJob,
  CollectorJobs,
  CollectorMe,
  CollectorRepository,
  fromISODate,
  readLocation,
  useStores,
  watchLocation,
} from '@app/core';
import { alertIds, listedIds } from './collectorUi';

/** How often the portal re-reads who the collector is. */
export const ME_POLL_MS = 30_000;
/** On duty: the position every 30 s. */
export const DUTY_PING_MS = 30_000;
/** On the way: at most every 10 s, from the watch. */
export const LIVE_PING_MS = 10_000;

export type CollectorStatus = 'checking' | 'collector' | 'patient';

/** The step a collector is taking — one at a time across every collector screen. */
export type CollectorStep = { action: string; orderId: number };

interface CollectorContextValue {
  status: CollectorStatus;
  me: CollectorMe | null;
  /** Read Me again now; `force` reads again after a read that is already out. */
  refreshMe: (force?: boolean) => Promise<void>;
  /** The Me the duty switch answered with. */
  setMe: (me: CollectorMe) => void;
  /** A duty switch is going out: a Me read that started before it is old news. */
  markMeStale: () => void;
  /** The step in flight, from whichever screen sent it — a reopened screen sees it too. */
  step: CollectorStep | null;
  /** Takes the step lock: false while another step is out (a second Collect would bill twice). */
  beginStep: (step: CollectorStep) => boolean;
  endStep: () => void;
  /** The last jobs any collector screen read — they decide whether the phone is on the way. */
  jobs: CollectorJobs | null;
  setJobs: (jobs: CollectorJobs | null) => void;
  /** The last position read, for distances on the cards. */
  here: { lat: number; lng: number } | null;
  setHere: (here: { lat: number; lng: number } | null) => void;
  /** A collector who opened the patient's menu too (the portal's "Show patient menu"). */
  showPatientMenu: boolean;
  setShowPatientMenu: (show: boolean) => void;
}

const CollectorContext = createContext<CollectorContextValue>({
  status: 'checking',
  me: null,
  refreshMe: async () => {},
  setMe: () => {},
  markMeStale: () => {},
  step: null,
  beginStep: () => true,
  endStep: () => {},
  jobs: null,
  setJobs: () => {},
  here: null,
  setHere: () => {},
  showPatientMenu: false,
  setShowPatientMenu: () => {},
});

export const useCollector = () => useContext(CollectorContext);

/** On the way to anyone today: the live watch runs. */
export const isEnRoute = (jobs: CollectorJobs | null | undefined): boolean =>
  (jobs?.jobs ?? []).some((job: CollectorJob) => job?.status === 'on_the_way');

interface CollectorProviderProps {
  children: React.ReactNode;
  /** Called once, the first time this sign-in turns out to be a collector's — to open the collector's screen. */
  onCollector?: () => void;
}

export const CollectorProvider = ({ children, onCollector }: CollectorProviderProps) => {
  const { t } = useTranslation();
  const { toastStore } = useStores();
  const [status, setStatus] = useState<CollectorStatus>('checking');
  const [me, setMeState] = useState<CollectorMe | null>(null);
  const [jobs, setJobsState] = useState<CollectorJobs | null>(null);
  /** The jobs seen so far — a new one rings the phone, from whichever collector screen read it. */
  const knownIdsRef = useRef<Set<number> | null>(null);
  /** Bumped by a duty switch: a Me read that started before it is old news. */
  const meVersionRef = useRef(0);
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [showPatientMenu, setShowPatientMenu] = useState(false);
  const isMountedRef = useRef(true);
  const landedRef = useRef(false);
  const onCollectorRef = useRef(onCollector);
  onCollectorRef.current = onCollector;
  const readingRef = useRef(false);
  /** A forced read asked for while one was out: read again when it lands. */
  const againRef = useRef(false);
  /** Every job on the lists last time — a job already there never rings as new. */
  const listedRef = useRef<Set<number>>(new Set());
  const stepRef = useRef<CollectorStep | null>(null);
  const [step, setStep] = useState<CollectorStep | null>(null);

  // Set again on every mount: Fast Refresh and Strict Mode run the cleanup, then the effect again.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const refreshMeRef = useRef<(force?: boolean) => Promise<void>>(async () => {});
  const refreshMe = useCallback(async (force = false) => {
    if (readingRef.current) {
      if (force) againRef.current = true;
      return;
    }
    readingRef.current = true;
    const version = meVersionRef.current;
    try {
      const found = await CollectorRepository.getMe();
      if (!isMountedRef.current) return;
      // A duty switch landed meanwhile: this answer predates it.
      if (version !== meVersionRef.current && found) return;
      setMeState(found);
      setStatus(found ? 'collector' : 'patient');
      if (found && !landedRef.current) {
        landedRef.current = true;
        onCollectorRef.current?.();
      }
    } catch (error: any) {
      // Offline or a server fault: not an answer — the next read tries again.
      console.log('collector Me error ==>', error?.message);
    } finally {
      readingRef.current = false;
      if (againRef.current && isMountedRef.current) {
        againRef.current = false;
        refreshMeRef.current();
      }
    }
  }, []);
  refreshMeRef.current = refreshMe;

  const markMeStale = useCallback(() => {
    meVersionRef.current += 1;
  }, []);

  const beginStep = useCallback((next: CollectorStep) => {
    if (stepRef.current) return false;
    stepRef.current = next;
    setStep(next);
    return true;
  }, []);
  const endStep = useCallback(() => {
    stepRef.current = null;
    if (isMountedRef.current) setStep(null);
  }, []);

  const setMe = useCallback((next: CollectorMe) => {
    if (!next?.collectorId) return;
    meVersionRef.current += 1;
    setMeState(next);
  }, []);

  /**
   * The latest jobs any collector screen read. A job not seen before — a new
   * one from the desk, or a new open one — rings once ("New job"); never on
   * the first read, as on the portal.
   */
  const setJobs = useCallback(
    (next: CollectorJobs | null) => {
      setJobsState(next);
      if (!next) return;
      const ids = alertIds(next);
      const known = knownIdsRef.current;
      const listed = listedRef.current;
      knownIdsRef.current = new Set(ids);
      listedRef.current = new Set(listedIds(next));
      if (!known) return;
      // New to the alert and new to my lists: a visit that failed and went back to the desk does not ring.
      const fresh = [...(next?.jobs ?? []), ...(next?.otherDays ?? []), ...(next?.open ?? [])].find(job => {
        const id = job?.orderId ?? 0;
        return ids.includes(id) && !known.has(id) && !listed.has(id);
      });
      if (!fresh) return;
      // "New job: Abir · Tue 2 Dec", as the portal says it — the day tells today's from next week's.
      const visit = /^\d{4}-\d{2}-\d{2}/.test(fresh?.visitDate ?? '')
        ? fromISODate(String(fresh?.visitDate).slice(0, 10))
        : null;
      const day =
        visit && !Number.isNaN(visit.getTime())
          ? ` · ${t(`days.${visit.getDay()}`)} ${visit.getDate()} ${t(`months.${visit.getMonth()}`)}`
          : '';
      toastStore.show(t('collector.newJob', { who: fresh?.patientName || fresh?.orderCode || '', day }), 'info');
      try {
        Vibration.vibrate(200);
      } catch {
        // a phone without a motor
      }
    },
    [toastStore, t],
  );

  // Once on sign-in.
  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  // Then every 30 s while the app is open — while the answer is unknown or the
  // account is a collector. A patient is asked again only when the app comes
  // back to the front, so a link the desk made meanwhile is picked up.
  const isPatient = status === 'patient';
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (!isPatient && !timer) timer = setInterval(() => refreshMe(), ME_POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState?.currentState === 'active') start();
    const subscription = AppState?.addEventListener?.('change', state => {
      if (state === 'active') {
        refreshMe();
        start();
      } else {
        stop();
      }
    });
    return () => {
      stop();
      subscription?.remove?.();
    };
  }, [refreshMe, isPatient]);

  // ── The position ──
  const onDuty = !!me?.onDuty;
  const enRoute = isEnRoute(jobs);
  useEffect(() => {
    if (status !== 'collector' || (!onDuty && !enRoute)) return undefined;
    let stopWatch: (() => void) | null = null;
    let dutyTimer: ReturnType<typeof setInterval> | null = null;
    let lastPing = 0;
    let cancelled = false;
    // Each start is a generation: a watch that only came up after a stop (or a
    // newer start) is stopped at once instead of being left running.
    let generation = 0;

    const send = (fix: { lat: number; lng: number }) => {
      setHere(fix);
      lastPing = Date.now();
      CollectorRepository.ping(fix).catch((error: any) => console.log('collector ping error ==>', error?.message));
    };

    const start = async () => {
      const mine = ++generation;
      if (enRoute) {
        // On the way: every fix moves the "you" point; the hospital hears at most every 10 s.
        // Only a permission already given: no dialog from the background.
        const stopThis = await watchLocation(
          fix => {
            if (cancelled || mine !== generation) return;
            setHere(fix);
            if (Date.now() - lastPing >= LIVE_PING_MS) send(fix);
          },
          { ask: false },
        );
        if (cancelled || mine !== generation || AppState?.currentState !== 'active') stopThis();
        else stopWatch = stopThis;
      } else {
        const tick = async () => {
          const found = await readLocation(false, { ask: false });
          if (!cancelled && mine === generation && found?.ok) send({ lat: found.lat, lng: found.lng });
        };
        tick();
        dutyTimer = setInterval(tick, DUTY_PING_MS);
      }
    };
    const stop = () => {
      generation += 1;
      stopWatch?.();
      stopWatch = null;
      if (dutyTimer) clearInterval(dutyTimer);
      dutyTimer = null;
    };

    if (AppState?.currentState === 'active') start();
    const subscription = AppState?.addEventListener?.('change', state => {
      if (state === 'active') {
        if (!stopWatch && !dutyTimer) start();
      } else {
        stop();
      }
    });
    return () => {
      cancelled = true;
      stop();
      subscription?.remove?.();
    };
  }, [status, onDuty, enRoute]);

  // Where the phone is, once the account turns out to be a collector's — the distances on new jobs
  // and the "you" point, read as the portal reads it when the page opens, on duty or not. Only with
  // a permission already given; a fresher fix from a step or a ping is kept.
  const isCollector = status === 'collector';
  useEffect(() => {
    if (!isCollector) return undefined;
    let live = true;
    readLocation(false, { ask: false })
      .then(found => {
        if (live && found?.ok) setHere(previous => previous ?? { lat: found.lat, lng: found.lng });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [isCollector]);

  const value = useMemo<CollectorContextValue>(
    () => ({
      status,
      me,
      refreshMe,
      setMe,
      markMeStale,
      step,
      beginStep,
      endStep,
      jobs,
      setJobs,
      here,
      setHere,
      showPatientMenu,
      setShowPatientMenu,
    }),
    [status, me, refreshMe, setMe, markMeStale, step, beginStep, endStep, jobs, setJobs, here, showPatientMenu],
  );

  return <CollectorContext.Provider value={value}>{children}</CollectorContext.Provider>;
};

export default CollectorProvider;
