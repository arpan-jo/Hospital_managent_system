// Stable across renders, as the real stores are.
const mockStores = { toastStore: { show: jest.fn() } };
const mockT = (key: string) => key;
const mockRepo = { getSlots: jest.fn(), reschedule: jest.fn() };
const mockServerMessage = jest.fn((_e?: unknown) => '');

jest.mock('@app/core', () => {
  const format = jest.requireActual('../../../../packages/core/src/utils/format');
  return {
    LabOrderRepository: {
      getSlots: (...args: any[]) => mockRepo.getSlots(...args),
      reschedule: (...args: any[]) => mockRepo.reschedule(...args),
    },
    serverMessageOf: (e: unknown) => mockServerMessage(e),
    useStores: () => mockStores,
    toISODate: format.toISODate,
    to12Hour: format.to12Hour,
  };
});
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT }) }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { LabOrder } from '@app/core';
import { useLabOrderReschedule } from './useLabOrderReschedule';

let viewModel: ReturnType<typeof useLabOrderReschedule>;
const onDone = jest.fn();

const order = (over: Partial<LabOrder> = {}): LabOrder =>
  ({
    orderId: 3,
    status: 'assigned',
    patientRegistrationId: 2313,
    zoneId: 4,
    preferredDate: '2026-12-02',
    preferredTime: '16:00-19:00',
    ...over,
  }) as LabOrder;

const Probe = ({ value, visible = true }: { value: LabOrder; visible?: boolean }) => {
  viewModel = useLabOrderReschedule(value, visible, onDone);
  return null;
};

const mount = async (value: LabOrder) => {
  await act(async () => {
    TestRenderer.create(<Probe value={value} />);
  });
};

const settle = async (run?: () => unknown) => {
  await act(async () => {
    await run?.();
  });
};

const slot = (slotId: number, startTime: string, available = true) => ({
  slotId,
  startTime,
  endTime: `${String(Number(startTime.slice(0, 2)) + 1).padStart(2, '0')}:00`,
  left: available ? 2 : 0,
  available,
  reason: available ? '' : 'Full',
});

