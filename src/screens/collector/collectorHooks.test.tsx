// Stable across renders, as the real stores are.
const mockStores = { toastStore: { show: jest.fn() } };
const mockT = (key: string) => key;
const mockRepo = {
  getMe: jest.fn(),
  claim: jest.fn(),
  collect: jest.fn(),
  handover: jest.fn(),
  ping: jest.fn(),
};
const mockServerMessage = jest.fn((_e?: unknown) => '');

jest.mock('@app/core', () => ({
  CollectorRepository: {
    getMe: (...args: any[]) => mockRepo.getMe(...args),
    claim: (...args: any[]) => mockRepo.claim(...args),
    collect: (...args: any[]) => mockRepo.collect(...args),
    handover: (...args: any[]) => mockRepo.handover(...args),
    ping: (...args: any[]) => mockRepo.ping(...args),
  },
  readLocation: async () => ({ ok: false, reason: 'denied' }),
  watchLocation: async () => () => {},
  formatTaka: (n: number) => `৳${n}`,
  serverMessageOf: (e: unknown) => mockServerMessage(e),
  useStores: () => mockStores,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT }) }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: () => undefined }));

import React from 'react';
import { AppState } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { CollectorJob, CollectorJobs } from '@app/core';
import { CollectorProvider, useCollector } from './CollectorContext';
import { useCollectorActions } from './useCollectorActions';
import { withJob } from './useCollectorJobs';

const job = (over: Partial<CollectorJob>): CollectorJob =>
  ({ orderId: 1, status: 'assigned', tests: [], tubes: [], ...over }) as CollectorJob;
const day = (over: Partial<CollectorJobs>): CollectorJobs =>
  ({ jobs: [], toHandOver: [], cashInHand: 0, open: [], otherDays: [], history: [], ...over }) as CollectorJobs;

const settle = async (run?: () => unknown) => {
  await act(async () => {
    await run?.();
  });
};

