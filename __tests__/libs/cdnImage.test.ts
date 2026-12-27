import {
  cdnImage,
  cdnImageSource,
  toDevicePx,
  isHighQualityImages,
  setHighQualityImages,
  onHighQualityImagesChange,
} from '../../libs/cdnImage';

jest.mock('../../config/env', () => ({
  __esModule: true,
  default: {
    CDN_BASE_URL: 'https://cdn.test.dehub.io',
    API_URL: 'https://api.test.dehub.io/api',
  },
}));

const CDN = 'https://cdn.test.dehub.io/images/1.jpg';
const copy = (width: number, url = CDN) => `${url}.w${width}.webp`;

describe('libs/cdnImage', () => {
  // The module caches the preference on first read, and these tests flip it.
  afterEach(() => setHighQualityImages(false));

  describe('the no-width rule', () => {
    // This is the property the whole rollout rests on: ~100 call sites were
    // converted at once, and any of them that does not state a size must come
    // out of this function completely unchanged.
    it('returns the original when no width is given', () => {
      expect(cdnImage(CDN)).toBe(CDN);
      expect(cdnImage(CDN, {})).toBe(CDN);
      expect(cdnImage(CDN, { quality: 50 })).toBe(CDN);
    });

    it('treats width 0 as "give me the original"', () => {
      expect(cdnImage(CDN, { width: 0 })).toBe(CDN);
    });

    it('passes falsy input straight through', () => {
      expect(cdnImage(undefined)).toBeUndefined();
      expect(cdnImage('')).toBe('');
    });
  });

  describe('the own-CDN-only rule', () => {
    // The zone allows the Spaces host as a remote source and nothing else, so
    // rewriting any other host would produce a URL that 404s.
    it('leaves the API host alone', () => {
      const api = 'https://api.test.dehub.io/api/nfts/images/1';
      expect(cdnImage(api, { width: 180 })).toBe(api);
    });

    it('leaves third-party and local sources alone', () => {
      const cases = [
        'https://example.com/a.jpg',
        'file:///var/tmp/photo.jpg',
        'data:image/png;base64,AAAA',
        'content://media/external/images/1',
      ];
      for (const url of cases) expect(cdnImage(url, { width: 180 })).toBe(url);
    });

    it('also accepts the known production CDN host', () => {
      // CDN_BASE_URL comes from .env; an unset value must not silently disable
      // transforms for every build that forgot it.
      const prod = 'https://dehubcdn.ams3.cdn.digitaloceanspaces.com/avatars/a.png';
      expect(cdnImage(prod, { width: 32 })).toBe(copy(160, prod));
    });
  });

  describe('formats that must not be resized', () => {
    it('passes SVG and GIF through', () => {
      const svg = 'https://cdn.test.dehub.io/icons/a.svg';
      const gif = 'https://cdn.test.dehub.io/images/a.gif';
      expect(cdnImage(svg, { width: 64 })).toBe(svg);
      expect(cdnImage(gif, { width: 64 })).toBe(gif);
      // ...including with a query string after the extension.
      expect(cdnImage(`${gif}?v=2`, { width: 64 })).toBe(`${gif}?v=2`);
    });
  });

  describe('sizing', () => {
    // The react-native mock pins PixelRatio.get() to 2.
    it('converts CSS points to device pixels', () => {
      expect(toDevicePx(48)).toBe(96);
    });

    it('picks the smallest ready-made copy that covers the slot', () => {
      // 32pt -> 64px -> 160 copy; 100pt -> 200px -> 256 rung -> 400 copy; 300pt -> 600px -> 640 rung -> 800 copy.
      expect(cdnImage(CDN, { width: 32 })).toBe(copy(160));
      // 75pt -> 150px: the copy of 160 is enough.
      expect(cdnImage(CDN, { width: 75 })).toBe(copy(160));
      expect(cdnImage(CDN, { width: 100 })).toBe(copy(400));
      expect(cdnImage(CDN, { width: 300 })).toBe(copy(800));
    });

    it('serves the original past the largest copy', () => {
      expect(cdnImage(CDN, { width: 4000 })).toBe(CDN);
      expect(cdnImage(CDN, { width: 500 })).toBe(CDN);
    });

    it('never loads the original into a slot as wide as a phone', () => {
      for (const width of [360, 393, 440, 480]) expect(cdnImage(CDN, { width })).toBe(copy(800));
    });

    it('has a copy of older profile pictures that kept no picture ending', () => {
      const face = 'https://dehubcdn.ams3.cdn.digitaloceanspaces.com/avatars/0xa.octet-stream';
      expect(cdnImage(`${face}?v=2`, { width: 32 })).toBe(`${face}.w160.webp?v=2`);
      expect(cdnImage(face.replace('avatars', 'images'), { width: 32 })).not.toContain('.webp');
    });

    it('keeps a query string after the copy name and never builds a paid resize', () => {
      expect(cdnImage(`${CDN}?v=2`, { width: 32 })).toBe(`${CDN}.w160.webp?v=2`);
      for (const width of [16, 48, 100, 200, 400, 1000]) expect(cdnImage(CDN, { width })).not.toContain('/cdn-cgi/');
    });

    it('starts again from the original when handed a copy or a saved transform', () => {
      expect(cdnImage(copy(800), { width: 32 })).toBe(copy(160));
      expect(cdnImage(`https://origin.dehub.io/cdn-cgi/image/format=webp,quality=80,width=1080/${CDN}`, { width: 32 })).toBe(copy(160));
    });
  });

  describe('the high-quality escape hatch', () => {
    it('defaults to off', () => {
      expect(isHighQualityImages()).toBe(false);
    });

    it('returns originals for every sized call once on', () => {
      setHighQualityImages(true);
      expect(isHighQualityImages()).toBe(true);
      expect(cdnImage(CDN, { width: 32 })).toBe(CDN);
    });

    it('notifies subscribers so mounted screens can re-render', () => {
      const listener = jest.fn();
      const unsubscribe = onHighQualityImagesChange(listener);

      setHighQualityImages(true);
      expect(listener).toHaveBeenCalledTimes(1);

      unsubscribe();
      setHighQualityImages(false);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('survives a listener that throws', () => {
      const good = jest.fn();
      const unsubBad = onHighQualityImagesChange(() => {
        throw new Error('boom');
      });
      const unsubGood = onHighQualityImagesChange(good);

      expect(() => setHighQualityImages(true)).not.toThrow();
      expect(good).toHaveBeenCalled();

      unsubBad();
      unsubGood();
    });
  });

  // The fullscreen viewer's half of the deal: everything upstream hands it a
  // URL sized for a feed card, and it has to get back to the upload to zoom.
  describe('cdnImageSource', () => {
    it('steps back from a ready-made copy to the file that was uploaded', () => {
      expect(cdnImageSource(copy(400))).toBe(CDN);
      expect(cdnImageSource(`${CDN}.w160.webp?v=2`)).toBe(`${CDN}?v=2`);
    });

    it('unwraps a transform back to the file that was uploaded', () => {
      expect(cdnImageSource(cdnImage(CDN, { width: 180 }))).toBe(CDN);
      expect(cdnImageSource(cdnImage(CDN, { width: 360, quality: 70, fit: 'cover' }))).toBe(CDN);
    });

    it('still unwraps a URL an older build saved on the earlier address', () => {
      expect(cdnImageSource(`https://dehub.io/cdn-cgi/image/format=webp,quality=80,width=360/${CDN}`)).toBe(CDN);
    });

    it('leaves anything that is not one of our transforms alone', () => {
      expect(cdnImageSource(CDN)).toBe(CDN);
      expect(cdnImageSource('https://api.test.dehub.io/statics/1.jpg')).toBe(
        'https://api.test.dehub.io/statics/1.jpg',
      );
      expect(cdnImageSource('file:///data/user/0/preview.jpg')).toBe('file:///data/user/0/preview.jpg');
      expect(cdnImageSource(undefined)).toBeUndefined();
    });
  });
});

describe('libs/cdnImage transform reachability', () => {
  const { markTransformReachable, markTransformUnreachable, isTransformReachable, probeTransformOrigin } =
    require('../../libs/cdnImage');
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    markTransformReachable();
  });

  it('keeps serving copies while the old resizer is unreachable (copies never touch it)', () => {
    markTransformUnreachable();
    expect(isTransformReachable()).toBe(false);
    expect(cdnImage(CDN, { width: 100 })).toBe(`${CDN}.w400.webp`);
    markTransformReachable();
  });

  it('a failed probe marks transforms unreachable, any answer marks them reachable', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('timeout'))) as any;
    await probeTransformOrigin();
    expect(isTransformReachable()).toBe(false);
    global.fetch = jest.fn(() => Promise.resolve({ status: 404 })) as any;
    await probeTransformOrigin();
    expect(isTransformReachable()).toBe(true);
  });
});
