import { commentTextImageUrls, isImageLink } from '../../libs/comment-image-links';

describe('comment image links', () => {
  it('spots picture links by their file type', () => {
    expect(isImageLink('https://x.supabase.co/storage/v1/object/public/a/b.JPG')).toBe(true);
    expect(isImageLink('https://example.com/pic.webp?w=200')).toBe(true);
    expect(isImageLink('https://example.com/page')).toBe(false);
    expect(isImageLink('not a url')).toBe(false);
  });

  it('keeps order, drops repeats and the attached image', () => {
    const text = 'look https://a.com/1.png and https://a.com/2.gif https://a.com/1.png https://a.com/page';
    expect(commentTextImageUrls(text)).toEqual(['https://a.com/1.png', 'https://a.com/2.gif']);
    expect(commentTextImageUrls(text, 'https://a.com/1.png')).toEqual(['https://a.com/2.gif']);
    expect(commentTextImageUrls('')).toEqual([]);
  });
});
