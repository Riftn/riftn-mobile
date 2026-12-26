jest.mock('../../services/supabase', () => ({ supabase: { functions: { invoke: jest.fn() } } }));
import { decodeHtmlEntities } from '../../libs/link-preview';
import { fetchXPreview, isBareXPreview, parseXPostId, xPostParts } from '../../libs/x-preview';
const OEMBED = {
  author_name: 'mal',
  author_url: 'https://x.com/maldoteth',
  html: '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">Grateful &amp; still here<br><br>It&#39;s a <a href="https://x.com/riftn_com">@riftn_com</a> mission <a href="https://t.co/0GEiAOs1Ms">https://t.co/0GEiAOs1Ms</a> <a href="https://t.co/a">pic.twitter.com/1eKkbmXbvf</a></p>&mdash; mal (@maldoteth)</blockquote>',
};
const realFetch = global.fetch;
afterEach(() => { global.fetch = realFetch; });
const answer = (ok: boolean, body: unknown) => {
  global.fetch = (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;
};

describe('X post previews', () => {
  it('reads the post id from X and Twitter status links only', () => {
    expect(parseXPostId('https://twitter.com/maldoteth/status/2133670029841338785')).toBe('2133670029841338785');
    expect(parseXPostId('https://x.com/i/web/status/21336?s=20')).toBe('21336');
    expect(parseXPostId('https://mobile.twitter.com/a/status/21/photo/1')).toBe('21');
    expect(parseXPostId('https://x.com/maldoteth')).toBeNull();
    expect(parseXPostId('https://notx.com/a/status/21')).toBeNull();
    expect(parseXPostId('https://x.com.evil.io/a/status/21')).toBeNull();
  });

  it('shows the post words and author instead of the shell page', async () => {
    answer(true, OEMBED);
    const url = 'https://twitter.com/maldoteth/status/21';
    expect(await fetchXPreview(url, '21', decodeHtmlEntities)).toEqual({
      url,
      title: "Grateful & still here It's a @riftn_com mission",
      description: 'mal (@maldoteth)',
      image: null,
      siteName: '@maldoteth · X',
    });
  });

  it('gives nothing for a removed post, so the plain card stays', async () => {
    answer(false, {});
    expect(await fetchXPreview('https://x.com/a/status/21', '21', decodeHtmlEntities)).toBeNull();
  });

  it('knows a shell crawl from a real one', () => {
    const base = { url: 'u', description: '', image: null, siteName: 'x.com' };
    expect(isBareXPreview({ ...base, title: 'X' })).toBe(true);
    expect(isBareXPreview({ ...base, title: 'twitter.com' })).toBe(true);
    expect(isBareXPreview({ ...base, title: 'Grateful' })).toBe(false);
  });

  it('splits a preview into name, handle and words for the grid tile', () => {
    const base = { url: 'https://x.com/maldoteth/status/21', image: null };
    expect(xPostParts({ ...base, title: 'Still here', description: 'mal (@maldoteth)', siteName: '@maldoteth · X' }))
      .toEqual({ name: 'mal', handle: '@maldoteth', text: 'Still here' });
    expect(xPostParts({ ...base, title: 'mal (@maldoteth)', description: '', siteName: '@maldoteth · X' }))
      .toEqual({ name: 'mal', handle: '@maldoteth', text: '' });
    expect(xPostParts({ ...base, title: 'A page', description: '', siteName: 'x.com' })).toBeNull();
  });
});
