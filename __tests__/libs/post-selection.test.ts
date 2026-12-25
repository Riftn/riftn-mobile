import { runOnPosts, selectRange, togglePost, visibilityChange } from '../../libs/post-selection';

describe('post selection', () => {
  it('ticks and unticks one post', () => {
    expect([...togglePost(new Set([1]), 2)]).toEqual([1, 2]);
    expect([...togglePost(new Set([1, 2]), 2)]).toEqual([1]);
  });

  it('ticks a range either way and keeps what was ticked', () => {
    const order = [9, 7, 5, 3, 1];
    expect([...selectRange(order, new Set([1]), 7, 3)].sort()).toEqual([1, 3, 5, 7]);
    expect([...selectRange(order, new Set(), 3, 7)].sort()).toEqual([3, 5, 7]);
  });

  it('ticks just the one when there is nothing to start from', () => {
    expect([...selectRange([1, 2, 3], new Set(), null, 2)]).toEqual([2]);
    expect([...selectRange([1, 2, 3], new Set(), 8, 2)]).toEqual([2]);
  });

  it('keeps going past a post it cannot delete', async () => {
    const remove = jest.fn(async (id: number) => {
      if (id === 2) throw { code: 'FRACTION_HOLDERS' };
      if (id === 3) throw new Error('offline');
    });
    const progress = jest.fn();
    const result = await runOnPosts([1, 2, 3, 4, 5], remove, (e) => (e as { code?: string }).code === 'FRACTION_HOLDERS', progress);
    expect(result.done.sort()).toEqual([1, 4, 5]);
    expect(result.held).toEqual([2]);
    expect(result.failed).toEqual([3]);
    expect(progress).toHaveBeenLastCalledWith(5);
    expect(remove).toHaveBeenCalledTimes(5);
  });

  it('hides what still shows, and shows again only when all of it is hidden', () => {
    const rows = [{ tokenId: 1 }, { tokenId: 2, hidden: true }, { tokenId: 3, hidden: true }];
    expect(visibilityChange(rows, new Set())).toEqual({ hide: true, ids: [] });
    expect(visibilityChange(rows, new Set([1, 2]))).toEqual({ hide: true, ids: [1] });
    expect(visibilityChange(rows, new Set([2, 3]))).toEqual({ hide: false, ids: [2, 3] });
  });
});
