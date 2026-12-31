import { hintedImageRatio, noteImageSizes, settleNewPhotoShapes } from '../libs/image-size-hints';

describe('image size hints', () => {
  it('reads sizes from feed pages, single posts and quoted posts, by file name', () => {
    noteImageSizes({ result: [
      { tokenId: 1, imageSizes: [{ f: '1-1.jpg', w: 1200, h: 800 }] },
      { tokenId: 2, quotedPost: { imageSizes: [{ f: '9-1.webp', w: 500, h: 1000 }] } },
    ] });
    noteImageSizes({ result: { imageSizes: [{ f: '3-1.jpg', w: 100, h: 100 }, { f: 'bad.jpg', w: 0, h: 5 }] } });

    expect(hintedImageRatio('https://riftn.com/cdn-cgi/image/format=auto,width=1080/https://cdn.test/feed-images/1-1.jpg')).toBe(1.5);
    expect(hintedImageRatio('https://cdn.test/feed-images/9-1.webp?X-Amz-Signature=abc')).toBe(0.5);
    expect(hintedImageRatio('https://api.dehub.io/api/nfts/images/3-1.jpg')).toBe(1);
    // The smaller copies a card really loads: same picture, longer name.
    expect(hintedImageRatio('https://cdn.test/feed-images/1-1.jpg.w800.webp')).toBe(1.5);
    expect(hintedImageRatio('https://cdn.test/feed-images/9-1.webp.w400.webp?v=2')).toBe(0.5);
    expect(hintedImageRatio('https://cdn.test/feed-images/bad.jpg')).toBeUndefined();
    expect(hintedImageRatio('https://cdn.test/feed-images/other.jpg')).toBeUndefined();
  });

  it('measures brand new photos before a fresh feed is shown, and never waits long', async () => {
    const asked: string[] = [];
    const measure = async (url: string) => { asked.push(url); return 1.6; };
    await settleNewPhotoShapes([
      { postType: 'feed-images', imageUrls: ['feed-images/50-1.jpg'], imageSizes: [{ f: '50-1.jpg', w: 10, h: 10 }] },
      { postType: 'feed-images', imageUrls: ['feed-images/51-1.jpg'] },
      { postType: 'video', imageUrls: ['feed-images/52-1.jpg'] },
      { postType: 'feed-images', imageUrls: ['feed-images/53-1.jpg'] },
    ], measure);
    expect(asked).toEqual(['feed-images/51-1.jpg']);
    expect(hintedImageRatio('https://cdn.test/feed-images/51-1.jpg.w400.webp')).toBe(1.6);

    await settleNewPhotoShapes([{ postType: 'feed-images', imageUrls: ['feed-images/54-1.jpg'] }], () => new Promise(() => {}), 5);
    expect(hintedImageRatio('https://cdn.test/feed-images/54-1.jpg')).toBeUndefined();
  });
});
