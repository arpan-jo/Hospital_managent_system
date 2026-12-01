import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CollectorJob,
  CollectorPosition,
  CollectorRepository,
  formatTaka,
  readLocation,
  serverMessageOf,
  useStores,
} from '@app/core';
import { useCollector } from './CollectorContext';

export type CollectorAction =
  | 'claim'
  | 'accept'
  | 'reject'
  | 'start'
  | 'arrive'
  | 'verify'
  | 'collect'
  | 'fail'
  | 'sms'
  | 'handover'
  | 'duty';

/**
 * Every step a collector takes, as the portal sends it: one at a time — a
 * second Collect would raise a second bill, a second Handover a second
 * deposit — with the phone's position when a quick fix is there, and the
 * server's words on a refusal (ours only when it sends none). A step that
 * answers with the job hands it to `onJob`; then the day is read again.
 */
export const useCollectorActions = ({
  onJob,
  onChanged,
}: {
  onJob?: (job: CollectorJob | null) => void;
  /** Read the day again. */
  onChanged?: () => void;
}) => {
  const { t } = useTranslation();
  const { toastStore } = useStores();
  const { setHere, refreshMe, setMe, me, step, beginStep, endStep, markMeStale } = useCollector();
  // The lock lives in the shared state: a step still out from a screen that was left is seen by
  // the reopened one, so a second Collect cannot go while the first is on its way.
  const busy = step as { action: CollectorAction; orderId: number } | null;

  /** One quick try for the position, never holding a step up for long. */
  const locate = useCallback(async (): Promise<CollectorPosition> => {
    const found = await readLocation(false);
    if (!found?.ok) return null;
    const here = { lat: found.lat, lng: found.lng };
    setHere(here);
    return here;
  }, [setHere]);

  const run = useCallback(
    async <T>(
      action: CollectorAction,
      orderId: number,
      work: () => Promise<T>,
      fallbackKey = 'common.somethingWentWrong',
    ): Promise<T | undefined> => {
      if (!beginStep({ action, orderId })) return undefined;
      try {
        return await work();
      } catch (e: any) {
        console.log(`collector ${action} error ==>`, e?.message);
        toastStore.show(serverMessageOf(e) || t(fallbackKey), 'error');
        // Not mine any more, or no longer a collector (the desk unlinked the account).
        if (e?.status === 404) refreshMe();
        // A refusal often means the job moved on elsewhere: read what it is now.
        onChanged?.();
        return undefined;
      } finally {
        endStep();
      }
    },
    [beginStep, endStep, toastStore, t, onChanged, refreshMe],
  );

  const settle = useCallback(
    (job: CollectorJob | null) => {
      onJob?.(job);
      onChanged?.();
      return job;
    },
    [onJob, onChanged],
  );

  /** An open job: mine if nobody was quicker. Answers with it, to open it. */
  const claim = useCallback(
    (job: CollectorJob) =>
      run('claim', job?.orderId ?? 0, async () => {
        const taken = await CollectorRepository.claim(job?.orderId ?? 0, await locate());
        toastStore.show(t('collector.claimed'), 'success');
        return settle(taken);
      }),
    [run, locate, toastStore, t, settle],
  );

  const accept = useCallback(
    (job: CollectorJob) =>
      run('accept', job?.orderId ?? 0, async () => settle(await CollectorRepository.accept(job?.orderId ?? 0))),
    [run, settle],
  );

  const reject = useCallback(
    (job: CollectorJob, note: string) =>
      run('reject', job?.orderId ?? 0, async () => {
        await CollectorRepository.reject(job?.orderId ?? 0, note);
        onChanged?.();
        return true;
      }),
    [run, onChanged],
  );

  const start = useCallback(
    (job: CollectorJob) =>
      run('start', job?.orderId ?? 0, async () =>
        settle(await CollectorRepository.start(job?.orderId ?? 0, await locate())),
      ),
    [run, locate, settle],
  );

  const arrive = useCallback(
    (job: CollectorJob) =>
      run('arrive', job?.orderId ?? 0, async () =>
        settle(await CollectorRepository.arrive(job?.orderId ?? 0, await locate())),
      ),
    [run, locate, settle],
  );

  const verify = useCallback(
    (job: CollectorJob, otp: string) =>
      run('verify', job?.orderId ?? 0, async () =>
        settle(await CollectorRepository.verifyOtp(job?.orderId ?? 0, otp, await locate())),
      ),
    [run, locate, settle],
  );

  const collect = useCallback(
    (job: CollectorJob, cash: number | null, note: string) =>
      run('collect', job?.orderId ?? 0, async () => {
        const done = await CollectorRepository.collect(job?.orderId ?? 0, cash, note, await locate());
        toastStore.show(t('collector.sampleCollected'), 'success');
        return settle(done);
      }),
    [run, locate, toastStore, t, settle],
  );

  /** Back to the desk with the reason. True once sent — the screen then leaves the job. */
  const fail = useCallback(
    (job: CollectorJob, note: string) =>
      run('fail', job?.orderId ?? 0, async () => {
        await CollectorRepository.fail(job?.orderId ?? 0, note, await locate());
        onChanged?.();
        return true;
      }),
    [run, locate, onChanged],
  );

  const sendSms = useCallback(
    (job: CollectorJob) =>
      run(
        'sms',
        job?.orderId ?? 0,
        async () => {
          const said = await CollectorRepository.sendInvoiceSms(job?.orderId ?? 0);
          toastStore.show(said || t('collector.smsSent'), 'success');
          return true;
        },
        'collector.smsNotSent',
      ),
    [run, toastStore, t],
  );

  /** Every collected sample and its cash to the branch; the deposit codes, or why there are none. */
  const handover = useCallback(
    () =>
      run('handover', 0, async () => {
        const result = await CollectorRepository.handover();
        // One message: the handover, then the deposit or why there is none — two would replace each other.
        const done = t('collector.handedOver', { orders: result?.orders ?? 0, cash: formatTaka(result?.cash ?? 0) });
        const deposits = result?.deposits ?? [];
        const second = deposits.length
          ? t('collector.depositWaiting', { codes: deposits.join(', ') })
          : result?.depositProblem ?? '';
        toastStore.show(second ? `${done}\n${second}` : done, result?.depositProblem && !deposits.length ? 'warning' : 'success', 6000);
        onChanged?.();
        return result;
      }),
    [run, toastStore, t, onChanged],
  );

  /** On or off duty, with the position when there is one; Me is read again. */
  const setDuty = useCallback(
    (onDuty: boolean) =>
      run('duty', 0, async () => {
        // A Me read already out predates the switch: it must not flip it back.
        markMeStale();
        const answered = await CollectorRepository.ping(await locate(), onDuty);
        if (me && typeof answered === 'boolean') setMe({ ...me, onDuty: answered });
        await refreshMe(true);
        return true;
      }),
    [run, locate, me, setMe, refreshMe, markMeStale],
  );

  return {
    busy,
    isBusy: (action?: CollectorAction, orderId?: number) =>
      !!busy && (!action || busy.action === action) && (orderId === undefined || busy.orderId === orderId),
    claim,
    accept,
    reject,
    start,
    arrive,
    verify,
    collect,
    fail,
    sendSms,
    handover,
    setDuty,
  };
};

export type CollectorActions = ReturnType<typeof useCollectorActions>;
