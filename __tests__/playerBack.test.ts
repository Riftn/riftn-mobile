import { handlePlayerBack } from '../lib/playerBack';

describe('remote Back in the player', () => {
  function navigation(canGoBack = true) {
    return { isFocused: () => true, canGoBack: () => canGoBack, goBack: jest.fn(), reset: jest.fn() };
  }

  const failed = { exhausted: true, commentsOpen: false, tipping: false };

  it.each([failed, { ...failed, commentsOpen: true }, { ...failed, tipping: true }])(
    'returns to the previous screen on the first Back after failure %j',
    (state) => {
      const nav = navigation();
      const close = jest.fn();
      expect(handlePlayerBack(nav, state, close)).toBe(true);
      expect(nav.goBack).toHaveBeenCalledTimes(1);
      expect(nav.reset).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
    },
  );

  it('returns to Browse if the failed player has no previous route', () => {
    const nav = navigation(false);
    expect(handlePlayerBack(nav, failed, jest.fn())).toBe(true);
    expect(nav.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Browse' }] });
    expect(nav.goBack).not.toHaveBeenCalled();
  });

  it('handles two player visits without taking Back from the screen underneath', () => {
    const nav = navigation();
    const playing = { ...failed, exhausted: false };
    for (const state of [playing, failed]) {
      nav.isFocused = () => true;
      expect(handlePlayerBack(nav, state, jest.fn())).toBe(true);
      nav.isFocused = () => false;
      expect(handlePlayerBack(nav, state, jest.fn())).toBe(false);
    }
    expect(nav.goBack).toHaveBeenCalledTimes(2);
    expect(nav.reset).not.toHaveBeenCalled();
  });

  it('respects visible panels and ignores Back when covered', () => {
    const nav = navigation();
    const playing = { ...failed, exhausted: false };
    const close = jest.fn();
    expect(handlePlayerBack(nav, { ...playing, commentsOpen: true }, close)).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
    expect(handlePlayerBack(nav, { ...playing, tipping: true }, close)).toBe(false);
    expect(handlePlayerBack({ ...nav, isFocused: () => false }, failed, close)).toBe(false);
    expect(nav.goBack).not.toHaveBeenCalled();
  });
});
