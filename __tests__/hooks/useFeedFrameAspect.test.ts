import { act, renderHook } from '@testing-library/react-native';
import { useFeedFrameAspect } from '../../hooks/useFeedFrameAspect';
import { setFeedScrolling, __resetScrollActivityForTests } from '../../libs/scrollActivity';

afterEach(__resetScrollActivityForTests);

describe('feed frame stability', () => {
  it('holds a replay through a late recording measurement, then uses it on remount', () => {
    const key = 'replay:measured-on-stop';
    const view = renderHook<number, { measured: number | null }>(({ measured }) =>
      useFeedFrameAspect(key, measured ?? 16 / 9, true, true, measured, true),
    { initialProps: { measured: null } });
    act(() => setFeedScrolling(true));
    act(() => setFeedScrolling(false));
    view.rerender({ measured: 9 / 16 });
    expect(view.result.current).toBe(16 / 9);
    view.unmount();
    act(() => setFeedScrolling(true));
    const next = renderHook(() => useFeedFrameAspect(key, 9 / 16, true, true, 9 / 16, true));
    expect(next.result.current).toBe(9 / 16);
    act(() => setFeedScrolling(false));
  });

  it('pins a replay first mounted in motion without carrying its size to the next post', () => {
    act(() => setFeedScrolling(true));
    const view = renderHook<number, { key: string; ratio: number }>(({ key, ratio }) =>
      useFeedFrameAspect(key, ratio, true, true, ratio, true),
    { initialProps: { key: 'replay:gliding', ratio: 1 } });
    view.rerender({ key: 'replay:gliding', ratio: 9 / 16 });
    act(() => setFeedScrolling(false));
    expect(view.result.current).toBe(1);
    view.rerender({ key: 'replay:another', ratio: 9 / 16 });
    expect(view.result.current).toBe(9 / 16);
  });

  it('corrects a visible video fallback after dimensions arrive and the fling settles', () => {
    const view = renderHook<number, { measured: number | null }>(({ measured }) =>
      useFeedFrameAspect('resolved-native-portrait', measured ?? 16 / 9, true, true, measured), {
      initialProps: { measured: null },
    });
    expect(view.result.current).toBe(16 / 9);
    act(() => setFeedScrolling(true));
    view.rerender({ measured: 9 / 16 });
    expect(view.result.current).toBe(16 / 9);
    act(() => setFeedScrolling(false));
    expect(view.result.current).toBe(9 / 16);
    view.unmount();
    const recycled = renderHook(() => useFeedFrameAspect('resolved-native-portrait', 16 / 9, true));
    expect(recycled.result.current).toBe(9 / 16);
  });

  it('fits a late portrait replay into the same frame after scrolling stops', () => {
    const view = renderHook<number, { ratio: number; inline: boolean }>(({ ratio, inline }) =>
      useFeedFrameAspect('replay:late-cover', ratio, true, inline),
      { initialProps: { ratio: 16 / 9, inline: true } });
    act(() => setFeedScrolling(true));
    view.rerender({ ratio: 9 / 16, inline: true });
    act(() => setFeedScrolling(false));
    view.rerender({ ratio: 9 / 16, inline: true });
    expect(view.result.current).toBe(16 / 9);
    view.rerender({ ratio: 9 / 16, inline: false });
    expect(view.result.current).toBe(9 / 16);
    view.rerender({ ratio: 9 / 16, inline: true });
    expect(view.result.current).toBe(16 / 9);
  });

  it('holds a partially entering row before it reaches playback viewability', () => {
    const view = renderHook<number, { ratio: number }>(({ ratio }) => useFeedFrameAspect('entering-native-video', ratio, false), {
      initialProps: { ratio: 16 / 9 },
    });
    view.rerender({ ratio: 0.75 });
    act(() => setFeedScrolling(true));
    view.rerender({ ratio: 0.5 });
    expect(view.result.current).toBe(0.75);
    act(() => setFeedScrolling(false));
    view.rerender({ ratio: 1 });
    expect(view.result.current).toBe(0.75);
  });

  it('holds a new recycled row mounted during a fling', () => {
    act(() => setFeedScrolling(true));
    const view = renderHook<number, { ratio: number }>(({ ratio }) => useFeedFrameAspect('fling-mounted-video', ratio, false), {
      initialProps: { ratio: 16 / 9 },
    });
    view.rerender({ ratio: 0.5 });
    expect(view.result.current).toBe(16 / 9);
  });
  it('prepares offscreen but keeps the visible poster, player and recycled return the same size', () => {
    const view = renderHook<number, { ratio: number; visible: boolean }>(({ ratio, visible }) => useFeedFrameAspect('stable-native-video', ratio, visible), {
      initialProps: { ratio: 16 / 9, visible: false },
    });
    view.rerender({ ratio: 9 / 16, visible: false });
    expect(view.result.current).toBe(9 / 16);
    view.rerender({ ratio: 9 / 16, visible: true });
    view.rerender({ ratio: 1, visible: true });
    expect(view.result.current).toBe(9 / 16);
    view.unmount();
    const player = renderHook(() => useFeedFrameAspect('stable-native-video', 1, true));
    expect(player.result.current).toBe(9 / 16);
  });

  it('reserves a cold image without growing on load, and resets for another post', () => {
    const view = renderHook<number, { key: string; ratio: number; enabled: boolean }>(({ key, ratio, enabled }) => useFeedFrameAspect(key, ratio, true, enabled), {
      initialProps: { key: 'native-image-a', ratio: 4 / 3, enabled: true },
    });
    view.rerender({ key: 'native-image-a', ratio: 0.5, enabled: true });
    expect(view.result.current).toBe(4 / 3);
    view.rerender({ key: 'native-image-b', ratio: 2, enabled: true });
    expect(view.result.current).toBe(2);
    view.rerender({ key: 'native-image-a', ratio: 0.5, enabled: false });
    expect(view.result.current).toBe(0.5);
  });
});

it('does not ask already measured rows to render on each stop', () => {
  const renders = jest.fn();
  const view = renderHook(() => {
    renders();
    return useFeedFrameAspect('measured-unchanged', 1.5, true, true, 1.5);
  });
  const before = renders.mock.calls.length;
  for (let i = 0; i < 5; i++) {
    act(() => setFeedScrolling(true));
    act(() => setFeedScrolling(false));
  }
  expect(view.result.current).toBe(1.5);
  expect(renders).toHaveBeenCalledTimes(before);
});
