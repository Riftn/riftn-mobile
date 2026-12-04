import { act, renderHook } from '@testing-library/react-native';
import { useShortFrameWatch } from '../../hooks/useShortFrameWatch';

describe('iPhone Short frame watch', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });

  const setup = () => {
    const sampleShortFrameAsync = jest.fn().mockResolvedValue(null);
    const player = { playing: true, currentTime: 0, status: 'readyToPlay', sampleShortFrameAsync };
    const onFreeze = jest.fn();
    let focused = true;
    const hook = renderHook(() => useShortFrameWatch(player as any, true, { wanted: () => focused, onFreeze }));
    const step = async (fresh: boolean | null, seconds = 1) => {
      player.currentTime += seconds;
      sampleShortFrameAsync.mockResolvedValue(fresh);
      await act(async () => { jest.advanceTimersByTime(1000); });
    };
    return { step, onFreeze, sampleShortFrameAsync, hook, blur: () => { focused = false; } };
  };

  it('requires an established video output, reattaches once and bounds the reload', async () => {
    const { step, onFreeze, hook, sampleShortFrameAsync } = setup();
    for (let i = 0; i < 6; i++) await step(false);
    expect(onFreeze).not.toHaveBeenCalled();
    await step(true);
    for (let i = 0; i < 7; i++) await step(false);
    expect(onFreeze.mock.calls).toEqual([[false], [true]]);
    hook.unmount();
    expect(sampleShortFrameAsync).toHaveBeenLastCalledWith(false);
  });

  it('resets on a seek, pause, fresh frame, or loss of focus', async () => {
    const { step, onFreeze, blur } = setup();
    await step(true);
    for (const delta of [0, 8, -2]) {
      await step(false);
      await step(false);
      await step(false, delta);
    }
    await step(true);
    await step(false);
    blur();
    for (let i = 0; i < 5; i++) await step(false);
    expect(onFreeze).not.toHaveBeenCalled();
  });

  it('does not start a timer on older app builds', () => {
    const before = jest.getTimerCount();
    renderHook(() => useShortFrameWatch({} as any, true, { wanted: () => true, onFreeze: jest.fn() }));
    expect(jest.getTimerCount()).toBe(before);
  });
});
