const mockGetVisit = jest.fn();
jest.mock('@app/core', () => ({
  ...jest.requireActual('../../../../packages/core/src/utils/format'),
  PatientTrackerRepository: { getVisit: (...args: any[]) => mockGetVisit(...args) },
  serverMessageOf: (e: any) => e?.message ?? '',
}));
jest.mock('../../../hooks/useReloadOnRefocus', () => ({ useReloadOnRefocus: () => undefined }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { toISODate } from '../../../../packages/core/src/utils/format';
import { useTrackerVisit } from './useTrackerVisit';

let latest: ReturnType<typeof useTrackerVisit>;
const Probe = () => {
  latest = useTrackerVisit(7);
  return null;
};

const mount = async () => {
  await act(async () => {
    TestRenderer.create(<Probe />);
  });
};

const today = toISODate(new Date());
const DATES = ['2999-01-01', '2026-11-26', '2026-11-25'];
const ALL = {
  date: '',
  visitDates: DATES,
  visits: [{ date: '2026-11-26', doctors: ['Dr. Aysha Akther'], tests: 0, delivered: 0 }],
};
/** The backend's reply for one day. */
const dayReply = (date: string) => ({ date, visitDates: DATES, visits: [] });

describe('useTrackerVisit', () => {
  beforeEach(() => {
    mockGetVisit.mockReset();
    mockGetVisit.mockImplementation((_id: number, date: string) => Promise.resolve(date ? dayReply(date) : ALL));
  });

  it('reads every day first, then opens the most recent one that is not still to come', async () => {
    await mount();
    expect(mockGetVisit.mock.calls).toEqual([
      [7, ''],
      [7, '2026-11-26'],
    ]);
    expect(latest.day).toBe('2026-11-26');
    expect(latest.visit?.date).toBe('2026-11-26');
    expect(latest.days.map(day => day.date)).toEqual(DATES);
    expect(latest.days[1]?.doctors).toEqual(['Dr. Aysha Akther']);
    expect(latest.error).toBeNull();
  });

  it('opens today when the patient came today', async () => {
    mockGetVisit.mockImplementation((_id: number, date: string) =>
      Promise.resolve(date ? dayReply(date) : { ...ALL, visitDates: [today, '2026-11-25'] }),
    );
    await mount();
    expect(mockGetVisit).toHaveBeenLastCalledWith(7, today);
  });

  it('switches the day in place, reading only that day', async () => {
    await mount();
    mockGetVisit.mockClear();
    await act(async () => {
      latest.selectDay('2026-11-25');
    });
    expect(mockGetVisit.mock.calls).toEqual([[7, '2026-11-25']]);
    expect(latest.day).toBe('2026-11-25');
    expect(latest.visit?.date).toBe('2026-11-25');
    expect(latest.isDayLoading).toBe(false);

    // The day already shown is not read again.
    mockGetVisit.mockClear();
    await act(async () => {
      latest.selectDay('2026-11-25');
    });
    expect(mockGetVisit).not.toHaveBeenCalled();
  });

  it('keeps the day the patient picked when it reads again', async () => {
    await mount();
    await act(async () => {
      latest.selectDay('2026-11-25');
    });
    mockGetVisit.mockClear();
    await act(async () => {
      latest.refresh();
    });
    expect(mockGetVisit.mock.calls).toEqual([
      [7, ''],
      [7, '2026-11-25'],
    ]);
    expect(latest.day).toBe('2026-11-25');
  });

  it('a slow first tap never overwrites a quicker second one', async () => {
    await mount();
    let finishSlow: (value: unknown) => void = () => undefined;
    mockGetVisit.mockImplementationOnce(() => new Promise(resolve => (finishSlow = resolve)));
    await act(async () => {
      latest.selectDay('2026-11-25');
    });
    await act(async () => {
      latest.selectDay('2999-01-01');
    });
    await act(async () => {
      finishSlow(dayReply('2026-11-25'));
    });
    expect(latest.day).toBe('2999-01-01');
    expect(latest.visit?.date).toBe('2999-01-01');
    expect(latest.isDayLoading).toBe(false);
  });

  it('a failed day keeps the strip and shows the server words', async () => {
    await mount();
    mockGetVisit.mockRejectedValueOnce(new Error('Day not found'));
    await act(async () => {
      latest.selectDay('2026-11-25');
    });
    expect(latest.days).toHaveLength(3);
    expect(latest.error).toBeNull();
    expect(latest.dayError).toBe('Day not found');
  });

  it('a failed first read shows the server words', async () => {
    mockGetVisit.mockRejectedValue(new Error('Not yours'));
    await mount();
    expect(latest.visit).toBeNull();
    expect(latest.days).toEqual([]);
    expect(latest.error).toBe('Not yours');
  });
});
