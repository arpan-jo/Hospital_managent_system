import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { CollectorJob, CollectorJobs, CollectorRepository, serverMessageOf } from '@app/core';
import { useCollector } from './CollectorContext';

/** As often as the portal re-reads a collector's day. */
export const JOBS_POLL_MS = 10_000;

/**
 * Puts a job the server answered with into the lists: in place where it is
 * already mine; out of the open jobs and into my day when I just took it. The
 * other lists catch up on the next read.
 */
export const withJob = (data: CollectorJobs | null, job: CollectorJob | null | undefined): CollectorJobs | null => {
  if (!data || !job?.orderId) return data;
  const id = job.orderId;
  const swap = (list: CollectorJob[] | null | undefined) => (list ?? []).map(row => (row?.orderId === id ? job : row));
  const has = (list: CollectorJob[] | null | undefined) => (list ?? []).some(row => row?.orderId === id);
  const mine = has(data.jobs) || has(data.otherDays);
  return {
    ...data,
    jobs: mine || !has(data.open) ? swap(data.jobs) : [...(data.jobs ?? []), job],
    otherDays: swap(data.otherDays),
    open: (data.open ?? []).filter(row => row?.orderId !== id),
    toHandOver: swap(data.toHandOver),
    history: swap(data.history),
  };
};

/**
 * The collector's day, as the portal's collector page reads it: when the
 * screen comes into view, then every 10 s while it stays in view and the app
 * is open — never two reads at once, never in the background. A failed
 * re-read keeps what is shown. Every read goes to the shared state, which
 * rings for a new job whichever collector screen is open. A 404 means the
 * desk unlinked this account: who it is gets checked again at once.
 */
export const useCollectorJobs = () => {
  const { jobs: shared, setJobs: share, refreshMe } = useCollector();
  const [data, setData] = useState<CollectorJobs | null>(shared ?? null);
  const [isLoading, setIsLoading] = useState(!shared);
  const [isRefreshing, setIsRefreshing] = useState(false);
  /** Null once read; the server's words ('' for none) while nothing could be read. */
  const [error, setError] = useState<string | null>(null);
  /** When this screen last read the day — null until its first read. */
  const [readAt, setReadAt] = useState<number | null>(null);
  const isMountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const readRef = useRef(0);
  const hasLoadedRef = useRef(!!shared);
  /** The lists as shown now — a step's answer is put into these, never an older copy. */
  const dataRef = useRef<CollectorJobs | null>(shared ?? null);
  /** The shared copy as of now — another collector screen may have moved it on while this one was hidden. */
  const sharedRef = useRef<CollectorJobs | null>(shared ?? null);
  sharedRef.current = shared ?? null;

  // Set again on every mount: Fast Refresh and Strict Mode run the cleanup, then the effect again.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const show = useCallback(
    (next: CollectorJobs | null) => {
      dataRef.current = next;
      setData(next);
      share(next);
    },
    [share],
  );

  /**
   * poll: the timer's read, skipped while one is out. pull: the person pulled to refresh (the
   * spinner). quiet: after a step or a retry — goes even with a read out, without the spinner.
   */
  const load = useCallback(
    async (how: 'poll' | 'pull' | 'quiet' = 'poll') => {
      if (inFlightRef.current && how === 'poll') return;
      const read = ++readRef.current;
      inFlightRef.current = true;
      if (how === 'pull') setIsRefreshing(true);
      else if (!hasLoadedRef.current) setIsLoading(true);
      try {
        const next = await CollectorRepository.getJobs();
        if (!isMountedRef.current || read !== readRef.current) return;
        show(next);
        setError(null);
        setReadAt(Date.now());
        hasLoadedRef.current = true;
      } catch (e: any) {
        if (!isMountedRef.current || read !== readRef.current) return;
        console.log('collector jobs error ==>', e?.message);
        if (e?.status === 404) refreshMe();
        if (!hasLoadedRef.current) setError(serverMessageOf(e));
      } finally {
        if (read === readRef.current) inFlightRef.current = false;
        if (isMountedRef.current && read === readRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [show, refreshMe],
  );

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setInterval> | null = null;
      // Back in view: what another collector screen read or did meanwhile, until this one reads.
      const latest = sharedRef.current;
      if (latest && latest !== dataRef.current) {
        dataRef.current = latest;
        setData(latest);
      }
      const start = () => {
        if (!timer) timer = setInterval(() => load(), JOBS_POLL_MS);
      };
      const stop = () => {
        if (timer) clearInterval(timer);
        timer = null;
      };
      load();
      if (AppState?.currentState === 'active') start();
      const subscription = AppState?.addEventListener?.('change', state => {
        if (state === 'active') {
          load();
          start();
        } else {
          stop();
        }
      });
      return () => {
        stop();
        subscription?.remove?.();
        // Out of view: a read still out is set aside, so it cannot put an older day in the shared state.
        readRef.current += 1;
        inFlightRef.current = false;
      };
    }, [load]),
  );

  /** A step's answer, shown at once; a read already out is set aside so it cannot bring the old state back. */
  const replaceJob = useCallback(
    (job: CollectorJob | null) => {
      if (!job?.orderId) return;
      readRef.current += 1;
      inFlightRef.current = false;
      show(withJob(dataRef.current, job));
    },
    [show],
  );

  return {
    data,
    isLoading,
    isRefreshing,
    error,
    readAt,
    replaceJob,
    refresh: () => load('pull'),
    /** After a step: read the day again without the pull-to-refresh spinner. */
    reload: () => load('quiet'),
    retry: () => {
      hasLoadedRef.current = false;
      setError(null);
      return load('quiet');
    },
  };
};

export type CollectorJobsViewModel = ReturnType<typeof useCollectorJobs>;
