import { useEffect, useState } from 'react';
import { PatientTrackerRepository, TrackerTest } from '@app/core';

/**
 * Every test on one registration, for the Home card's "ready by" line — the
 * List has no due times. Read when the card shows a visit going on, and again
 * only when that visit gets a new step (its `lastAt` moves). A failed read
 * keeps what was shown; another person's tests are never handed back.
 */
export const useTrackerTests = (patientId: number, lastAt: string): TrackerTest[] | null => {
  const [read, setRead] = useState<{ patientId: number; tests: TrackerTest[] } | null>(null);

  useEffect(() => {
    if (!patientId) return undefined;
    let alive = true;
    PatientTrackerRepository.getVisit(patientId, '')
      .then(visit => {
        if (alive) setRead({ patientId, tests: visit?.tests ?? [] });
      })
      .catch((e: any) => {
        console.log('getTrackerTests error ==>', e?.message);
      });
    return () => {
      alive = false;
    };
  }, [patientId, lastAt]);

  return patientId && read?.patientId === patientId ? read?.tests ?? [] : null;
};

export default useTrackerTests;
