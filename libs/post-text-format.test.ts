import { postTextRuns, stripPostTextStyles, togglePostTextStyle } from './post-text-format';

describe('post text formatting', () => {
  it('keeps nested styles, line breaks and literal HTML', () => {
    expect(postTextRuns('[b]hello [i]there[/i][/b]\n[u]<img>[/u]')).toEqual([
      { text: 'hello ', styles: ['b'] },
      { text: 'there', styles: ['b', 'i'] },
      { text: '\n', styles: [] },
      { text: '<img>', styles: ['u'] },
    ]);
  });

  it('round-trips the same selection and respects the API length limit', () => {
    const selection = { start: 2, end: 5 };
    expect(togglePostTextStyle('abc def', selection, 'i', 13)).toBeNull();
    const result = togglePostTextStyle('abc def', selection, 'i', 14)!;
    expect(result.text).toBe('ab[i]c d[/i]ef');
    expect(togglePostTextStyle(result.text, result.selection, 'i', 14)).toEqual({ text: 'abc def', selection });
  });

  it('keeps unmatched markers and unsupported styles literal', () => {
    const text = '[i]unclosed [style]red[/style]';
    expect(stripPostTextStyles(text)).toBe(text);
  });
});

describe('linked words', () => {
  it('only accepts web addresses', () => {
    const { safePostLinkUrl } = require('./post-text-format');
    expect(safePostLinkUrl('riftn.com/app')).toBe('https://riftn.com/app');
    expect(safePostLinkUrl('javascript:alert(1)')).toBeNull();
    expect(safePostLinkUrl('not a link')).toBeNull();
  });

  it('wraps the selected words', () => {
    const { applyPostLink, stripPostTextStyles } = require('./post-text-format');
    expect(applyPostLink('read my post ', { start: 5, end: 13 }, 'riftn.com', 500)?.text).toBe('read [my post](https://riftn.com/) ');
    expect(stripPostTextStyles('[b][hi](https://a.com/)[/b] there')).toBe('hi there');
  });
});

describe('own acronyms', () => {
  it('wraps, strips and edits a meaning', () => {
    const { applyPostAcronym, stripPostTextStyles, replaceAcronymMeaning } = require('./post-text-format');
    const out = applyPostAcronym('gm all ', { start: 0, end: 2 }, 'good {morning}', 500);
    expect(out?.text).toBe('[gm]{good morning} all ');
    expect(stripPostTextStyles(out.text)).toBe('gm all ');
    expect(replaceAcronymMeaning(out.text, 'gm', 'good morning', 'Good morning!')).toBe('[gm]{Good morning!} all ');
  });
});
