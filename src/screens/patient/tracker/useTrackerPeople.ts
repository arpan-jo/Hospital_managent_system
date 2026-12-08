import { useCallback, useEffect, useState } from 'react';
import { PatientTrackerRepository, TrackerPerson, serverMessageOf } from '@app/core';
import { useReloadOnRefocus } from '../../../hooks/useReloadOnRefocus';

/**
 * Visit Tracker's first screen: everyone on the account (the patient and the
 * family members they added) and where each is now. Read again whenever the
 * screen comes back into view, so a step taken at the hospital shows.
 */
export const useTrackerPeople = () => {
  const [people, setPeople] = useState<TrackerPerson[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  /** Null once read; otherwise the server's words, '' when it sent none. */
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (mode: 'initial' | 'quiet' | 'refresh' = 'initial') => {
    if (mode === 'initial') setIsLoading(true);
    if (mode === 'refresh') setIsRefreshing(true);
    try {
      const response = await PatientTrackerRepository.getPeople();
      setPeople(response ?? []);
      setError(null);
    } catch (e: any) {
      console.log('getTrackerPeople error ==>', e?.message);
      // A quiet re-read that fails keeps what is already on screen.
      if (mode !== 'quiet') {
        setPeople([]);
        setError(serverMessageOf(e));
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load('initial');
  }, [load]);

  useReloadOnRefocus(() => load('quiet'));

  return {
    people,
    isLoading,
    isRefreshing,
    error,
    retry: () => load('initial'),
    refresh: () => load('refresh'),
    /** Read again without a spinner; a failure keeps what is shown. */
    reload: () => load('quiet'),
  };
};

export default useTrackerPeople;
