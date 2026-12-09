import { readCommentSort, saveCommentSort } from '../../libs/comment-sort-pref';
import { storage } from '../../libs/storage';

describe('libs/comment-sort-pref', () => {
  beforeEach(() => storage.clearAll());

  it('opens on Recent until the reader picks another order', () => {
    expect(readCommentSort()).toBe('recent');
  });

  it('keeps the last pick for the next post', () => {
    saveCommentSort('oldest');
    expect(readCommentSort()).toBe('oldest');
    saveCommentSort('liked');
    expect(readCommentSort()).toBe('liked');
  });

  it('ignores a junk value', () => {
    storage.set('riftn.commentSort.v1', 'random');
    expect(readCommentSort()).toBe('recent');
  });
});
