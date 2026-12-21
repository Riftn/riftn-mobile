import { reviewSelectedPosts, startPostSelection, toggleReviewPost, type ReviewPost } from '../../libs/profilePostReview';

const first: ReviewPost = { tokenId: 7, title: 'First', kind: 'post', authorAddress: 'ALICE' };
const second: ReviewPost = { tokenId: '8', title: 'Second', kind: 'image', isOwner: true };
const context = { viewer: 'Alice', profile: 'alice', posts: [first, second] };
const empty = startPostSelection(context)!;
const one = toggleReviewPost(empty, context, '7');

describe('own profile post review', () => {
  it('requires an active viewer on their own profile', () => {
    expect(startPostSelection({ ...context, viewer: '', profile: '' })).toBeNull();
    expect(startPostSelection({ ...context, profile: 'bob' })).toBeNull();
    expect(reviewSelectedPosts(empty, context).complete).toBe(false);
  });

  it('reviews in selection order and only changes selection on an explicit toggle', () => {
    const both = toggleReviewPost(one, context, 8);
    const fresh = { ...context, posts: [second, { ...first, title: 'Updated' }] };
    expect(reviewSelectedPosts(both, fresh)).toEqual({
      count: 2, complete: true, items: [
        { id: '7', title: 'Updated', kind: 'post', available: true },
        { id: '8', title: 'Second', kind: 'image', available: true },
      ],
    });
    expect(toggleReviewPost(both, context, 7).ids).toEqual(['8']);
    expect(both.ids).toEqual(['7', '8']);
    expect(empty.ids).toEqual([]);
  });

  it('rejects foreign, ambiguous, missing and transient ownership', () => {
    for (const override of [
      { authorAddress: 'Bob', isOwner: true }, { authorAddress: undefined },
      { isRepost: true }, { isOptimistic: true }, { isLivePost: true },
    ]) {
      const changed = { ...context, posts: [{ ...first, ...override }] };
      expect(toggleReviewPost(empty, changed, 7)).toBe(empty);
      expect(reviewSelectedPosts(one, changed).complete).toBe(false);
    }
    const duplicate = { ...context, posts: [first, { ...first, tokenId: '7' }] };
    expect(toggleReviewPost(empty, duplicate, 7)).toBe(empty);
    expect(toggleReviewPost(empty, context, 9)).toBe(empty);
  });

  it('keeps unavailable rows in review without exposing stale titles', () => {
    for (const change of [{ posts: [] }, { profile: 'Bob' }, { viewer: 'Bob', profile: 'Bob' }]) {
      expect(reviewSelectedPosts(one, { ...context, ...change })).toEqual({
        count: 1, complete: false, items: [{ id: '7', available: false }],
      });
    }
    expect(one.ids).toEqual(['7']);
  });

  it('keeps a partial review incomplete until the viewer deselects the missing row', () => {
    const both = toggleReviewPost(one, context, 8);
    const partial = { ...context, posts: [first] };
    expect(reviewSelectedPosts(both, partial)).toMatchObject({ count: 2, complete: false });
    expect(toggleReviewPost(both, { ...context, viewer: 'Bob' }, 8)).toBe(both);
    const revised = toggleReviewPost(both, partial, 8);
    expect(reviewSelectedPosts(revised, partial)).toMatchObject({ count: 1, complete: true });
    expect(both.ids).toEqual(['7', '8']);
  });

  it('rejects malformed or unsafe identifiers even on owned posts', () => {
    for (const tokenId of [0, -1, 1.5, '07', 'draft-1', '', Number.MAX_SAFE_INTEGER + 1]) {
      expect(toggleReviewPost(empty, { ...context, posts: [{ ...first, tokenId }] }, tokenId)).toBe(empty);
    }
  });
});
