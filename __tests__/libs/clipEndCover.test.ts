import { clipEndCover, END_COVER_S } from '../../libs/clipEndCover';

const clip = (over = {}) => ({ currentTime: 0, duration: 10, playing: true, loop: false, playbackRate: 1, ...over });

describe('the cover at the end of a clip', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('comes back just before the file runs out', () => {
    const player = clip({ currentTime: 9.4 });
    const cover = jest.fn();
    clipEndCover(player, cover, () => true).tick(9.4);
    jest.advanceTimersByTime(250);
    expect(cover).not.toHaveBeenCalled();
    player.currentTime = 10 - END_COVER_S;
    jest.advanceTimersByTime(100);
    expect(cover).toHaveBeenCalledWith(true);
  });

  it('trusts the player over a tick that arrives late', () => {
    const cover = jest.fn();
    clipEndCover(clip({ currentTime: 9.8 }), cover, () => true).tick(9.2);
    jest.advanceTimersByTime(0);
    expect(cover).toHaveBeenCalledWith(true);
  });

  it.each([['paused', { playing: false }], ['looping', { loop: true }]])('stays away from a %s clip', (_, over) => {
    const cover = jest.fn();
    clipEndCover(clip({ currentTime: 9.8, ...over }), cover, () => true).tick(9.8);
    jest.advanceTimersByTime(1000);
    expect(cover).not.toHaveBeenCalled();
  });

  it('leaves once the clip is under way again, not on its first moment', () => {
    const player = clip();
    const cover = jest.fn();
    const end = clipEndCover(player, cover, () => true);
    end.tick(0);
    expect(cover).not.toHaveBeenCalled();
    player.currentTime = 0.3;
    end.tick(0.3);
    expect(cover).toHaveBeenCalledWith(false);
  });

  it('says nothing after it is stopped', () => {
    const cover = jest.fn();
    const end = clipEndCover(clip({ currentTime: 9.8 }), cover, () => true);
    end.tick(9.8);
    end.stop();
    jest.advanceTimersByTime(1000);
    expect(cover).not.toHaveBeenCalled();
  });

  it('never asks the player for its place away from the end', () => {
    const asked = jest.fn(() => 5);
    const player = Object.defineProperty(clip(), 'currentTime', { get: asked });
    const end = clipEndCover(player, jest.fn(), () => true);
    for (let at = 0; at <= 7.5; at += 0.5) end.tick(at);
    expect(asked).not.toHaveBeenCalled();
    end.tick(8);
    expect(asked).toHaveBeenCalledTimes(1);
  });
});