beforeEach(() => {
  Object.values(mockRepo).forEach(fn => fn.mockReset());
  mockStores.toastStore.show.mockReset();
  mockServerMessage.mockReset().mockReturnValue('');
  Object.defineProperty(AppState, 'currentState', { value: 'background', configurable: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((() => ({ remove: jest.fn() })) as any);
});
afterEach(() => jest.restoreAllMocks());

describe('withJob', () => {
  it('moves a job I just took out of the open list and into my day', () => {
    const taken = job({ orderId: 9, status: 'assigned' });
    const next = withJob(day({ open: [job({ orderId: 9, status: 'requested' })], jobs: [job({ orderId: 1 })] }), taken);
    expect(next?.open).toEqual([]);
    expect(next?.jobs.map(row => row.orderId)).toEqual([1, 9]);
  });

  it('puts an answer in place wherever the job already is', () => {
    const moved = job({ orderId: 1, status: 'on_the_way' });
    const next = withJob(day({ jobs: [job({ orderId: 1 })], otherDays: [job({ orderId: 1 })] }), moved);
    expect(next?.jobs[0].status).toBe('on_the_way');
    expect(next?.otherDays[0].status).toBe('on_the_way');
    expect(withJob(null, moved)).toBeNull();
  });
});

describe('CollectorProvider', () => {
  let latest: ReturnType<typeof useCollector>;
  const Probe = () => {
    latest = useCollector();
    return null;
  };
  const mount = async (onCollector = jest.fn()) => {
    await settle(() => {
      TestRenderer.create(
        <CollectorProvider onCollector={onCollector}>
          <Probe />
        </CollectorProvider>,
      );
    });
    return onCollector;
  };

  it('turns a linked account into a collector and opens the collector screen once', async () => {
    mockRepo.getMe.mockResolvedValue({ collectorId: 4, name: 'Emdad', zones: '', checklist: [], onDuty: false });
    const onCollector = await mount();
    expect(latest.status).toBe('collector');
    expect(latest.me?.name).toBe('Emdad');
    await settle(() => latest.refreshMe());
    expect(onCollector).toHaveBeenCalledTimes(1);
  });

  it('rings once for a job not seen before — never on the first read', async () => {
    mockRepo.getMe.mockResolvedValue({ collectorId: 4, name: 'Emdad', zones: '', checklist: [], onDuty: false });
    await mount();
    await settle(() => latest.setJobs(day({ open: [job({ orderId: 1, status: 'requested' })] })));
    expect(mockStores.toastStore.show).not.toHaveBeenCalled();
    await settle(() =>
      latest.setJobs(day({ open: [job({ orderId: 1, status: 'requested' }), job({ orderId: 2, status: 'requested', patientName: 'Rima' })] })),
    );
    expect(mockStores.toastStore.show).toHaveBeenCalledWith('collector.newJob', 'info');
  });

  it('rings for a job the desk gave me even while it is confirmed, never for my visit sent back', async () => {
    mockRepo.getMe.mockResolvedValue({ collectorId: 4, name: 'Emdad', zones: '', checklist: [], onDuty: false });
    await mount();
    await settle(() => latest.setJobs(day({ jobs: [job({ orderId: 1, status: 'on_the_way' })] })));
    // The visit failed and went back to the desk: same job, now requested — no "New job".
    await settle(() => latest.setJobs(day({ jobs: [job({ orderId: 1, status: 'requested' })] })));
    expect(mockStores.toastStore.show).not.toHaveBeenCalled();
    // The desk gives me another one, still confirmed: that one rings.
    await settle(() =>
      latest.setJobs(
        day({ jobs: [job({ orderId: 1, status: 'requested' }), job({ orderId: 2, status: 'confirmed', patientName: 'Rima' })] }),
      ),
    );
    expect(mockStores.toastStore.show).toHaveBeenCalledWith('collector.newJob', 'info');
  });

  it('keeps a duty switch over a Me read that started before it', async () => {
    let answerOld!: (value: unknown) => void;
    mockRepo.getMe
      .mockResolvedValueOnce({ collectorId: 4, name: 'Emdad', zones: '', checklist: [], onDuty: false })
      .mockReturnValueOnce(new Promise(resolve => (answerOld = resolve)));
    await mount();
    let reading!: Promise<void>;
    await settle(() => {
      reading = latest.refreshMe();
    });
    await settle(() => latest.setMe({ collectorId: 4, name: 'Emdad', zones: '', checklist: [], onDuty: true }));
    await settle(async () => {
      answerOld({ collectorId: 4, name: 'Emdad', zones: '', checklist: [], onDuty: false });
      await reading;
    });
    expect(latest.me?.onDuty).toBe(true);
  });

  it('keeps a patient a patient on a 404, and waits when the answer could not be read', async () => {
    mockRepo.getMe.mockResolvedValueOnce(null);
    await mount();
    expect(latest.status).toBe('patient');

    mockRepo.getMe.mockRejectedValueOnce(new Error('offline'));
    await mount();
    expect(latest.status).toBe('checking');
  });
});

describe('useCollectorActions', () => {
  let actions: ReturnType<typeof useCollectorActions>;
  const onJob = jest.fn();
  const onChanged = jest.fn();
  const Probe = () => {
    actions = useCollectorActions({ onJob, onChanged });
    return null;
  };
  const mount = async () => {
    mockRepo.getMe.mockResolvedValue(null);
    await settle(() => {
      TestRenderer.create(
        <CollectorProvider>
          <Probe />
        </CollectorProvider>,
      );
    });
  };

  beforeEach(() => {
    onJob.mockReset();
    onChanged.mockReset();
  });

  it('never sends a second step while one is out — a second Collect would bill twice', async () => {
    let finish!: (value: unknown) => void;
    mockRepo.collect.mockReturnValue(new Promise(resolve => (finish = resolve)));
    await mount();

    let first!: Promise<unknown>;
    await settle(() => {
      first = actions.collect(job({}), 500, '');
    });
    await settle(() => actions.collect(job({}), 500, ''));
    expect(mockRepo.collect).toHaveBeenCalledTimes(1);

    await settle(async () => {
      finish(job({ status: 'collected' }));
      await first;
    });
    expect(onJob).toHaveBeenCalledWith(expect.objectContaining({ status: 'collected' }));
    expect(mockStores.toastStore.show).toHaveBeenCalledWith('collector.sampleCollected', 'success');
  });

  it('holds the step lock across screens — a reopened job screen cannot send a second Collect', async () => {
    let finish!: (value: unknown) => void;
    mockRepo.collect.mockReturnValue(new Promise(resolve => (finish = resolve)));
    mockRepo.getMe.mockResolvedValue(null);
    let other!: ReturnType<typeof useCollectorActions>;
    const Other = () => {
      other = useCollectorActions({});
      return null;
    };
    await settle(() => {
      TestRenderer.create(
        <CollectorProvider>
          <Probe />
          <Other />
        </CollectorProvider>,
      );
    });

    let first!: Promise<unknown>;
    await settle(() => {
      first = actions.collect(job({ orderId: 5 }), 500, '');
    });
    expect(other.isBusy('collect', 5)).toBe(true);
    await settle(() => other.collect(job({ orderId: 5 }), 500, ''));
    expect(mockRepo.collect).toHaveBeenCalledTimes(1);

    await settle(async () => {
      finish(job({ orderId: 5, status: 'collected' }));
      await first;
    });
    expect(other.isBusy()).toBe(false);
  });

  it("shows the server's words on a refusal and reads the day again", async () => {
    mockRepo.claim.mockRejectedValue(new Error('409'));
    mockServerMessage.mockReturnValue('This job is no longer open — another collector may have taken it.');
    await mount();
    let answer: unknown = 'not yet';
    await settle(async () => {
      answer = await actions.claim(job({ orderId: 9 }));
    });
    expect(answer).toBeUndefined();
    expect(mockStores.toastStore.show).toHaveBeenCalledWith(
      'This job is no longer open — another collector may have taken it.',
      'error',
    );
    expect(onChanged).toHaveBeenCalled();
  });

  it('reports the handover and the cash deposit, or why there was none, in one message', async () => {
    mockRepo.handover
      .mockResolvedValueOnce({ orders: 2, cash: 900, deposits: ['CD-7'], depositProblem: '' })
      .mockResolvedValueOnce({ orders: 1, cash: 300, deposits: [], depositProblem: 'hand it to the counter' });
    await mount();
    await settle(() => actions.handover());
    expect(mockStores.toastStore.show).toHaveBeenLastCalledWith('collector.handedOver\ncollector.depositWaiting', 'success', 6000);
    await settle(() => actions.handover());
    expect(mockStores.toastStore.show).toHaveBeenLastCalledWith('collector.handedOver\nhand it to the counter', 'warning', 6000);
  });

  it('says "SMS not sent" when the server gives no reason', async () => {
    (mockRepo as any).sendInvoiceSms = jest.fn().mockRejectedValue(new Error('500'));
    await mount();
    // sendInvoiceSms is not in the module mock: the call itself fails the same way a server fault would.
    await settle(() => actions.sendSms(job({ orderId: 3 })));
    expect(mockStores.toastStore.show).toHaveBeenLastCalledWith('collector.smsNotSent', 'error');
  });
});
