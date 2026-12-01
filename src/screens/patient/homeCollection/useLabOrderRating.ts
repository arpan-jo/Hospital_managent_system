import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LabOrder, LabOrderRepository, serverMessageOf, useStores } from '@app/core';

/** The backend's limit on the comment. */
export const RATING_COMMENT_MAX = 1000;

/**
 * "How was your home collection?" — 1 to 5 stars and a comment, as the
 * portal's panel takes them; sent again to change them. The comment is
 * trimmed before it is compared and sent, as the server stores it, so a
 * trailing space never reads as a change.
 */
export const useLabOrderRating = (order: LabOrder | null, onSaved: (updated: LabOrder | null) => void) => {
  const { t } = useTranslation();
  const { toastStore } = useStores();
  const savedRating = order?.rating ?? 0;
  const savedComment = order?.ratingComment ?? '';
  const [rating, setRating] = useState(savedRating);
  const [comment, setCommentText] = useState(savedComment);
  const [isSaving, setIsSaving] = useState(false);
  const isMountedRef = useRef(true);

  // Set again on every mount: Fast Refresh and Strict Mode run the cleanup, then the effect again.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Another order, or the server's answer: start from what is stored.
  useEffect(() => {
    setRating(savedRating);
    setCommentText(savedComment);
  }, [order?.orderId, savedRating, savedComment]);

  const setComment = useCallback((text: string) => setCommentText(String(text ?? '').slice(0, RATING_COMMENT_MAX)), []);

  const changed = rating !== savedRating || comment.trim() !== savedComment.trim();
  const canSave = rating >= 1 && rating <= 5 && changed && !isSaving && !!order?.orderId;

  const save = useCallback(async () => {
    if (!canSave || !order?.orderId) return;
    setIsSaving(true);
    try {
      const updated = await LabOrderRepository.rate(order?.orderId, rating, comment.trim());
      toastStore.show(t('homeCollection.rateThanks'), 'success');
      onSaved?.(updated);
    } catch (e: any) {
      console.log('rateLabOrder error ==>', e?.message);
      toastStore.show(serverMessageOf(e) || t('common.somethingWentWrong'), 'error');
    } finally {
      if (isMountedRef.current) setIsSaving(false);
    }
  }, [canSave, order?.orderId, rating, comment, toastStore, t, onSaved]);

  return {
    rating,
    setRating,
    comment,
    setComment,
    isSaving,
    canSave,
    /** Sent before and not changed since. */
    isSent: savedRating > 0 && !changed,
    /** Sent before: the button updates it. */
    hasRating: savedRating > 0,
    save,
  };
};

export type LabOrderRatingViewModel = ReturnType<typeof useLabOrderRating>;
