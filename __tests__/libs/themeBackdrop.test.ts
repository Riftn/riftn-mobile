import { coverThemeBackdrop, isBackdropOnScreen, holdThemeBackdrop, isThemeBackdropVisible, setThemeBackdropVisible, subscribeThemeBackdrop } from "../../libs/themeBackdrop";

describe("theme backdrop hold", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("pauses on a drag and lapses on its own, extended by each new drag", () => {
    setThemeBackdropVisible(true);
    const fn = jest.fn();
    const off = subscribeThemeBackdrop(fn);
    holdThemeBackdrop();
    expect(isThemeBackdropVisible()).toBe(false);
    expect(isBackdropOnScreen()).toBe(true);
    jest.advanceTimersByTime(1000);
    holdThemeBackdrop();
    jest.advanceTimersByTime(1000);
    expect(isThemeBackdropVisible()).toBe(false);
    jest.advanceTimersByTime(600);
    expect(isThemeBackdropVisible()).toBe(true);
    expect(fn).toHaveBeenCalledTimes(2);
    off();
  });

  it("keeps a longer hold when a shorter one (a page transition) comes in", () => {
    setThemeBackdropVisible(true);
    jest.advanceTimersByTime(5000);
    expect(isThemeBackdropVisible()).toBe(true);
    holdThemeBackdrop();
    jest.advanceTimersByTime(200);
    holdThemeBackdrop(600);
    jest.advanceTimersByTime(900);
    expect(isThemeBackdropVisible()).toBe(false);
    jest.advanceTimersByTime(500);
    expect(isThemeBackdropVisible()).toBe(true);
    holdThemeBackdrop(600);
    expect(isThemeBackdropVisible()).toBe(false);
    jest.advanceTimersByTime(650);
    expect(isThemeBackdropVisible()).toBe(true);
  });
});

it("stays paused behind an opaque screen until the last one leaves", () => {
  setThemeBackdropVisible(true);
  const first = coverThemeBackdrop();
  const second = coverThemeBackdrop();
  first();
  first();
  expect(isThemeBackdropVisible()).toBe(false);
  second();
  expect(isThemeBackdropVisible()).toBe(true);
});
