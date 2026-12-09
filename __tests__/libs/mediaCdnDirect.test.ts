import {
  cdnImage,
  cdnMediaUrl,
  directMediaUrl,
  isMediaCdnReachable,
  isMediaCdnUrl,
  markMediaCdnReachable,
  probeMediaCdn,
} from '../../libs/cdnImage';

jest.mock('../../config/env', () => ({
  __esModule: true,
  default: { CDN_BASE_URL: 'https://dehubcdn.ams3.cdn.digitaloceanspaces.com', API_URL: 'https://api.test.dehub.io/api' },
}));

const CDN = 'https://dehubcdn.ams3.cdn.digitaloceanspaces.com/';
const DIRECT = 'https://dehubcdn.ams3.digitaloceanspaces.com/';

describe('direct Spaces address when the CDN host is out of reach', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
    markMediaCdnReachable();
  });

  it('maps CDN files and transforms of them, and nothing else', () => {
    expect(directMediaUrl(`${CDN}videos/1.mp4`)).toBe(`${DIRECT}videos/1.mp4`);
    expect(directMediaUrl(`https://origin.dehub.io/cdn-cgi/image/format=webp,width=64/${CDN}avatars/0xa.jpg`)).toBe(`${DIRECT}avatars/0xa.jpg`);
    expect(directMediaUrl('https://example.com/a.jpg')).toBe('https://example.com/a.jpg');
    expect(isMediaCdnUrl(`${CDN}images/1.jpg`)).toBe(true);
    expect(isMediaCdnUrl('file:///tmp/x.jpg')).toBe(false);
  });

  it('keeps the CDN while it answers, even with an error status', async () => {
    global.fetch = jest.fn(() => Promise.resolve({ ok: false, status: 403 } as Response));
    await probeMediaCdn();
    expect(isMediaCdnReachable()).toBe(true);
    expect(cdnMediaUrl(`${CDN}videos/1.mp4`)).toBe(`${CDN}videos/1.mp4`);
    expect(cdnImage(`${CDN}images/1.jpg`, { width: 100 })).toBe(`${CDN}images/1.jpg.w400.webp`);
  });

  it('serves direct originals once the CDN host does not answer', async () => {
    global.fetch = jest.fn(() => Promise.reject(new TypeError('Network request failed')));
    await probeMediaCdn();
    expect(isMediaCdnReachable()).toBe(false);
    expect(cdnMediaUrl(`${CDN}videos/1.mp4`)).toBe(`${DIRECT}videos/1.mp4`);
    expect(cdnImage(`${CDN}images/1.jpg`, { width: 100 })).toBe(`${DIRECT}images/1.jpg`);
  });
});
