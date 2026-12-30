import {
  getAvatarUrl, getCoverUrl, persistableAvatar, buildCdnPath, getVideoUrl,
  getShortsThumbnailUrl, getPreviewUrl, resolveThumbnail,
  getImageUrl, getExtension, buildImageUrl, getImageUrlApi,
  getImageUrlApiSimple, getAudioUrl, getBadgeName, getBadgeUrl,
  resolveBadgeBalance, getDefaultBanner, resolveBadgeUsername, getBadgeUrlFor,
  getProfileBadgeStyle, getBadgeOpticalStyle, badgeImageFor, getWalletAvatarUrl, storedAvatarSources,
  getPlaybackUrl,
} from '../../libs/misc';
import { BADGE_CAP_SCALE } from "../../libs/nameBadgeLayout";
import { markHlsFailed } from '../../libs/hls-fallback';
import { Image } from 'react-native';
import { ASSISTANT_ADDRESS } from '../../libs/assistant';
import { RIFTN_GOLD_BADGE } from '../../libs/riftnGoldBadge';

jest.mock('../../config/env', () => ({
  __esModule: true,
  default: {
    CDN_BASE_URL: 'https://cdn.test.dehub.io',
    API_URL: 'https://api.test.dehub.io/api',
  },
}));

describe('libs/misc', () => {
  it('uses the bundled assistant portrait for legacy, revisioned and wallet avatar sources', () => {
    const previous = Image.resolveAssetSource;
    Image.resolveAssetSource = jest.fn().mockReturnValue({
      uri: 'file:///assistant-portrait.png', width: 1280, height: 1280, scale: 1,
    });
    try {
      expect(getAvatarUrl(`avatars/${ASSISTANT_ADDRESS}.jpg`)).toBe('file:///assistant-portrait.png');
      expect(getAvatarUrl(`https://api.dehub.io/avatars/${ASSISTANT_ADDRESS}-abcdef.png?v=old`)).toBe('file:///assistant-portrait.png');
      expect(getWalletAvatarUrl(ASSISTANT_ADDRESS.toUpperCase())).toBe('file:///assistant-portrait.png');
      expect(getAvatarUrl('avatars/someone-else.jpg', 0)).toBe('https://cdn.test.dehub.io/avatars/someone-else.jpg');
    } finally {
      Image.resolveAssetSource = previous;
    }
  });
  describe('getAvatarUrl', () => {
    it('preserves content revisions and uses the platform-compatible image format', () => {
      const key = '0xrevision-0123456789abcdef0123456789abcdef.webp';
      expect(getAvatarUrl(`statics/avatars/${key}`)).toBe(
        `https://cdn.test.dehub.io/avatars/${key}.w160.webp`
      );
      expect(getAvatarUrl(`https://api.dehub.io/avatars/${key}`, 0)).toBe(`https://cdn.test.dehub.io/avatars/${key}`);
    });
    it('returns default for null/undefined/empty', () => {
      expect(getAvatarUrl(null)).toBe('default-avatar');
      expect(getAvatarUrl(undefined)).toBe('default-avatar');
      expect(getAvatarUrl('')).toBe('default-avatar');
    });

    // Avatars are the one helper that sizes by default — they are never shown
    // larger than ~88pt, so there is no call site that wants the original. The
    // 96 is the 48pt default at the mocked DPR of 2, snapped to the ladder.
    it('extracts filename and builds a sized CDN URL', () => {
      expect(getAvatarUrl('uploads/avatars/abc.png')).toBe(
        'https://cdn.test.dehub.io/avatars/abc.png.w160.webp'
      );
    });

    it('handles simple filename', () => {
      expect(getAvatarUrl('user123.jpg')).toBe(
        'https://cdn.test.dehub.io/avatars/user123.jpg.w160.webp'
      );
    });

    it('sizes to an explicit request', () => {
      // 88pt at DPR 2 = 176px, which snaps up to the 192 rung.
      expect(getAvatarUrl('abc.png', 88)).toBe(
        'https://cdn.test.dehub.io/avatars/abc.png.w400.webp'
      );
    });

    it('returns the untouched original at size 0, for fullscreen viewers', () => {
      expect(getAvatarUrl('abc.png', 0)).toBe('https://cdn.test.dehub.io/avatars/abc.png');
    });

    // Flattening a stored path is right — `statics/avatars/x.jpeg` and
    // `avatars/x.jpg` both live under /avatars on the CDN. Flattening an
    // absolute URL is not: it kept only the last segment and re-based a store's
    // Supabase Storage avatar onto our CDN, where it 403s.
    it('leaves absolute third-party URLs alone', () => {
      const supabase =
        'https://xyz.supabase.co/storage/v1/object/public/store-media/0xabc/1775912272432.png';
      expect(getAvatarUrl(supabase)).toBe(supabase);
      expect(getAvatarUrl(supabase, 0)).toBe(supabase);
    });

    // A `blob:` only resolves inside the browser session that minted it, so one
    // that reached the database cannot load for anyone else and never loads on
    // a handset. Reporting "no avatar" gets the caller's initial drawn instead
    // of an empty frame. `space_participants` still carries one.
    it('treats a persisted blob: preview as no avatar', () => {
      expect(getAvatarUrl('blob:https://dehub.io/96805841-a2b8-4c6d')).toBe('default-avatar');
    });

    it('leaves data and file previews alone — those still render locally', () => {
      expect(getAvatarUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
      expect(getAvatarUrl('file:///var/mobile/tmp/pick.jpg')).toBe(
        'file:///var/mobile/tmp/pick.jpg'
      );
    });

    it('still sizes an absolute URL that is already on our CDN', () => {
      expect(getAvatarUrl('https://cdn.test.dehub.io/avatars/abc.png')).toBe(
        'https://cdn.test.dehub.io/avatars/abc.png.w160.webp'
      );
    });

    // The API host 404s every avatar — public chat's sender is the live case:
    // the gateway prefixes DEFAULT_DOMAIN onto the stored path, so this exact
    // URL is what a message arrives holding, and it has to come back to the CDN.
    it('pulls an avatar addressed on the API host back onto the CDN', () => {
      expect(
        getAvatarUrl('https://api.dehub.io/avatars/0x9324840523a5d17dd12a2f11a9472e5a199c1937.jpg')
      ).toBe(
        'https://cdn.test.dehub.io/avatars/0x9324840523a5d17dd12a2f11a9472e5a199c1937.jpg.w160.webp'
      );
      // …including the statics/ shape, which is the larger half of the stored
      // paths, and whatever host this build's API_URL points at.
      expect(getAvatarUrl('https://api.test.dehub.io/statics/avatars/0xabc.jpeg', 0)).toBe(
        'https://cdn.test.dehub.io/avatars/0xabc.jpeg'
      );
    });

    // The rewrite is scoped to our own API hosts: an /avatars/ path on somebody
    // else's origin is still theirs to serve.
    it('leaves an /avatars/ path on a third-party host alone', () => {
      const external = 'https://xyz.supabase.co/avatars/johncena.png';
      expect(getAvatarUrl(external, 0)).toBe(external);
    });
  });

  // Stage rows store the picture a person had when they took the seat or
  // scheduled the stage. The wallet's own file on the CDN is the backstop when
  // that path has gone stale, or when the row never stored one.
  describe('getWalletAvatarUrl', () => {
    const wallet = '0xAbCdEf0123456789abcdef0123456789ABCDEF01';
    it('points at the wallet file, lower-cased and sized', () => {
      expect(getWalletAvatarUrl(wallet)).toBe(
        'https://cdn.test.dehub.io/avatars/0xabcdef0123456789abcdef0123456789abcdef01.jpg.w160.webp'
      );
      expect(getWalletAvatarUrl(wallet, 0)).toBe(
        'https://cdn.test.dehub.io/avatars/0xabcdef0123456789abcdef0123456789abcdef01.jpg'
      );
    });
    it('asks for the animated file when the stored picture was animated', () => {
      expect(getWalletAvatarUrl(wallet, 0, `avatars/${wallet}-0123.webp`)).toBe(
        'https://cdn.test.dehub.io/avatars/0xabcdef0123456789abcdef0123456789abcdef01.webp'
      );
    });
    it('has nothing for a missing or malformed address', () => {
      expect(getWalletAvatarUrl(null)).toBeNull();
      expect(getWalletAvatarUrl('')).toBeNull();
      expect(getWalletAvatarUrl('0x123')).toBeNull();
      expect(getWalletAvatarUrl('guest_42')).toBeNull();
    });
  });

  describe('storedAvatarSources', () => {
    const wallet = '0xabcdef0123456789abcdef0123456789abcdef01';
    it('tries the stored picture first, then the wallet file', () => {
      expect(storedAvatarSources(`avatars/${wallet}-0123.webp`, wallet, 0)).toEqual({
        uri: `https://cdn.test.dehub.io/avatars/${wallet}-0123.webp`,
        fallbackUri: `https://cdn.test.dehub.io/avatars/${wallet}.webp`,
      });
    });
    it('goes straight to the wallet file when the row stored nothing usable', () => {
      const walletOnly = { uri: `https://cdn.test.dehub.io/avatars/${wallet}.jpg`, fallbackUri: null };
      expect(storedAvatarSources(null, wallet, 0)).toEqual(walletOnly);
      expect(storedAvatarSources('blob:https://dehub.io/abc', wallet, 0)).toEqual(walletOnly);
    });
    it('keeps a stored picture for a seat with no wallet (a guest)', () => {
      expect(storedAvatarSources('guest.png', null, 0)).toEqual({
        uri: 'https://cdn.test.dehub.io/avatars/guest.png',
        fallbackUri: null,
      });
      expect(storedAvatarSources(null, null)).toEqual({ uri: null, fallbackUri: null });
    });
  });

  describe('persistableAvatar', () => {
    it('drops values that only exist on the device that made them', () => {
      // Writing one of these onto a row pins a permanently dead image for every
      // other viewer — how a stage participant ended up with a blob: avatar.
      expect(persistableAvatar('blob:https://dehub.io/96805841')).toBeNull();
      expect(persistableAvatar('data:image/png;base64,AAAA')).toBeNull();
      expect(persistableAvatar('file:///var/mobile/tmp/pick.jpg')).toBeNull();
    });

    it('passes stored paths and real URLs through', () => {
      expect(persistableAvatar('avatars/0xabc.jpg')).toBe('avatars/0xabc.jpg');
      expect(persistableAvatar('statics/avatars/0xabc.jpeg')).toBe('statics/avatars/0xabc.jpeg');
      expect(persistableAvatar('https://cdn.test.dehub.io/avatars/abc.png')).toBe(
        'https://cdn.test.dehub.io/avatars/abc.png'
      );
    });

    it('normalises absent input to null', () => {
      expect(persistableAvatar(null)).toBeNull();
      expect(persistableAvatar(undefined)).toBeNull();
      expect(persistableAvatar('')).toBeNull();
    });
  });

  describe('getCoverUrl', () => {
    it('preserves revision filenames from stored and API-hosted cover paths', () => {
      const key = '0xrevision-0123456789abcdef0123456789abcdef.webp';
      expect(getCoverUrl(`statics/covers/${key}`)).toBe(`https://cdn.test.dehub.io/covers/${key}`);
      expect(getCoverUrl(`https://api.dehub.io/statics/covers/${key}`)).toBe(`https://cdn.test.dehub.io/covers/${key}`);
      expect(getExtension(`covers/${key}?v=saved`)).toBe('webp');
    });
    it('returns default for falsy input', () => {
      expect(getCoverUrl(null)).toBe('default-banner');
      expect(getCoverUrl(undefined)).toBe('default-banner');
    });

    it('builds CDN cover URL', () => {
      expect(getCoverUrl('covers/banner.jpg')).toBe(
        'https://cdn.test.dehub.io/covers/banner.jpg'
      );
    });

    it('leaves absolute third-party URLs alone', () => {
      const remote = 'https://xyz.supabase.co/storage/v1/object/public/community-media/x/cover.png';
      expect(getCoverUrl(remote)).toBe(remote);
    });
  });

  describe('buildCdnPath', () => {
    it('returns undefined for falsy', () => {
      expect(buildCdnPath(null)).toBeUndefined();
      expect(buildCdnPath(undefined)).toBeUndefined();
      expect(buildCdnPath('')).toBeUndefined();
    });

    it('prepends CDN base URL', () => {
      expect(buildCdnPath('videos/123.mp4')).toBe('https://cdn.test.dehub.io/videos/123.mp4');
    });
  });

  describe('getVideoUrl', () => {
    it('returns undefined for null/undefined', () => {
      expect(getVideoUrl(null)).toBeUndefined();
      expect(getVideoUrl(undefined)).toBeUndefined();
    });

    it('builds video URL from number tokenId', () => {
      expect(getVideoUrl(42)).toBe('https://cdn.test.dehub.io/videos/42.mp4');
    });

    it('builds video URL from string tokenId', () => {
      expect(getVideoUrl('100')).toBe('https://cdn.test.dehub.io/videos/100.mp4');
    });

    it('returns undefined for empty string', () => {
      expect(getVideoUrl('')).toBeUndefined();
      expect(getVideoUrl('   ')).toBeUndefined();
    });
  });

  describe('getPlaybackUrl', () => {
    it('plays the HLS ladder from the CDN when the post has one', () => {
      expect(getPlaybackUrl({ tokenId: 6888, hlsUrl: 'videos/6888/hls/lq3k9x/master.m3u8' }))
        .toBe('https://cdn.test.dehub.io/videos/6888/hls/lq3k9x/master.m3u8');
      expect(getPlaybackUrl({ tokenId: '6888', hlsUrl: '/videos/6888/hls/lq3k9x/master.m3u8' }))
        .toBe('https://cdn.test.dehub.io/videos/6888/hls/lq3k9x/master.m3u8');
    });

    it('passes an absolute HLS URL through untouched', () => {
      const url = 'https://media.example.com/videos/7/hls/a1/master.m3u8';
      expect(getPlaybackUrl({ tokenId: 7, hlsUrl: url })).toBe(url);
    });

    it('plays the MP4 when there is no ladder', () => {
      expect(getPlaybackUrl({ tokenId: 42 })).toBe('https://cdn.test.dehub.io/videos/42.mp4');
      expect(getPlaybackUrl({ tokenId: '42', hlsUrl: '' })).toBe('https://cdn.test.dehub.io/videos/42.mp4');
      expect(getPlaybackUrl({ tokenId: 42, hlsUrl: null })).toBe('https://cdn.test.dehub.io/videos/42.mp4');
      expect(getPlaybackUrl({ tokenId: 42, hlsUrl: 'videos/42/poster.jpg' })).toBe('https://cdn.test.dehub.io/videos/42.mp4');
      expect(getPlaybackUrl(undefined)).toBeUndefined();
    });

    it('plays the MP4 once the ladder has failed this session', () => {
      const post = { tokenId: 900, hlsUrl: 'videos/900/hls/zz/master.m3u8' };
      expect(getPlaybackUrl(post)).toBe('https://cdn.test.dehub.io/videos/900/hls/zz/master.m3u8');
      markHlsFailed('https://cdn.test.dehub.io/videos/900/hls/zz/master.m3u8');
      expect(getPlaybackUrl(post)).toBe('https://cdn.test.dehub.io/videos/900.mp4');
    });
  });

  describe('getShortsThumbnailUrl', () => {
    it('returns undefined for null/undefined', () => {
      expect(getShortsThumbnailUrl(null)).toBeUndefined();
      expect(getShortsThumbnailUrl(undefined)).toBeUndefined();
    });

    it('builds shorts thumbnail URL', () => {
      expect(getShortsThumbnailUrl(55)).toBe('https://cdn.test.dehub.io/shorts/55.jpg');
      expect(getShortsThumbnailUrl('55')).toBe('https://cdn.test.dehub.io/shorts/55.jpg');
    });
  });

  describe('getPreviewUrl', () => {
    it('returns undefined for falsy', () => {
      expect(getPreviewUrl(null)).toBeUndefined();
    });

    it('builds preview URL', () => {
      expect(getPreviewUrl(77)).toBe('https://cdn.test.dehub.io/previews/77.mp4');
    });
  });

  describe('resolveThumbnail', () => {
    it('returns default-banner when no thumbnail fields exist', () => {
      expect(resolveThumbnail({})).toBe('default-banner');
    });

    it('resolves from thumbnail field', () => {
      expect(resolveThumbnail({ thumbnail: 'thumbs/1.jpg' })).toBe(
        'https://cdn.test.dehub.io/thumbs/1.jpg'
      );
    });

    it('falls back through thumbnailUrl then imageUrl', () => {
      expect(resolveThumbnail({ thumbnailUrl: 'thumb.jpg' })).toBe(
        'https://cdn.test.dehub.io/thumb.jpg'
      );
      expect(resolveThumbnail({ imageUrl: 'img.jpg' })).toBe(
        'https://cdn.test.dehub.io/img.jpg'
      );
    });
  });

  describe('getImageUrl', () => {
    it('returns empty string for empty input', () => {
      expect(getImageUrl('')).toBe('');
    });

    it('leaves third-party hosts alone, sized or not', () => {
      // Only our own CDN is a permitted remote source for the transform, so a
      // width here is a no-op rather than a URL that would 404.
      expect(getImageUrl('https://example.com/img.png')).toBe('https://example.com/img.png');
      expect(getImageUrl('https://example.com/img.png', 200)).toBe(
        'https://example.com/img.png'
      );
    });

    it('builds CDN images URL for relative paths', () => {
      expect(getImageUrl('uploads/photo.jpg')).toBe(
        'https://cdn.test.dehub.io/images/photo.jpg'
      );
    });

    it('sizes the CDN URL when a width is given', () => {
      // 180pt at DPR 2 = 360px, which is on the ladder exactly.
      expect(getImageUrl('uploads/photo.jpg', 180)).toBe(
        'https://cdn.test.dehub.io/images/photo.jpg.w400.webp'
      );
    });

    it('keeps a live frame in its own live/thumbnails folder', () => {
      expect(getImageUrl('live/thumbnails/abc-123.jpg')).toBe(
        'https://cdn.test.dehub.io/live/thumbnails/abc-123.jpg'
      );
      expect(getImageUrl('live/thumbnails/abc-123.jpg', 180)).toBe(
        'https://cdn.test.dehub.io/live/thumbnails/abc-123.jpg.w400.webp'
      );
    });
  });

  describe('getExtension', () => {
    it('extracts file extension', () => {
      expect(getExtension('photo.png')).toBe('png');
      expect(getExtension('file.JPEG')).toBe('jpeg');
    });

    it('defaults to jpg when no extension', () => {
      expect(getExtension('noextension')).toBe('jpg');
    });
  });

  describe('buildImageUrl', () => {
    it('returns empty for no apiImagePath', () => {
      expect(buildImageUrl(1, null)).toBe('');
      expect(buildImageUrl(1, undefined)).toBe('');
    });

    it('returns http URLs unchanged', () => {
      expect(buildImageUrl(1, 'https://example.com/img.jpg')).toBe('https://example.com/img.jpg');
    });

    it('builds CDN URL with tokenId and extension', () => {
      expect(buildImageUrl(42, 'uploads/photo.png')).toBe(
        'https://cdn.test.dehub.io/images/42.png'
      );
    });

    it('keeps a live frame and a short cover in their own folders', () => {
      expect(buildImageUrl(42, 'live/thumbnails/a.jpg')).toBe('https://cdn.test.dehub.io/live/thumbnails/a.jpg');
      expect(buildImageUrl(42, 'shorts/a.jpg')).toBe('https://cdn.test.dehub.io/shorts/a.jpg');
    });
  });

  describe('getImageUrlApi', () => {
    it('builds API image URL with tokenId', () => {
      const url = getImageUrlApi(42, '0xabc');
      expect(url).toContain('/nfts/images/42');
      expect(url).toContain('address=0xabc');
    });

    it('includes width/height params', () => {
      const url = getImageUrlApi(42, '0xabc', 200, 300);
      expect(url).toContain('w=200');
      expect(url).toContain('h=300');
    });
  });

  describe('getImageUrlApiSimple', () => {
    it('prepends API base URL to path', () => {
      expect(getImageUrlApiSimple('/images/photo.jpg')).toBe(
        'https://api.test.dehub.io/api/images/photo.jpg'
      );
    });
  });

  describe('getAudioUrl', () => {
    it('returns empty for empty input', () => {
      expect(getAudioUrl('')).toBe('');
    });

    it('returns http URLs unchanged', () => {
      expect(getAudioUrl('https://example.com/audio.mp3')).toBe('https://example.com/audio.mp3');
    });

    it('prepends CDN for relative paths', () => {
      expect(getAudioUrl('audio/track.mp3')).toBe('https://cdn.test.dehub.io/audio/track.mp3');
    });

    it('strips leading slashes', () => {
      expect(getAudioUrl('/audio/track.mp3')).toBe('https://cdn.test.dehub.io/audio/track.mp3');
    });
  });

  describe('getBadgeName', () => {
    it('returns undefined below minimum threshold', () => {
      expect(getBadgeName(0)).toBeUndefined();
      expect(getBadgeName(9999)).toBeUndefined();
    });

    it('returns Crab at 10000', () => {
      expect(getBadgeName(10000)).toBe('Crab');
    });

    it('returns highest matching badge', () => {
      expect(getBadgeName(50_000_000)).toBe('Megalodon');
      expect(getBadgeName(5_000_000)).toBe('Great White Shark');
    });

    it('handles string input', () => {
      expect(getBadgeName('100000')).toBe('Giant Tortoise');
    });

    it('returns undefined for NaN/Infinity', () => {
      expect(getBadgeName('not-a-number')).toBeUndefined();
      expect(getBadgeName(Infinity)).toBeUndefined();
    });

    // Web has always drawn a granted account's tier; mobile drew their
    // balance's tier, so the same person wore two different badges.
    it('draws the granted tier regardless of balance', () => {
      expect(getBadgeName(0, { username: 'maldoteth' })).toBe('Megalodon');
      expect(getBadgeName(10_000, { username: '@Maldoteth' })).toBe('Megalodon');
    });

    it('draws the granted tier even with no readable balance', () => {
      expect(getBadgeName('not-a-number', { username: 'maldoteth' })).toBe('Megalodon');
    });

    it('leaves an ungranted handle on the ladder', () => {
      expect(getBadgeName(10_000, { username: 'someoneelse' })).toBe('Crab');
      expect(getBadgeName(0, { username: 'someoneelse' })).toBeUndefined();
    });
  });

  describe('resolveBadgeUsername', () => {
    it('reads the handle wherever the payload puts it', () => {
      expect(resolveBadgeUsername({ username: 'a' })).toBe('a');
      expect(resolveBadgeUsername({ minterUsername: 'b' })).toBe('b');
      expect(resolveBadgeUsername({ sender: { username: 'c' } })).toBe('c');
      expect(resolveBadgeUsername({ minterUser: { username: 'd' } })).toBe('d');
    });

    it('is undefined when there is no handle to read', () => {
      expect(resolveBadgeUsername(null)).toBeUndefined();
      expect(resolveBadgeUsername({})).toBeUndefined();
      expect(resolveBadgeUsername({ username: '' })).toBeUndefined();
    });
  });

  describe('getBadgeUrlFor', () => {
    it('draws the grant for a granted handle on any balance', () => {
      expect(getBadgeUrlFor({ username: 'maldoteth', badgeBalance: 0 })).toBe(
        getBadgeUrl(50_000_000),
      );
    });
  });

  describe('profile badge groups', () => {
    it.each([
      ['Crab', 21, 117],
      ['King Cobra', 8, 124],
      ['Killer Whale', 17, 121],
      ['Megalodon', 19, 126],
    ] as const)('centers the full %s artwork at both profile sizes', (tier, top, bottom) => {
      const source = badgeImageFor(tier)!;
      for (const [size, line] of [[18, 30], [13, 17]]) {
        const style = getProfileBadgeStyle(source, size, line);
        const canvas = style.height - 2 * style.padding;
        const center = canvas * ((top + bottom) / 256 - 0.5) + style.transform[0].translateY;
        expect(center).toBeCloseTo(0);
        expect(canvas * (bottom - top) / 128).toBeCloseTo(size);
        expect(style.height + style.marginTop + style.marginBottom).toBeLessThanOrEqual(line);
      }
    });
  });

  describe('getBadgeOpticalStyle', () => {
    it('keeps badge artwork out of the text baseline calculation', () => {
      const source = getBadgeUrl(50_000_000);
      expect(source).toBeDefined();

      const style = getBadgeOpticalStyle(source!, 20);
      expect(style.alignSelf).toBe('center');
      expect(style.marginTop).toBeLessThanOrEqual(0);
      expect(style.marginBottom).toBe(style.marginTop);
      expect(Number.isFinite(style.transform[0].translateY)).toBe(true);
    });

    // Bounds measured from the shipped PNGs at alpha > 16.
    // Last columns: the first and last rows each tier visibly covers.
    it.each([
      ["Crab", 9, 16, 120, 118, 16, 116],
      ["Ghost Lobster", 16, 14, 112, 111, 14, 111],
      ["Piranha", 7, 11, 120, 119, 12, 118],
      ["Giant Tortoise", 8, 16, 119, 114, 18, 113],
      ["King Cobra", 15, 8, 111, 119, 8, 119],
      ["Octopus", 10, 14, 118, 120, 15, 120],
      ["Crocodile", 8, 12, 121, 117, 16, 117],
      ["Dolphin", 15, 12, 111, 120, 13, 118],
      ["Tiger Shark", 8, 15, 120, 120, 17, 117],
      ["Killer Whale", 19, 17, 109, 121, 18, 119],
      ["Great White Shark", 8, 13, 121, 120, 15, 118],
      ["Blue Whale", 7, 13, 119, 121, 13, 117],
      ["Megalodon", 11, 15, 117, 117, 17, 115],
    ])('draws %s at the shared height with its last row on the name baseline', (tier, left, _top, _right, _bottom, inkTop, inkBottom) => {
      const source = badgeImageFor(String(tier));
      expect(source).toBeDefined();
      const style = getBadgeOpticalStyle(source!, 16, 0, 20);
      const pixels = style.height - 2 * style.padding;
      expect(pixels * (Number(inkBottom) - Number(inkTop)) / 128).toBeCloseTo(16 * 0.72 * BADGE_CAP_SCALE);
      const lastRow = -style.height / 2 + style.padding + pixels * Number(inkBottom) / 128 + style.transform[0].translateY;
      expect(lastRow).toBeCloseTo(16 * 0.383);
      expect(style.marginLeft + style.padding + pixels * Number(left) / 128).toBeCloseTo(0);
      expect(style.height + style.marginTop + style.marginBottom).toBeLessThanOrEqual(20);
    });
  });

  describe('resolveBadgeBalance', () => {
    it('returns 0 for null/undefined', () => {
      expect(resolveBadgeBalance(null)).toBe(0);
      expect(resolveBadgeBalance(undefined)).toBe(0);
    });

    it('returns badgeBalance first', () => {
      expect(resolveBadgeBalance({ badgeBalance: 500, stakedDHB: 100 })).toBe(500);
    });

    it('falls through stakedDHB → staked → minterStaked', () => {
      expect(resolveBadgeBalance({ stakedDHB: 200 })).toBe(200);
      expect(resolveBadgeBalance({ staked: 300 })).toBe(300);
      expect(resolveBadgeBalance({ minterStaked: 400 })).toBe(400);
    });

    it('returns 0 when no balance fields', () => {
      expect(resolveBadgeBalance({ name: 'user' })).toBe(0);
    });

    it('skips zero values', () => {
      expect(resolveBadgeBalance({ badgeBalance: 0, stakedDHB: 0, staked: 50 })).toBe(50);
    });
  });

  describe('getDefaultBanner', () => {
    it('returns first banner for empty identifier', () => {
      const banner = getDefaultBanner('');
      expect(banner).toBeDefined();
    });

    it('returns deterministic banner for same identifier', () => {
      const a = getDefaultBanner('user123');
      const b = getDefaultBanner('user123');
      expect(a).toBe(b);
    });

    it('returns a value for any identifier', () => {
      const a = getDefaultBanner('alice');
      const b = getDefaultBanner('bob');
      expect(a).toBeDefined();
      expect(b).toBeDefined();
    });
  });

  describe('assistant badge', () => {
    it('draws the gold badge without giving the account the tier', () => {
      for (const username of ['assistant', '@Assistant', ASSISTANT_ADDRESS]) {
        expect(getBadgeUrlFor({ username, badgeBalance: 460 })).toBe(RIFTN_GOLD_BADGE);
      }
      expect(getBadgeUrl(0, { username: 'assistant' })).toBe(RIFTN_GOLD_BADGE);
      expect(getBadgeName(460, { username: 'assistant' })).toBeUndefined();
      expect(getBadgeUrlFor({ username: 'assistant_fan', badgeBalance: 460 })).toBeUndefined();
    });
  });
});
