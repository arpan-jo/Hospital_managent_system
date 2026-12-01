import React, { useRef } from 'react';
import { Keyboard, Platform, StatusBar, View } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { useKeyboardOverlap } from './useKeyboardOverlap';

/** What the hook gives back, read after each event. */
let latest: ReturnType<typeof useKeyboardOverlap>;
/** The measured view, as Android reports it: from under the status bar. */
const measured = { y: 0, height: 869.33 };
const listeners: Record<string, (event?: any) => void> = {};

const Probe = () => {
  const ref = useRef<View | null>({
    measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) =>
      callback(0, measured.y, 411, measured.height),
  } as unknown as View);
  latest = useKeyboardOverlap(ref);
  return null;
};

const mount = async () => {
  await act(async () => {
    TestRenderer.create(<Probe />);
  });
};

const keyboard = async (event: string, screenY?: number) => {
  await act(async () => {
    listeners[event]?.(screenY === undefined ? undefined : { endCoordinates: { screenY } });
  });
};

beforeEach(() => {
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, callback: (event?: any) => void) => {
    listeners[event] = callback;
    return { remove: jest.fn() };
  }) as any);
});
afterEach(() => jest.restoreAllMocks());

describe('useKeyboardOverlap', () => {
  it('on Android, measures on the whole screen: the status bar the window measure leaves out is added back', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.defineProperty(StatusBar, 'currentHeight', { value: 44.95, configurable: true });
    await mount();
    await keyboard('keyboardDidShow', 577.9);
    // 0 + 44.95 + 869.33 - 577.9: the bar ends at the keyboard's top, not 45 dp under it.
    expect(latest.overlap).toBe(336);
    expect(latest.isKeyboardOpen).toBe(true);

    await keyboard('keyboardDidHide');
    expect(latest.overlap).toBe(0);
    expect(latest.isKeyboardOpen).toBe(false);
  });

  it('on an Android that resizes the window for the keyboard, nothing is covered', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    Object.defineProperty(StatusBar, 'currentHeight', { value: 44.95, configurable: true });
    measured.height = 577.9 - 44.95;
    await mount();
    await keyboard('keyboardDidShow', 577.9);
    expect(latest.overlap).toBe(0);
    measured.height = 869.33;
  });

  it('on iOS, the window is the screen: no offset', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    measured.y = 47;
    measured.height = 797;
    await mount();
    await keyboard('keyboardWillShow', 508);
    expect(latest.overlap).toBe(47 + 797 - 508);
    measured.y = 0;
    measured.height = 869.33;
  });
});
