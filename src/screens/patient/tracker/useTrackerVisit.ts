import { useCallback, useEffect, useRef, useState } from 'react';
import { PatientTrackerRepository, TrackerVisit, TrackerVisitDay, serverMessageOf, toISODate } from '@app/core';
import { useReloadOnRefocus } from '../../../hooks/useReloadOnRefocus';
import { pickVisitDay, visitDaysOf } from './trackerUi';

/**
 * One person's visits on one screen: every day they came (for the day strip)
 * and the chosen day in full. It opens on today, else the latest day (see
 * pickVisitDay); a tap on another day reads just that day, in place — no new
 * screen. Read again whenever the screen comes back into view, so the patient
 * sees a test move on while they wait; a day they picked stays picked.
 */
export const useTrackerVisit = (patientId: number) => {
  const [days, setDays] = useState<TrackerVisitDay[]>([]);
  const [day, setDay] = useState('');
  const [visit, setVisit] = useState<TrackerVisit | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isDayLoading, setIsDayLoading] = useState(false);
  /** The whole read failed — null once read; otherwise the server's words, '' when it sent none. */
  const [error, setError] = useState<string | null>(null);
  /** Only the chosen day failed; the strip stays. */
  const [dayError, setDayError] = useState<string | null>(null);
  /** The day the patient tapped; '' = the app picks. */
  const pickedRef = useRef('');
  /** Only the newest read may write — a quick second tap wins over a slow first one. */
  const ticketRef = useRef(0);

  const load = useCallback(
    async (mode: 'initial' | 'quiet' | 'refresh' = 'initial') => {
      if (!(patientId > 0)) {
        setVisit(null);
        setDays([]);
        setError('');
        setIsLoading(false);
        return;
      }
      const ticket = ++ticketRef.current;
      if (mode === 'initial') setIsLoading(true);
      if (mode === 'refresh') setIsRefreshing(true);
      try {
        // No day: every visit, for the days. Then the day to show.
        const all = await PatientTrackerRepository.getVisit(patientId, '');
        const dates = all?.visitDates ?? [];
        const picked = pickedRef.current;
        const chosen = picked && dates.includes(picked) ? picked : pickVisitDay(dates, toISODate(new Date()));
        const shown = chosen ? await PatientTrackerRepository.getVisit(patientId, chosen) : all;
        if (ticket !== ticketRef.current) return;
        setDays(visitDaysOf(all));
        setDay(chosen);
        setVisit(shown ?? null);
        setError(null);
        setDayError(null);
      } catch (e: any) {
        console.log('getTrackerVisit error ==>', e?.message);
        if (ticket !== ticketRef.current || mode === 'quiet') return;
        setVisit(null);
        setDays([]);
        setError(serverMessageOf(e));
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
        // A newer read than a tapped day's took over: it answers for that day too.
        if (ticket === ticketRef.current) setIsDayLoading(false);
      }
    },
    [patientId],
  );

  const readDay = useCallback(
    async (next: string) => {
      const ticket = ++ticketRef.current;
      pickedRef.current = next;
      setDay(next);
      setIsDayLoading(true);
      setDayError(null);
      try {
        const shown = await PatientTrackerRepository.getVisit(patientId, next);
        if (ticket !== ticketRef.current) return;
        setVisit(shown ?? null);
      } catch (e: any) {
        console.log('getTrackerVisit day error ==>', e?.message);
        if (ticket !== ticketRef.current) return;
        setVisit(null);
        setDayError(serverMessageOf(e));
      } finally {
        if (ticket === ticketRef.current) setIsDayLoading(false);
      }
    },
    [patientId],
  );

  useEffect(() => {
    pickedRef.current = '';
    load('initial');
  }, [load]);

  useReloadOnRefocus(() => load('quiet'));

  return {
    days,
    day,
    visit,
    isLoading,
    isRefreshing,
    isDayLoading,
    error,
    dayError,
    selectDay: (next: string) => {
      if (next && next !== day) readDay(next);
    },
    retryDay: () => readDay(day),
    retry: () => load('initial'),
    refresh: () => load('refresh'),
  };
};

export default useTrackerVisit;
