import React from 'react';
import { act, create } from 'react-test-renderer';
import FirstFramePoster from '../../components/VideoPlayerCore/FirstFramePoster';
import { useFirstPicture } from '../../hooks/useFirstPicture';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ StyleSheet: { absoluteFill: {} } }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: 'AnimatedView' },
  useSharedValue: (value: number) => jest.requireActual('react').useRef({ value }).current,
  useAnimatedStyle: (style: () => unknown) => style(),
  withTiming: (value: number) => value,
  withDelay: (_ms: number, value: number) => value,
}));
const mockMounted = jest.fn();
let mockPictured = true;
jest.mock('../../components/LiveViewer/LiveLoadingPoster', () => {
  const { useEffect } = jest.requireActual('react');
  return ({ onShown }: { onShown: () => void }) => { useEffect(() => { mockMounted(); if (mockPictured) onShown(); }, []); return null; };
});

beforeEach(() => { jest.useFakeTimers(); mockMounted.mockClear(); mockPictured = true; });
afterEach(() => { jest.useRealTimers(); });

describe('the cover over a player', () => {
  const at = (up: boolean, cut = false, still = false) => <FirstFramePoster uri="cover.webp" up={up} cut={cut} still={still} fit="contain" />;

  it('fades once the video is drawn, and a redraw on the way does not bring it back', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(at(true)); });
    act(() => { tree.update(at(true, false, true)); });
    expect(mockMounted).toHaveBeenCalledTimes(1);
    act(() => { tree.update(at(false)); });
    act(() => { tree.update(at(false)); });
    expect((tree.toJSON() as any).props.style[1]).toEqual({ opacity: 0 });
    act(() => { jest.advanceTimersByTime(400); });
    expect(tree.toJSON()).toBeNull();
    // Another video covers its player again.
    act(() => { tree.update(at(true)); });
    expect(tree.toJSON()).not.toBeNull();
    act(() => { tree.unmount(); });
  });

  it('leaves at once when something else took the place, or its picture never came', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(at(true)); });
    act(() => { tree.update(at(false, true)); });
    expect(tree.toJSON()).toBeNull();
    act(() => { tree.unmount(); });

    mockPictured = false;
    act(() => { tree = create(at(true)); });
    act(() => { tree.update(at(false)); });
    expect(tree.toJSON()).toBeNull();
    act(() => { tree.unmount(); });
  });
});

describe('the first picture of a video', () => {
  let drawn: boolean;
  /** Lets the player run on for `seconds`, a quarter of a second at a time. */
  const play = (player: { currentTime: number }, seconds: number) => {
    for (let i = 0; i < seconds * 4; i += 1) {
      act(() => { jest.advanceTimersByTime(250); });
      player.currentTime += 0.25;
    }
    act(() => { jest.advanceTimersByTime(250); });
  };
  function Probe({ player, source, reported }: { player: any; source: string | null; reported: boolean }) {
    drawn = useFirstPicture(player, source, reported);
    return null;
  }

  it('is there when the player says so, not when only its sound has started', () => {
    const player = { videoTrack: {}, playing: true, currentTime: 0 };
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<Probe player={player} source="replay.mp4" reported={false} />); });
    play(player, 1.75);
    expect(drawn).toBe(false);
    act(() => { tree.update(<Probe player={player} source="replay.mp4" reported />); });
    expect(drawn).toBe(true);
    act(() => { tree.unmount(); });
  });

  it('counts a player that never says so once it has played on, for that video only', () => {
    const player: any = { videoTrack: {}, playing: true, currentTime: 60 };
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<Probe player={player} source="a.mp4" reported={false} />); });
    act(() => { jest.advanceTimersByTime(250); });
    // A live's jump to its latest moment is no playing.
    player.currentTime = 90;
    act(() => { jest.advanceTimersByTime(250); });
    expect(drawn).toBe(false);
    play(player, 2.5);
    expect(drawn).toBe(true);
    act(() => { tree.update(<Probe player={player} source="b.mp4" reported={false} />); });
    expect(drawn).toBe(false);
    // Sound without a picture never uncovers a black player.
    player.videoTrack = null;
    play(player, 5);
    expect(drawn).toBe(false);
    act(() => { tree.unmount(); });
  });
});
