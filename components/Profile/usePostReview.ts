import { useEffect, useMemo, useState } from 'react';
import {
  profileReviewRows, startPostSelection, toggleReviewPost, reviewSelectedPosts,
  type PostSelection, type ReviewContext,
} from '../../libs/profilePostReview';

// Mount under a viewer/profile key so a change of account discards the session.
export function usePostReview(context: ReviewContext) {
  const [selection, setSelection] = useState<PostSelection | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const rows = useMemo(() => profileReviewRows(context), [context]);
  const review = useMemo(() => selection && reviewSelectedPosts(selection, context), [selection, context]);
  const selected = review?.items.filter(item => item.available) ?? [];
  const ids = new Set(selected.map(item => item.id));

  useEffect(() => {
    if (!review || review.complete || !review.count) return;
    const remaining = review.items.filter(item => item.available).map(item => item.id);
    setSelection(previous => previous === selection && previous ? { ...previous, ids: remaining } : previous);
    if (!remaining.length) setReviewing(false);
  }, [review, selection]);

  function toggle(id: string) {
    setSelection(previous => previous && toggleReviewPost(previous, context, id));
    if (ids.size === 1 && ids.has(id)) setReviewing(false);
  }

  return {
    active: !!selection, reviewing, ids, rows: reviewing ? selected : rows, toggle,
    start: () => setSelection(startPostSelection(context)),
    cancel: () => { setSelection(null); setReviewing(false); },
    back: () => setReviewing(false),
    review: () => { if (ids.size) setReviewing(true); },
  };
}
