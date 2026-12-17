import { createPlaybackRecovery, playbackSourceIdentity } from '../../libs/playback-recovery';

describe('bounded playback recovery', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });
  const setup = () => {
    const options = { allowed: jest.fn(() => true), play: jest.fn((_reload: boolean, _allowed: () => boolean) => Promise.resolve()), pause: jest.fn(), changed: jest.fn(), report: jest.fn() };
    return { options, recovery: createPlaybackRecovery(options) };
  };
  it('shortens only a rebuffer after progress and cancels on pause', () => {
    const { options } = setup();
    const recovery = createPlaybackRecovery({ ...options, rebufferTimeoutMs: 5000 });
    recovery.start();
    jest.advanceTimersByTime(6000);
    expect(options.play).toHaveBeenCalledTimes(1);
    recovery.progress();
    recovery.waiting();
    jest.advanceTimersByTime(5000);
    expect(options.play).toHaveBeenCalledTimes(2);
    recovery.progress();
    recovery.waiting();
    recovery.stop();
    jest.advanceTimersByTime(5000);
    expect(options.play).toHaveBeenCalledTimes(2);
  });
  it('reloads once if a play request never produces a frame, then offers retry', async () => {
    const { options, recovery } = setup();
    recovery.start();
    await Promise.resolve();
    jest.advanceTimersByTime(10_000);
    expect(options.play.mock.calls.map(call => call[0])).toEqual([false, true]);
    await Promise.resolve();
    jest.advanceTimersByTime(10_000);
    expect(recovery.phase).toBe('failed');
    expect(options.pause).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(60_000);
    expect(options.play).toHaveBeenCalledTimes(2);
    recovery.start();
    expect(options.play).toHaveBeenCalledTimes(3);
    expect(options.play.mock.calls[2][0]).toBe(true);
  });
  it('waits for the network while offline instead of failing, then carries on', async () => {
    let offline = false;
    const options = { allowed: jest.fn(() => true), play: jest.fn((_reload: boolean, _allowed: () => boolean) => Promise.resolve()), pause: jest.fn(), changed: jest.fn(), report: jest.fn(), offline: () => offline };
    const recovery = createPlaybackRecovery(options);
    recovery.start();
    await Promise.resolve();
    recovery.progress();
    offline = true;
    recovery.waiting();
    jest.advanceTimersByTime(60_000);
    recovery.fail('source-error');
    expect(recovery.phase).toBe('loading');
    expect(options.pause).not.toHaveBeenCalled();
    expect(options.play).toHaveBeenCalledTimes(1);
    offline = false;
    expect(recovery.online()).toBe(true);
    expect(options.play).toHaveBeenCalledTimes(2);
    expect(options.play.mock.calls[1][0]).toBe(true);
    expect(recovery.online()).toBe(false);
  });
  it('spaces a live\'s reloads out so a short dropout does not spend them all at once', async () => {
    const options = { allowed: jest.fn(() => true), play: jest.fn((_reload: boolean, _allowed: () => boolean) => Promise.resolve()), pause: jest.fn(), changed: jest.fn(), report: jest.fn(), maxRetries: 3, retryDelayMs: (n: number) => 1000 * n };
    const recovery = createPlaybackRecovery(options);
    recovery.start();
    await Promise.resolve();
    recovery.fail('source-error');
    recovery.fail('source-error');
    expect(recovery.phase).toBe('retrying');
    expect(options.play).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1000);
    expect(options.play).toHaveBeenCalledTimes(2);
    await Promise.resolve();
    recovery.fail('source-error');
    jest.advanceTimersByTime(1999);
    expect(options.play).toHaveBeenCalledTimes(2);
    jest.advanceTimersByTime(1);
    expect(options.play).toHaveBeenCalledTimes(3);
    await Promise.resolve();
    recovery.progress();
    expect(recovery.phase).toBe('playing');
    recovery.fail('source-error');
    recovery.stop();
    jest.advanceTimersByTime(10_000);
    expect(options.play).toHaveBeenCalledTimes(3);
    expect(options.pause).not.toHaveBeenCalled();
  });
  it('ignores duplicate ready events during backoff and defers a pending retry if the network drops', async () => {
    let offline = false;
    const play = jest.fn(async () => {});
    const recovery = createPlaybackRecovery({
      allowed: () => true, play, pause: jest.fn(), changed: jest.fn(), report: jest.fn(),
      offline: () => offline, retryDelayMs: () => 1000,
    });
    recovery.start();
    await Promise.resolve();
    recovery.fail();
    recovery.start();
    offline = true;
    jest.advanceTimersByTime(1000);
    expect(play).toHaveBeenCalledTimes(1);
    expect(recovery.waitingForNetwork).toBe(true);
    offline = false;
    expect(recovery.online()).toBe(true);
    expect(play).toHaveBeenCalledTimes(2);
    recovery.stop();
  });

  it('recovers a source error and reports the outcome without resetting the budget', async () => {
    const { options, recovery } = setup();
    recovery.start();
    recovery.fail('http-401');
    recovery.fail('duplicate-detach-error');
    expect(options.play).toHaveBeenCalledTimes(2);
    await Promise.resolve();
    recovery.progress();
    expect(recovery.phase).toBe('playing');
    expect(options.report).toHaveBeenCalledWith('recovered', expect.objectContaining({ retries: 1 }));
    recovery.waiting();
    jest.advanceTimersByTime(10_000);
    expect(recovery.phase).toBe('failed');
    expect(options.play).toHaveBeenCalledTimes(2);
  });
  it('invalidates an asynchronous retry on pause or navigation away', () => {
    const { options, recovery } = setup();
    recovery.start();
    recovery.fail();
    const allowed = options.play.mock.calls[1][1];
    expect(allowed()).toBe(true);
    recovery.stop();
    expect(allowed()).toBe(false);
    jest.advanceTimersByTime(60_000);
    expect(options.play).toHaveBeenCalledTimes(2);
    expect(recovery.phase).toBe('idle');
  });
  it('does not reload an offscreen or gated player', () => {
    const { options, recovery } = setup();
    recovery.start();
    options.allowed.mockReturnValue(false);
    jest.advanceTimersByTime(10_000);
    expect(options.play).toHaveBeenCalledTimes(1);
    expect(recovery.phase).toBe('idle');
  });
  it('turns autoplay denial into a tap, without a network retry', async () => {
    const { options, recovery } = setup();
    options.play.mockRejectedValue({ name: 'NotAllowedError' });
    recovery.start();
    await Promise.resolve();
    expect(recovery.phase).toBe('blocked');
    jest.advanceTimersByTime(60_000);
    expect(options.play).toHaveBeenCalledTimes(1);
  });
  it('does not time out a playing video or keep timers after stopping', () => {
    const { options, recovery } = setup();
    recovery.start();
    recovery.progress();
    jest.advanceTimersByTime(60_000);
    expect(options.play).toHaveBeenCalledTimes(1);
    recovery.waiting();
    recovery.stop();
    expect(jest.getTimerCount()).toBe(0);
  });
  it('removes signatures and credentials from diagnostics', () => {
    expect(playbackSourceIdentity('https://name:secret@cdn.test/42.mp4?token=secret#x')).toBe('https://cdn.test/42.mp4');
  });
});

