import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { LabOrderRepository, LabOrderTrack } from '@app/core';

/** As often as the portal asks — the collector's phone reports about every 10 s while on the way. */
export const TRACK_POLL_MS = 8_000;
/** "Updated n min ago" moves on without a new answer. */
export const TRACK_CLOCK_MS = 15_000;

/**
 * Where the collector is, for one order on the way — read when the screen
 * comes into view, then every 8 s while it stays in view, the app is open and
 * `enabled` holds. Never in the background; never two reads at once. A failed
 * read keeps the last answer; with none yet, there is nothing to show, as on
 * the portal.
 */
export const useLabOrderTrack = (orderId: number, enabled: boolean) => {
  const [track, setTrack] = useState<LabOrderTrack | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const inFlightRef = useRef(false);
  const isMountedRef = useRef(true);

  // Set again on every mount: Fast Refresh and Strict Mode run the cleanup, then the effect again.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Another order: forget the last one's collector.
  useEffect(() => {
    setTrack(null);
  }, [orderId]);

  const load = useCallback(async () => {
    if (!enabled || !orderId || inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const answer = await LabOrderRepository.track(orderId);
      if (isMountedRef.current) {
        setTrack(answer ?? null);
        setNow(Date.now());
      }
    } catch (e: any) {
      console.log('trackLabOrder error ==>', e?.message);
    } finally {
      inFlightRef.current = false;
    }
  }, [enabled, orderId]);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return undefined;
      let poll: ReturnType<typeof setInterval> | null = null;
      let clock: ReturnType<typeof setInterval> | null = null;
      const start = () => {
        if (!poll) poll = setInterval(load, TRACK_POLL_MS);
        if (!clock) clock = setInterval(() => setNow(Date.now()), TRACK_CLOCK_MS);
      };
      const stop = () => {
        if (poll) clearInterval(poll);
        if (clock) clearInterval(clock);
        poll = null;
        clock = null;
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
      };
    }, [enabled, load]),
  );

  return { track: enabled ? track : null, now };
};

export default useLabOrderTrack;
