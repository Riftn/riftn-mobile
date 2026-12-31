import { homePostsLeft, replayKeepsSec, replayRoom } from '../../libs/replay-room';

const GB = 1024 ** 3;

describe('what a replay still holds', () => {
  it('never less than two hours, never more than four', () => {
    expect(replayKeepsSec(0)).toBe(7200);
    expect(replayKeepsSec(GB)).toBe(7200);
    expect(replayKeepsSec(100 * GB)).toBe(14400);
  });
  it('counts with the real size of the live once it is known', () => {
    expect(replayKeepsSec(5 * GB, 4000)).toBe(Math.floor((5 * GB) / 500_000));
  });
  it('speaks up a quarter of an hour ahead', () => {
    expect(replayRoom(0, 7200)).toEqual({ state: 'ok' });
    expect(replayRoom(7200 - 600, 7200)).toEqual({ state: 'soon', minutes: 10 });
    expect(replayRoom(7200, 7200)).toEqual({ state: 'full' });
  });
});

it('warns about Home posts under a fifth, and with one a day only once it is used', () => {
  expect(homePostsLeft(1, 1)).toBe('plenty');
  expect(homePostsLeft(0, 1)).toBe('none');
  expect(homePostsLeft(1, 10)).toBe('low');
  expect(homePostsLeft(2, 10)).toBe('plenty');
});