describe('live playback recovery', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });
  const setup = () => {
    const options = {
      allowed: jest.fn(() => true),
      play: jest.fn((_reload: boolean, _allowed: () => boolean) => Promise.resolve()),
      pause: jest.fn(), changed: jest.fn(), report: jest.fn(),
      maxRetries: 4, resetRetriesOnProgress: true,
    };
    return { options, recovery: createPlaybackRecovery(options) };
  };

  it('keeps reloading a long live through stall after stall', async () => {
    const { options, recovery } = setup();
    recovery.start();
    recovery.progress();
    // Six separate stalls, each well after the picture came back.
    for (let i = 0; i < 6; i++) {
      jest.advanceTimersByTime(60_000);
      recovery.waiting();
      jest.advanceTimersByTime(10_000);
      expect(recovery.phase).toBe('retrying');
      await Promise.resolve();
      recovery.progress();
      jest.advanceTimersByTime(15_000);
      recovery.progress();
    }
    expect(recovery.phase).toBe('playing');
    expect(options.play.mock.calls.filter(call => call[0])).toHaveLength(6);
    expect(options.pause).not.toHaveBeenCalled();
  });

  it('gives up on a live that never plays for long after a reload', async () => {
    const { options, recovery } = setup();
    recovery.start();
    for (let i = 0; i < 5; i++) {
      jest.advanceTimersByTime(10_000);
      await Promise.resolve();
      // A moment of picture, then stuck again: not enough to earn the budget back.
      recovery.progress();
      recovery.waiting();
    }
    expect(recovery.phase).toBe('failed');
    expect(options.play.mock.calls.filter(call => call[0])).toHaveLength(4);
    expect(options.pause).toHaveBeenCalledTimes(1);
  });
});
