const mockTrack = jest.fn();
jest.mock('@app/core', () => ({ LabOrderRepository: { track: (...args: any[]) => mockTrack(...args) } }));

// The screen is always in view here: the focus effect runs as a plain effect.
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  return { useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});

import React from 'react';
import { AppState } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { TRACK_POLL_MS, useLabOrderTrack } from './useLabOrderTrack';

let latest: ReturnType<typeof useLabOrderTrack>;
const Probe = ({ enabled }: { enabled: boolean }) => {
  latest = useLabOrderTrack(3, enabled);
  return null;
};

const mount = async (enabled: boolean) => {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<Probe enabled={enabled} />);
  });
  return renderer;
};

const wait = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

describe('useLabOrderTrack', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockTrack.mockReset();
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
    jest.spyOn(AppState, 'addEventListener').mockImplementation((() => ({ remove: jest.fn() })) as any);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reads at once, then every 8 s, and stops when the screen goes', async () => {
    mockTrack.mockResolvedValue({ live: true, collectorLat: 23.8, collectorLng: 90.3 });
    const renderer = await mount(true);
    expect(mockTrack).toHaveBeenCalledWith(3);
    expect(latest.track).toMatchObject({ live: true });

    // One step at a time: a tick never starts a read while one is out.
    await wait(TRACK_POLL_MS);
    await wait(TRACK_POLL_MS);
    expect(mockTrack).toHaveBeenCalledTimes(3);

    await act(async () => {
      renderer.unmount();
    });
    await wait(TRACK_POLL_MS * 3);
    expect(mockTrack).toHaveBeenCalledTimes(3);
  });

  it('never starts a read while one is still out', async () => {
    mockTrack.mockReturnValue(new Promise(() => {}));
    await mount(true);
    await wait(TRACK_POLL_MS);
    await wait(TRACK_POLL_MS);
    expect(mockTrack).toHaveBeenCalledTimes(1);
  });

  it('never reads when the order is not on the way', async () => {
    await mount(false);
    await wait(TRACK_POLL_MS * 3);
    expect(mockTrack).not.toHaveBeenCalled();
    expect(latest.track).toBeNull();
  });

  it('keeps the last position when a read fails', async () => {
    mockTrack.mockResolvedValueOnce({ live: true, collectorName: 'Rahim' }).mockRejectedValue(new Error('timeout'));
    await mount(true);
    await wait(TRACK_POLL_MS);
    expect(latest.track).toMatchObject({ collectorName: 'Rahim' });
  });
});
