import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { LabOrder, LabOrderRepository, isActiveLabOrder, serverMessageOf } from '@app/core';

/** As often as the portal re-reads the orders — a collector's step shows without a pull. */
export const LAB_ORDERS_POLL_MS = 10_000;

/**
 * The account's home-collection orders, as the portal's page reads them — again
 * each time the screen comes into view (an order placed or cancelled elsewhere
 * shows on return), on a pull, and every 10 s while the screen is in view, the
 * app is open and an order is still going. Never in the background. A failed
 * re-read keeps what is shown.
 *
 * `followOrderId`: one order's screen — the timer runs only while that order is
 * still going. There is no single-order read; the portal also reads the list.
 */
export const useLabOrders = (followOrderId?: number) => {
  const [orders, setOrders] = useState<LabOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  /** Null once read; the server's words ('' for none) while nothing could be read. */
  const [error, setError] = useState<string | null>(null);
  const isMountedRef = useRef(true);
  const readRef = useRef(0);
  const hasLoadedRef = useRef(false);
  const ordersRef = useRef<LabOrder[]>([]);
  /** Reads still out — a timer tick waits for them rather than stacking another. */
  const inFlightRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const show = useCallback((rows: LabOrder[]) => {
    ordersRef.current = rows;
    setOrders(rows);
  }, []);

  const load = useCallback(
    async (pulled = false) => {
      const read = ++readRef.current;
      inFlightRef.current += 1;
      if (pulled) setIsRefreshing(true);
      else if (!hasLoadedRef.current) setIsLoading(true);
      try {
        const rows = await LabOrderRepository.getMyOrders();
        if (!isMountedRef.current || read !== readRef.current) return;
        show(rows ?? []);
        setError(null);
        hasLoadedRef.current = true;
      } catch (e: any) {
        if (!isMountedRef.current || read !== readRef.current) return;
        console.log('getMyLabOrders error ==>', e?.message);
        if (!hasLoadedRef.current) setError(serverMessageOf(e));
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        if (isMountedRef.current && read === readRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [show],
  );

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setInterval> | null = null;
      const stillGoing = () => {
        if (!followOrderId) return ordersRef.current.some(order => isActiveLabOrder(order));
        const row = ordersRef.current.find(order => order?.orderId === followOrderId);
        // Not read yet (the first read failed): keep trying — the screen shows the list's copy meanwhile.
        return row ? isActiveLabOrder(row) : !hasLoadedRef.current;
      };
      const tick = () => {
        if (inFlightRef.current === 0 && stillGoing()) load();
      };
      const start = () => {
        if (!timer) timer = setInterval(tick, LAB_ORDERS_POLL_MS);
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
      };
    }, [load, followOrderId]),
  );

  /**
   * The order as a cancel answered with it. A read already out would bring the
   * old state back, so it is set aside.
   */
  const replaceOrder = useCallback(
    (updated: LabOrder) => {
      if (!updated?.orderId) return;
      readRef.current += 1;
      setIsRefreshing(false);
      const rows = ordersRef.current;
      // Not read yet (the screen opened from the list's copy): it joins the list.
      show(
        rows.some(order => order?.orderId === updated?.orderId)
          ? rows.map(order => (order?.orderId === updated?.orderId ? updated : order))
          : [updated, ...rows],
      );
    },
    [show],
  );

  // Still going first, then the rest — the portal's two lists.
  const active = useMemo(() => (orders ?? []).filter(order => isActiveLabOrder(order)), [orders]);
  const past = useMemo(() => (orders ?? []).filter(order => !isActiveLabOrder(order)), [orders]);

  return {
    orders,
    active,
    past,
    isLoading,
    isRefreshing,
    error,
    replaceOrder,
    refresh: () => load(true),
    retry: () => {
      hasLoadedRef.current = false;
      return load();
    },
  };
};

export type LabOrdersViewModel = ReturnType<typeof useLabOrders>;
