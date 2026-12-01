// The real "still going" rule, without the network layer behind the repository.
jest.mock('../../../../packages/core/src/network/apiRequest', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@app/core', () => {
  const actual = jest.requireActual('../../../../packages/core/src/repositories/LabOrderRepository');
  return {
    LabOrderRepository: { getMyOrders: jest.fn() },
    isActiveLabOrder: actual.isActiveLabOrder,
    serverMessageOf: () => '',
  };
});

// The screen is always in view here: the focus effect runs as a plain effect.
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

import React from 'react';
import { AppState } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { LabOrderRepository } from '@app/core';
import { LAB_ORDERS_POLL_MS, LabOrdersViewModel, useLabOrders } from './useLabOrders';

const getMyOrders = LabOrderRepository.getMyOrders as jest.Mock;
const remove = jest.fn();
/** The app-state listener the hook registered — the test plays the OS. */
let onAppState: ((state: string) => void) | undefined;
let latest: LabOrdersViewModel;

const row = (orderId: number, status: string) => ({ orderId, status }) as any;

const Probe = ({ followOrderId }: { followOrderId?: number }) => {
  latest = useLabOrders(followOrderId);
  return null;
};

const mount = async (followOrderId?: number) => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<Probe followOrderId={followOrderId} />);
  });
  return renderer;
};

/** Moves the clock on and lets the reads it started settle. */
const wait = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

describe('useLabOrders', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    getMyOrders.mockReset();
    remove.mockReset();
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, handler: any) => {
      onAppState = handler;
      return { remove };
    }) as any);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reads in view, then every 10 s while an order is still going', async () => {
    getMyOrders.mockResolvedValue([row(1, 'on_the_way'), row(2, 'completed')]);
    const renderer = await mount();
    expect(getMyOrders).toHaveBeenCalledTimes(1);
    expect(latest.active.map(order => order.orderId)).toEqual([1]);
    expect(latest.past.map(order => order.orderId)).toEqual([2]);

    await wait(LAB_ORDERS_POLL_MS);
    expect(getMyOrders).toHaveBeenCalledTimes(2);

    await act(async () => {
      renderer.unmount();
    });
    await wait(LAB_ORDERS_POLL_MS * 3);
    expect(getMyOrders).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalled();
  });

  it('stops re-reading once nothing is going', async () => {
    getMyOrders.mockResolvedValue([row(1, 'completed'), row(2, 'cancelled')]);
    await mount();
    await wait(LAB_ORDERS_POLL_MS * 3);
    expect(getMyOrders).toHaveBeenCalledTimes(1);
  });

  it('follows one order only while that order is going', async () => {
    getMyOrders.mockResolvedValue([row(1, 'report_ready'), row(2, 'cancelled')]);
    await mount(2);
    await wait(LAB_ORDERS_POLL_MS * 2);
    expect(getMyOrders).toHaveBeenCalledTimes(1);
  });

  it('never stacks a read on one still out', async () => {
    getMyOrders.mockResolvedValueOnce([row(1, 'requested')]).mockReturnValue(new Promise(() => {}));
    await mount();
    await wait(LAB_ORDERS_POLL_MS);
    expect(getMyOrders).toHaveBeenCalledTimes(2);
    await wait(LAB_ORDERS_POLL_MS * 3);
    expect(getMyOrders).toHaveBeenCalledTimes(2);
  });

  it('pauses in the background and reads again on return', async () => {
    getMyOrders.mockResolvedValue([row(1, 'assigned')]);
    await mount();
    await act(async () => {
      onAppState?.('background');
    });
    await wait(LAB_ORDERS_POLL_MS * 3);
    expect(getMyOrders).toHaveBeenCalledTimes(1);

    await act(async () => {
      onAppState?.('active');
    });
    expect(getMyOrders).toHaveBeenCalledTimes(2);
    await wait(LAB_ORDERS_POLL_MS);
    expect(getMyOrders).toHaveBeenCalledTimes(3);
  });

  it('keeps a cancel the server answered with over a read that was already out', async () => {
    let answerOld!: (rows: any[]) => void;
    getMyOrders
      .mockResolvedValueOnce([row(1, 'assigned')])
      .mockReturnValueOnce(new Promise(resolve => (answerOld = resolve)));
    await mount(1);
    await wait(LAB_ORDERS_POLL_MS);
    expect(getMyOrders).toHaveBeenCalledTimes(2);

    await act(async () => {
      latest.replaceOrder(row(1, 'cancelled'));
    });
    expect(latest.orders[0].status).toBe('cancelled');

    await act(async () => {
      answerOld([row(1, 'assigned')]);
    });
    expect(latest.orders[0].status).toBe('cancelled');
  });

  it('keeps following an order whose first read failed', async () => {
    getMyOrders.mockRejectedValueOnce(new Error('timeout')).mockResolvedValue([row(1, 'on_the_way')]);
    await mount(1);
    expect(getMyOrders).toHaveBeenCalledTimes(1);

    await wait(LAB_ORDERS_POLL_MS);
    expect(getMyOrders).toHaveBeenCalledTimes(2);
    expect(latest.orders[0].status).toBe('on_the_way');
  });

  it('adds an order the screen had only from the list', async () => {
    getMyOrders.mockResolvedValue([]);
    await mount(9);
    await act(async () => {
      latest.replaceOrder(row(9, 'cancelled'));
    });
    expect(latest.orders.map(order => order.orderId)).toEqual([9]);
  });
});
