import { act, renderHook } from '@testing-library/react-native';
import { playsSmall, setDataSaverPref } from '../../hooks/useDataSaver';
import { markHlsFailed } from '../../libs/hls-fallback';
import { usePlaybackUrl } from '../../hooks/usePlaybackUrl';
import { getPlaybackUrl, getVideoUrl } from '../../libs/misc';
import { claimPostMedia, postMediaSession } from '../../libs/post-media-session';

const LADDER = 'videos/501/hls/a/master.m3u8';

describe('the address a post plays', () => {
  it('stays on the MP4 being played when a refresh brings the ladder', () => {
    const mp4 = getVideoUrl(501)!;
    const { result, rerender } = renderHook(({ hlsUrl }: { hlsUrl?: string }) => usePlaybackUrl({ tokenId: 501, hlsUrl }), { initialProps: {} });
    expect(result.current).toBe(mp4);
    const session = postMediaSession<object>(`video:${mp4}`, () => {});
    session.value = {};
    const release = claimPostMedia(`video:${mp4}`, session, {});
    rerender({ hlsUrl: LADDER });
    expect(result.current).toBe(mp4);
    release();
  });

  it('uses the ladder when nothing is playing the MP4', () => {
    const post = { tokenId: 502, hlsUrl: 'videos/502/hls/a/master.m3u8' };
    const { result } = renderHook(() => usePlaybackUrl(post));
    expect(result.current).toBe(getPlaybackUrl(post));
    expect(result.current).toMatch(/master\.m3u8$/);
  });

  it('plays the smallest quality with Data saver on, and says so', () => {
    const post = { tokenId: 503, hlsUrl: 'videos/503/hls/r1/master.m3u8' };
    const { result } = renderHook(() => usePlaybackUrl(post));
    act(() => setDataSaverPref('on'));
    expect(result.current).toMatch(/\/media\/low\/503\/r1\/master\.m3u8$/);
    expect(playsSmall(result.current)).toBe(true);
    // The small one fails: back to the ordinary ladder, which waits for a tap.
    act(() => { markHlsFailed(result.current); });
    expect(result.current).toBe(getPlaybackUrl(post));
    expect(playsSmall(result.current)).toBe(false);
    act(() => setDataSaverPref('off'));
  });

  it('leaves a post without a ladder on its MP4 with Data saver on', () => {
    act(() => setDataSaverPref('on'));
    const { result } = renderHook(() => usePlaybackUrl({ tokenId: 504 }));
    expect(result.current).toBe(getVideoUrl(504));
    expect(playsSmall(result.current)).toBe(false);
    act(() => setDataSaverPref('off'));
  });
});
