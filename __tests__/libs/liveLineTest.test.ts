import { carriesFullPicture, lastSegment } from '../../libs/liveLineTest';

const LIGHT = 'https://live.example/abc-lo/index.m3u8';
const LIST = '#EXTM3U\n#EXT-X-MAP:URI="i.mp4"\n#EXTINF:4.0,\ns1.mp4\n#EXTINF:4.0,\ns2.mp4\n#EXT-X-PART:DURATION=0.5,URI="p.mp4"\n';

function serve(segmentMs: number) {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string, init: { signal: AbortSignal }) => {
    asked.push(url);
    const reply = { ok: true, text: async () => (url.endsWith('index.m3u8') ? '#EXTM3U\nvideo.m3u8?s=1\n' : LIST), arrayBuffer: async () => new ArrayBuffer(8) };
    if (!url.endsWith('s2.mp4')) return reply;
    return new Promise((resolve, reject) => {
      setTimeout(() => resolve(reply), segmentMs);
      init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    });
  }) as never;
  return asked;
}

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

it('picks the newest whole segment', () => {
  expect(lastSegment(LIST)).toEqual({ uri: 's2.mp4', seconds: 4 });
  expect(lastSegment('#EXTM3U')).toBeNull();
});

it('says yes only when a full segment arrives in half its length', async () => {
  const asked = serve(1500);
  const fast = carriesFullPicture(LIGHT);
  await jest.advanceTimersByTimeAsync(1600);
  expect(await fast).toBe(true);
  expect(asked).toEqual(['index.m3u8', 'video.m3u8?s=1', 's2.mp4'].map((file) => `https://live.example/abc/${file}`));
  serve(2500);
  const slow = carriesFullPicture(LIGHT);
  await jest.advanceTimersByTimeAsync(2600);
  expect(await slow).toBe(false);
});
