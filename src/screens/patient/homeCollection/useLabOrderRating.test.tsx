// Stable across renders, as the real stores are.
const mockStores = { toastStore: { show: jest.fn() } };
const mockT = (key: string) => key;
const mockRate = jest.fn();

jest.mock('@app/core', () => ({
  LabOrderRepository: { rate: (...args: any[]) => mockRate(...args) },
  serverMessageOf: () => '',
  useStores: () => mockStores,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT }) }));

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { LabOrder } from '@app/core';
import { RATING_COMMENT_MAX, useLabOrderRating } from './useLabOrderRating';

let viewModel: ReturnType<typeof useLabOrderRating>;
const onSaved = jest.fn();

const order = (over: Partial<LabOrder> = {}): LabOrder =>
  ({ orderId: 3, status: 'collected', rating: 0, ratingComment: '', ...over }) as LabOrder;

const Probe = ({ value }: { value: LabOrder }) => {
  viewModel = useLabOrderRating(value, onSaved);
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

describe('useLabOrderRating', () => {
  beforeEach(() => {
    mockRate.mockReset();
    mockStores.toastStore.show.mockReset();
    onSaved.mockReset();
  });

  it('needs a star before it can send', async () => {
    await mount(order());
    expect(viewModel.canSave).toBe(false);
    expect(viewModel.hasRating).toBe(false);

    await settle(() => viewModel.setRating(4));
    expect(viewModel.canSave).toBe(true);
  });

  it('sends the stars and the trimmed comment, then thanks the patient', async () => {
    mockRate.mockResolvedValue({ orderId: 3, rating: 4 });
    await mount(order());
    await settle(() => viewModel.setRating(4));
    await settle(() => viewModel.setComment('  On time  '));
    await settle(() => viewModel.save());

    expect(mockRate).toHaveBeenCalledWith(3, 4, 'On time');
    expect(mockStores.toastStore.show).toHaveBeenCalledWith('homeCollection.rateThanks', 'success');
    expect(onSaved).toHaveBeenCalledWith({ orderId: 3, rating: 4 });
  });

  it('reads as sent until something changes; a trailing space is no change', async () => {
    await mount(order({ rating: 5, ratingComment: 'Polite' }));
    expect(viewModel.isSent).toBe(true);
    expect(viewModel.canSave).toBe(false);

    await settle(() => viewModel.setComment('Polite '));
    expect(viewModel.isSent).toBe(true);

    await settle(() => viewModel.setRating(3));
    expect(viewModel.isSent).toBe(false);
    expect(viewModel.hasRating).toBe(true);
    expect(viewModel.canSave).toBe(true);
  });

  it('keeps the comment within the backend limit', async () => {
    await mount(order());
    await settle(() => viewModel.setComment('x'.repeat(RATING_COMMENT_MAX + 50)));
    expect(viewModel.comment).toHaveLength(RATING_COMMENT_MAX);
  });
});