describe('useLabOrderReschedule', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval'] });
    jest.setSystemTime(new Date(2026, 10, 30, 9, 0));
    mockRepo.getSlots.mockReset();
    mockRepo.reschedule.mockReset();
    mockStores.toastStore.show.mockReset();
    mockServerMessage.mockReset().mockReturnValue('');
    onDone.mockReset();
  });

  afterEach(() => jest.useRealTimers());

  it('opens on the order day when it is still offered, and reads that day for its zone', async () => {
    mockRepo.getSlots.mockResolvedValue({ closed: '', slots: [] });
    await mount(order());
    expect(viewModel.days).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    expect(viewModel.date).toBe('2026-12-02');
    expect(mockRepo.getSlots).toHaveBeenLastCalledWith(2313, '2026-12-02', 4);
  });

  it('without a registration to ask for, says the day could not be read — never the fixed windows', async () => {
    await mount(order({ patientRegistrationId: 0 }));
    expect(mockRepo.getSlots).not.toHaveBeenCalled();
    expect(viewModel.error).toBe('');
    expect(viewModel.slots).toEqual([]);
  });

  it('opens on today when the order day is out of reach', async () => {
    mockRepo.getSlots.mockResolvedValue({ closed: '', slots: [] });
    await mount(order({ preferredDate: '2026-12-20' }));
    expect(viewModel.date).toBe('2026-11-30');
  });

  it('needs a free slot on a day with slots, and sends only the slot', async () => {
    mockRepo.getSlots.mockResolvedValue({ closed: '', slots: [slot(11, '09:00'), slot(12, '10:00', false)] });
    mockRepo.reschedule.mockResolvedValue({ orderId: 3 });
    await mount(order());
    expect(viewModel.canSave).toBe(false);

    await settle(() => viewModel.pickSlot(slot(12, '10:00', false)));
    expect(viewModel.slot).toBeNull();

    await settle(() => viewModel.pickSlot(slot(11, '09:00')));
    expect(viewModel.canSave).toBe(true);
    await settle(() => viewModel.save());

    expect(mockRepo.reschedule).toHaveBeenCalledWith({
      orderId: 3,
      preferredDate: '2026-12-02',
      slotId: 11,
      preferredTime: null,
    });
    expect(mockStores.toastStore.show).toHaveBeenCalledWith('homeCollection.rescheduled', 'success');
    expect(onDone).toHaveBeenCalledWith({ orderId: 3 });
  });

  it('keeps the order window where the hospital has no slots, and sends it', async () => {
    mockRepo.getSlots.mockResolvedValue({ closed: '', slots: [] });
    mockRepo.reschedule.mockResolvedValue(null);
    await mount(order());
    expect(viewModel.fixedWindow).toBe('16:00-19:00');
    expect(viewModel.canSave).toBe(true);

    await settle(() => viewModel.pickDate('2026-12-01'));
    await settle(() => viewModel.save());
    expect(mockRepo.reschedule).toHaveBeenCalledWith({
      orderId: 3,
      preferredDate: '2026-12-01',
      slotId: null,
      preferredTime: '16:00-19:00',
    });
  });

  it('blocks a day the server shut', async () => {
    mockRepo.getSlots.mockResolvedValue({ closed: 'Holiday — no home collection on this day.', slots: [] });
    await mount(order());
    expect(viewModel.closed).toBe('Holiday — no home collection on this day.');
    expect(viewModel.canSave).toBe(false);
  });

  it('shows a failed read as a failure, not as a day with no slots, and reads again on retry', async () => {
    mockServerMessage.mockReturnValue('Invalid date. Use yyyy-MM-dd.');
    mockRepo.getSlots.mockRejectedValueOnce(new Error('400')).mockResolvedValue({ closed: '', slots: [] });
    await mount(order());
    expect(viewModel.error).toBe('Invalid date. Use yyyy-MM-dd.');
    expect(viewModel.canSave).toBe(false);

    await settle(() => viewModel.retry());
    expect(viewModel.error).toBeNull();
    expect(viewModel.canSave).toBe(true);
  });

  it('shows the server words when the move is refused, and reads the day again', async () => {
    mockRepo.getSlots.mockResolvedValue({ closed: '', slots: [slot(11, '09:00')] });
    mockRepo.reschedule.mockRejectedValue(new Error('400'));
    mockServerMessage.mockReturnValue('This slot cannot be booked: Full. Please pick another.');
    await mount(order());
    await settle(() => viewModel.pickSlot(slot(11, '09:00')));
    const reads = mockRepo.getSlots.mock.calls.length;

    await settle(() => viewModel.save());

    expect(mockStores.toastStore.show).toHaveBeenCalledWith(
      'This slot cannot be booked: Full. Please pick another.',
      'error',
    );
    expect(onDone).not.toHaveBeenCalled();
    expect(mockRepo.getSlots.mock.calls.length).toBe(reads + 1);
  });

  it('after a failed move, reads the day on screen, not the one it was sent for', async () => {
    let failSave!: (e: Error) => void;
    mockRepo.getSlots.mockImplementation((_reg: number, day: string) =>
      Promise.resolve({ closed: '', slots: [slot(day === '2026-12-02' ? 11 : 21, '09:00')] }),
    );
    mockRepo.reschedule.mockReturnValue(new Promise((_resolve, reject) => (failSave = reject)));
    await mount(order());
    await settle(() => viewModel.pickSlot(slot(11, '09:00')));
    let saving!: Promise<void>;
    await settle(() => {
      saving = viewModel.save();
    });
    await settle(() => viewModel.pickDate('2026-12-03'));

    await settle(async () => {
      failSave(new Error('400'));
      await saving;
    });

    expect(mockRepo.getSlots).toHaveBeenLastCalledWith(2313, '2026-12-03', 4);
    expect(viewModel.slots.map(row => row.slotId)).toEqual([21]);
  });

  it('lets go of a chosen slot that a fresh read finds full', async () => {
    mockRepo.getSlots
      .mockResolvedValueOnce({ closed: '', slots: [slot(11, '09:00')] })
      .mockResolvedValue({ closed: '', slots: [slot(11, '09:00', false)] });
    mockRepo.reschedule.mockRejectedValue(new Error('400'));
    await mount(order());
    await settle(() => viewModel.pickSlot(slot(11, '09:00')));
    expect(viewModel.canSave).toBe(true);

    await settle(() => viewModel.save());

    expect(viewModel.slot).toBeNull();
    expect(viewModel.canSave).toBe(false);
  });
});
