
import { breakFollowRun, noteFollow, openFollowAllOffer, resetFollowAllStreak, snoozeFollowAllOffer, subscribeFollowAllOffer } from '../../libs/follow-all-streak';

describe('follow all streak', () => {
  beforeEach(() => { resetFollowAllStreak(); });

  it('offers after ten follows in a row, once per open', () => {
    const cb = jest.fn();
    const off = subscribeFollowAllOffer(cb);
    for (let i = 1; i <= 9; i++) noteFollow(i * 1000);
    expect(cb).not.toHaveBeenCalled();
    noteFollow(10_000);
    expect(cb).toHaveBeenCalledWith(false);
    for (let i = 11; i <= 30; i++) noteFollow(i * 1000);
    expect(cb).toHaveBeenCalledTimes(1);
    off();
  });

  it('an unfollow or a long gap resets the run', () => {
    const cb = jest.fn();
    const off = subscribeFollowAllOffer(cb);
    for (let i = 1; i <= 9; i++) noteFollow(i * 1000);
    breakFollowRun();
    noteFollow(10_000);
    expect(cb).not.toHaveBeenCalled();
    for (let i = 1; i <= 8; i++) noteFollow(10_000 + i * 1000);
    noteFollow(10_000 + 8000 + 11 * 60 * 1000);
    expect(cb).not.toHaveBeenCalled();
    off();
  });

  it('stays quiet while snoozed, but the button always opens it', () => {
    const cb = jest.fn();
    const off = subscribeFollowAllOffer(cb);
    snoozeFollowAllOffer(60_000);
    for (let i = 0; i < 12; i++) noteFollow();
    expect(cb).not.toHaveBeenCalled();
    openFollowAllOffer();
    expect(cb).toHaveBeenCalledWith(true);
    off();
  });
});
