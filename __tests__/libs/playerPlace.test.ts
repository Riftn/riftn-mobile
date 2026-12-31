import { placeOf, tellPlace, toldPlace } from '../../libs/playerPlace';

const player = (status: string, at: number) => {
  const asked = jest.fn(() => at);
  return { asked, player: Object.defineProperty({ status }, 'currentTime', { get: asked }) as any };
};

describe('where a clip is', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('does not ask a player with nothing loaded', () => {
    const idle = player('idle', 4);
    expect(placeOf(idle.player)).toBe(0);
    expect(idle.asked).not.toHaveBeenCalled();
    expect(placeOf(player('readyToPlay', 4).player)).toBe(4);
  });

  it('trusts a fresh tick and asks when the ticks stop', () => {
    const clip = player('readyToPlay', 9);
    tellPlace(clip.player, 3);
    expect(toldPlace(clip.player)).toBe(3);
    expect(clip.asked).not.toHaveBeenCalled();
    jest.advanceTimersByTime(2000);
    expect(toldPlace(clip.player)).toBe(9);
  });
});
