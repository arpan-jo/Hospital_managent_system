import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  HomeCollectionSlot,
  LabOrder,
  LabOrderRepository,
  serverMessageOf,
  useStores,
} from '@app/core';
import { LAB_ORDER_SLOTS, rescheduleDays } from './labOrderUi';

/**
 * Moving an order to another day and time, as the portal's Reschedule panel
 * does: today and the four days after it; the day's capacity slots, a free one
 * required; or, where the hospital set up no slots, one of the fixed windows.
 * The server checks it all again and answers with the order.
 *
 * Unlike the portal, a failed slot read shows as a failure with a retry, not
 * as "no slots" — that would send a fixed window the server then refuses.
 */
export const useLabOrderReschedule = (
  order: LabOrder | null,
  visible: boolean,
  onDone: (updated: LabOrder | null) => void,
) => {
  const { t } = useTranslation();
  const { toastStore } = useStores();
  const days = useMemo(() => (visible ? rescheduleDays() : []), [visible]);
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState<HomeCollectionSlot | null>(null);
  const [fixedWindow, setFixedWindow] = useState<string>(LAB_ORDER_SLOTS[0]?.value ?? '');
  const [slots, setSlots] = useState<HomeCollectionSlot[]>([]);
  const [closed, setClosed] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  /** Null once read; the server's words ('' for none) when the day could not be read. */
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const readRef = useRef(0);
  const isMountedRef = useRef(true);

  // Set again on every mount: Fast Refresh and Strict Mode run the cleanup, then the effect again.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Opening starts on the order's own day when it is still offered, else today;
  // its own window when it had one, else morning.
  useEffect(() => {
    if (!visible) return;
    const own = order?.preferredDate ?? '';
    setDate((days ?? []).includes(own) ? own : days?.[0] ?? '');
    setSlot(null);
    setFixedWindow(
      LAB_ORDER_SLOTS.find(option => option?.value === order?.preferredTime)?.value ?? LAB_ORDER_SLOTS[0]?.value ?? '',
    );
  }, [visible, days, order?.preferredDate, order?.preferredTime]);

  const loadSlots = useCallback(async () => {
    const registrationId = order?.patientRegistrationId ?? 0;
    if (!visible || !date) return;
    // No registration to ask for: the day cannot be read — say so (Retry, Save held), never
    // fall back to the fixed windows, which the server refuses for a slot-based branch.
    if (!registrationId) {
      setSlots([]);
      setClosed('');
      setError('');
      return;
    }
    const read = ++readRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const day = await LabOrderRepository.getSlots(registrationId, date, order?.zoneId ?? null);
      if (!isMountedRef.current || read !== readRef.current) return;
      setSlots(day?.slots ?? []);
      setClosed(day?.closed ?? '');
    } catch (e: any) {
      if (!isMountedRef.current || read !== readRef.current) return;
      console.log('getLabOrderSlots error ==>', e?.message);
      setSlots([]);
      setClosed('');
      setError(serverMessageOf(e));
    } finally {
      if (isMountedRef.current && read === readRef.current) setIsLoading(false);
    }
  }, [visible, date, order?.patientRegistrationId, order?.zoneId]);

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  /** The day on screen now — a save that fails later reads that day, not the one it was sent for. */
  const loadSlotsRef = useRef(loadSlots);
  loadSlotsRef.current = loadSlots;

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

  const pickSlot = useCallback((picked: HomeCollectionSlot) => {
    if (picked?.available) setSlot(picked);
  }, []);

  const hasSlots = (slots?.length ?? 0) > 0;
  const canSave =
    !!order?.orderId &&
    !!date &&
    !isLoading &&
    !isSaving &&
    error === null &&
    !closed &&
    (hasSlots ? !!slot?.available : !!fixedWindow);

  const save = useCallback(async () => {
    if (!canSave || !order?.orderId) return;
    setIsSaving(true);
    try {
      const updated = await LabOrderRepository.reschedule({
        orderId: order?.orderId,
        preferredDate: date,
        slotId: hasSlots ? slot?.slotId ?? null : null,
        preferredTime: hasSlots ? null : fixedWindow,
      });
      // The backend answers with the order and no words of its own.
      toastStore.show(t('homeCollection.rescheduled'), 'success');
      onDone?.(updated);
    } catch (e: any) {
      console.log('rescheduleLabOrder error ==>', e?.message);
      toastStore.show(serverMessageOf(e) || t('common.somethingWentWrong'), 'error');
      // A slot can fill up between choosing and confirming: read the day again.
      loadSlotsRef.current?.();
    } finally {
      if (isMountedRef.current) setIsSaving(false);
    }
  }, [canSave, order?.orderId, date, hasSlots, slot?.slotId, fixedWindow, toastStore, t, onDone]);

  return {
    days,
    date,
    pickDate,
    slots,
    slot,
    pickSlot,
    closed,
    fixedWindow,
    setFixedWindow,
    isLoading,
    error,
    retry: loadSlots,
    isSaving,
    canSave,
    save,
  };
};

export type LabOrderRescheduleViewModel = ReturnType<typeof useLabOrderReschedule>;
