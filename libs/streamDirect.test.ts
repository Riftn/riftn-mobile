import { directStreamUrl, forgetDirectStream, resetDirectStreamsForTest, resolveStreamUrl, signedLinkExpiry } from './streamDirect';

const SONG = 'https://api.audius.co/v1/tracks/Zp6ZvE7/stream?app_name=Riftn#t=257&end=287&src=audius';
const NODE = 'https://creatornode.audius.co/tracks/cidstream/abc?signature=x';
const FILE = 'https://validator.example.r2.cloudflarestorage.com/a/b?X-Amz-Date=20991217T015756Z&X-Amz-Expires=942';

const realFetch = global.fetch;

afterEach(() => { resetDirectStreamsForTest(); global.fetch = realFetch; });

describe('stream-direct', () => {
  it('leaves non-redirected links alone', async () => {
    const own = 'https://dehubcdn.ams3.cdn.digitaloceanspaces.com/feed-audio/1-audio.mp3#t=0&end=30';
    expect(directStreamUrl(own)).toBe(own);
    await expect(resolveStreamUrl(own)).resolves.toBe(own);
  });

  it('resolves an Audius stream to the storage link and keeps the part', async () => {
    const fetchMock = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ data: NODE }) })
      .mockResolvedValueOnce({ ok: false, status: 206, url: FILE });
    global.fetch = fetchMock as any;
    expect(directStreamUrl(SONG)).toBeUndefined();
    const [a, b] = await Promise.all([resolveStreamUrl(SONG), resolveStreamUrl(SONG)]);
    expect(a).toBe(`${FILE}#t=257&end=287&src=audius`);
    expect(b).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain('no_redirect=true');
    expect(directStreamUrl(SONG)).toBe(a);
    forgetDirectStream(SONG);
    expect(directStreamUrl(SONG)).toBeUndefined();
  });

  it('falls back to the link as given when resolving fails', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as any;
    await expect(resolveStreamUrl(SONG)).resolves.toBe(SONG);
  });

  it('reads signed link expiry', () => {
    expect(signedLinkExpiry(FILE)).toBe(Date.UTC(2099, 11, 17, 1, 57, 56) + 942_000);
  });
});
