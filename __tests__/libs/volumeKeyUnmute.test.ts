import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { useLiveVolumeUp, useVolumeUpUnmute } from '../../libs/volumeKeyUnmute';
import { visualActivity } from '../../libs/visualActivity';
import { setMutedState } from '../../libs/videoMutedState';
import { getVolume, setVolume } from '../../libs/video-preferences';
import { addVolumeKeyListener } from '../../modules/media-bridge';

jest.mock('../../libs/videoMutedState', () => ({ setMutedState: jest.fn() }));
jest.mock('../../libs/video-preferences', () => ({ getVolume: jest.fn(), setVolume: jest.fn() }));
jest.mock('../../modules/media-bridge', () => ({ addVolumeKeyListener: jest.fn() }));
jest.mock('expo-modules-core', () => ({ requireOptionalNativeModule: jest.fn() }));

it('trusts only an explicit hardware flag from the native bridge', () => {
  const bridge = jest.requireActual<typeof import('../../modules/media-bridge')>('../../modules/media-bridge');
  const native = jest.fn();
  const remove = jest.fn();
  native.mockReturnValue({ remove });
  jest.requireMock('expo-modules-core').requireOptionalNativeModule.mockReturnValue({ addListener: native });
  const listener = jest.fn();
  const stop = bridge.addVolumeKeyListener(listener);
  const [name, emit] = native.mock.calls[0];
  expect(name).toBe('onVolumeKey');
  emit({ direction: 'up' });
  emit({ direction: 'up', hardwareKey: 'true' });
  emit({ direction: 'up', hardwareKey: true });
  emit({ direction: 'down' });
  emit({ direction: 'other', hardwareKey: true });
  expect(listener.mock.calls).toEqual([['up', false], ['up', false], ['up', true], ['down', false]]);
  stop();
  expect(remove).toHaveBeenCalledTimes(1);
});

afterEach(() => {
  visualActivity.setStoryViewerOpen(false);
  jest.clearAllMocks();
});

it('leaves background volume and mute preferences alone while a Moment is open', () => {
  let onVolumeChange: Parameters<typeof addVolumeKeyListener>[0] = () => {};
  jest.mocked(addVolumeKeyListener).mockImplementation(listener => {
    onVolumeChange = listener;
    return () => {};
  });
  jest.mocked(getVolume).mockReturnValue(0);
  const unmute = jest.fn();
  const { unmount } = renderHook(() => useVolumeUpUnmute(unmute));

  act(() => visualActivity.setStoryViewerOpen(true));
  expect(visualActivity.isFeedPlaybackAllowed()).toBe(false);
  act(() => onVolumeChange('up'));
  expect(setMutedState).not.toHaveBeenCalled();
  expect(setVolume).not.toHaveBeenCalled();
  expect(unmute).not.toHaveBeenCalled();

  act(() => visualActivity.setStoryViewerOpen(false));
  expect(visualActivity.isFeedPlaybackAllowed()).toBe(true);
  act(() => onVolumeChange('up'));
  expect(setMutedState).toHaveBeenCalledWith(false);
  expect(setVolume).toHaveBeenCalledWith(0.8);
  expect(unmute).toHaveBeenCalledTimes(1);
  unmount();
});

describe('foreground live playback', () => {
  let send: Parameters<typeof addVolumeKeyListener>[0];
  const platform = Platform.OS;
  beforeEach(() => {
    Platform.OS = 'android';
    jest.mocked(addVolumeKeyListener).mockImplementation(listener => {
      send = listener;
      return jest.fn();
    });
  });
  afterEach(() => {
    Platform.OS = platform;
  });

  it('accepts only direct Android up presses and keeps the feed and preferences untouched', () => {
    const feed = jest.fn();
    const { result, unmount } = renderHook(() => {
      useVolumeUpUnmute(feed);
      return useLiveVolumeUp(true, true, () => true);
    });
    expect(addVolumeKeyListener).toHaveBeenCalledTimes(1);
    act(() => send('down', true));
    act(() => send('up', false)); // volume observer, including route changes
    act(() => send('up')); // older binary
    expect(result.current.audible).toBe(false);
    Platform.OS = 'ios';
    act(() => send('up', true));
    expect(result.current.audible).toBe(false);
    Platform.OS = 'android';
    act(() => send('up', true));
    expect(result.current.audible).toBe(true);
    act(() => send('up', true));
    expect(result.current.audible).toBe(true);
    act(() => result.current.clear());
    expect(result.current.audible).toBe(false);
    expect(feed).not.toHaveBeenCalled();
    expect(setMutedState).not.toHaveBeenCalled();
    expect(setVolume).not.toHaveBeenCalled();
    unmount();
  });

  it('requires one eligible playing viewer and clears sound on loss of focus', () => {
    const initialProps = { focused: true, eligible: true, playing: false };
    const { result, rerender, unmount } = renderHook(
      ({ focused, eligible, playing }: typeof initialProps) => useLiveVolumeUp(focused, eligible, () => playing),
      { initialProps },
    );
    act(() => send('up', true));
    expect(result.current.audible).toBe(false);
    rerender({ focused: true, eligible: false, playing: true });
    act(() => send('up', true));
    expect(result.current.audible).toBe(false);
    rerender({ focused: true, eligible: true, playing: true });
    const second = renderHook(() => useLiveVolumeUp(true, true, () => true));
    act(() => send('up', true));
    expect(result.current.audible).toBe(false);
    expect(second.result.current.audible).toBe(false);
    second.unmount();
    act(() => send('up', true));
    expect(result.current.audible).toBe(true);
    rerender({ focused: false, eligible: true, playing: true });
    rerender({ focused: true, eligible: true, playing: true });
    expect(result.current.audible).toBe(false);
    unmount();
  });

  it('blocks and clears temporary playback during publishing, Moments, calls and backgrounding', () => {
    const { result, unmount } = renderHook(() => useLiveVolumeUp(true, true, () => true));
    const up = () => act(() => send('up', true));
    up();
    expect(result.current.audible).toBe(true);
    let release!: () => void;
    act(() => { release = visualActivity.holdLivePublisher(); });
    up();
    expect(result.current.audible).toBe(false);
    act(release);
    act(() => visualActivity.setStoryViewerOpen(true));
    up();
    expect(result.current.audible).toBe(false);
    act(() => visualActivity.setStoryViewerOpen(false));
    act(() => visualActivity.setCall(true, false));
    up();
    expect(result.current.audible).toBe(false);
    act(() => visualActivity.setForeground(false));
    act(() => visualActivity.setCall(false, false));
    up();
    expect(result.current.audible).toBe(false);
    expect(setMutedState).not.toHaveBeenCalled();
    expect(setVolume).not.toHaveBeenCalled();
    unmount();
    visualActivity.setForeground(true);
  });
});
