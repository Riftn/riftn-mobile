import {
  DEFAULT_BADGE_LAYOUT,
  layoutForCategoryWord,
  readCategoryAsWord,
  UNDER_NAME_MARK,
  customsWithBadgeLayout,
  layoutToList,
  listToLayout,
  readBadgeLayout,
  writeBadgeLayout,
} from '../badgeOrder';

describe('badge order', () => {
  it('falls back to the default layout', () => {
    expect(readBadgeLayout(undefined)).toEqual(DEFAULT_BADGE_LAYOUT);
    expect(readBadgeLayout({ badgeOrder: 42 })).toEqual(DEFAULT_BADGE_LAYOUT);
  });

  it('reads a saved order and fills in badges it does not name', () => {
    expect(readBadgeLayout({ badgeOrder: 'category,nft|streamer' })).toEqual({
      beside: ['category', 'nft', 'early'],
      under: ['streamer'],
    });
  });

  it('drops unknown and repeated ids', () => {
    expect(readBadgeLayout({ badgeOrder: 'nft,nope,nft|nft,early' })).toEqual({
      beside: ['nft', 'streamer'],
      under: ['early', 'category'],
    });
  });

  it('round-trips through the editor list, keeping hidden badges in their lane', () => {
    const layout = readBadgeLayout({ badgeOrder: 'streamer,nft,early|category' });
    const shown = (id: string) => id !== 'early';
    const list = layoutToList(layout, shown);
    expect(list).toEqual(['streamer', 'nft', UNDER_NAME_MARK, 'category']);
    const moved = ['category', 'streamer', UNDER_NAME_MARK, 'nft'];
    const next = listToLayout(moved, layout);
    expect(next).toEqual({ beside: ['category', 'streamer', 'early'], under: ['nft'] });
    expect(writeBadgeLayout(next)).toBe('category,streamer,early|nft');
  });

  it('removes the key when the order is back to the default', () => {
    expect(customsWithBadgeLayout({ badgeOrder: 'nft|', bio: 'x' }, DEFAULT_BADGE_LAYOUT)).toEqual({ bio: 'x' });
    expect(customsWithBadgeLayout({}, { beside: ['category'], under: ['nft', 'streamer', 'early'] })).toEqual({ badgeOrder: 'category|nft,streamer,early' });
  });

  it('keeps the Creator word switch off unless the owner turned it on', () => {
    expect(readCategoryAsWord({})).toBe(false);
    expect(readCategoryAsWord({ categoryStyle: 'word' })).toBe(true);
    expect(customsWithBadgeLayout({ categoryStyle: 'word' }, DEFAULT_BADGE_LAYOUT)).toEqual({ categoryStyle: 'word' });
    expect(customsWithBadgeLayout({ categoryStyle: 'word' }, DEFAULT_BADGE_LAYOUT, false)).toEqual({});
    expect(customsWithBadgeLayout({}, DEFAULT_BADGE_LAYOUT, true)).toEqual({ categoryStyle: 'word' });
  });

  it('moves the word after the name when it was under it', () => {
    expect(layoutForCategoryWord(DEFAULT_BADGE_LAYOUT)).toEqual({ beside: ['nft', 'streamer', 'early', 'category'], under: [] });
  });
});
