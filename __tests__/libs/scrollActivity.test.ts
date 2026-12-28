import { readFileSync } from "fs";
import { resolve } from "path";
import {
  __resetScrollActivityForTests,
  captureScrollStopTouch,
  isAmbientHeld,
  LIST_QUIET_MS,
  subscribeAmbientHold,
  isFeedGliding,
  isFeedScrolling,
  setFeedScrolling,
  STOP_TAP_GRACE_MS,
  subscribeFeedScrollStart,
  subscribeFeedSettled,
} from "../../libs/scrollActivity";

describe("feed scroll activity", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetScrollActivityForTests();
  });
  afterEach(() => jest.useRealTimers());

  it("holds decorations across overlapping panels, feeds and a quick second flick", () => {
    const panel = Symbol();
    const changes: boolean[] = [];
    const off = subscribeAmbientHold(() => changes.push(isAmbientHeld()));
    setFeedScrolling(true, panel, true);
    expect(isFeedScrolling()).toBe(false);
    setFeedScrolling(true);
    setFeedScrolling(false, panel, true);
    jest.advanceTimersByTime(500);
    setFeedScrolling(false);
    jest.advanceTimersByTime(LIST_QUIET_MS - 1);
    setFeedScrolling(true);
    setFeedScrolling(false);
    jest.advanceTimersByTime(LIST_QUIET_MS - 1);
    expect(changes).toEqual([true]);
    jest.advanceTimersByTime(1);
    expect(changes).toEqual([true, false]);
    off();
  });

  it("resumes late mounts and cancels work for the last unmounted loop", () => {
    setFeedScrolling(true);
    const first = jest.fn();
    const off = subscribeAmbientHold(first);
    expect(isAmbientHeld()).toBe(true);
    off();
    setFeedScrolling(false);
    const next = jest.fn();
    const stop = subscribeAmbientHold(next);
    expect(isAmbientHeld()).toBe(true);
    jest.advanceTimersByTime(LIST_QUIET_MS);
    expect(first).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(isAmbientHeld()).toBe(false);
    stop();
  });

  it("notifies once on settle, not on begin", () => {
    const fn = jest.fn();
    subscribeFeedSettled(fn);
    setFeedScrolling(true);
    expect(isFeedScrolling()).toBe(true);
    expect(fn).not.toHaveBeenCalled();
    setFeedScrolling(false);
    setFeedScrolling(false);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(isFeedScrolling()).toBe(false);
  });

  it("a touch on a gliding feed only stops it; a resting feed lets taps through", () => {
    expect(captureScrollStopTouch()).toBe(false);
    setFeedScrolling(true);
    expect(captureScrollStopTouch()).toBe(true);
    const settled = Date.now();
    setFeedScrolling(false);
    // The stop can reach JS a frame before the touch that caused it.
    expect(isFeedGliding(settled + 40)).toBe(true);
    expect(isFeedGliding(settled + STOP_TAP_GRACE_MS + 1)).toBe(false);
  });

  it("does not time out a finger still dragging after four seconds", () => {
    setFeedScrolling(true);
    jest.advanceTimersByTime(4000);
    expect(isFeedScrolling()).toBe(true);
    setFeedScrolling(false);
    jest.advanceTimersByTime(STOP_TAP_GRACE_MS + 1);
    expect(isFeedGliding()).toBe(false);
  });

  it("notifies start once per rest-to-moving transition", () => {
    const fn = jest.fn();
    subscribeFeedScrollStart(fn);
    setFeedScrolling(true);
    setFeedScrolling(true);
    expect(fn).toHaveBeenCalledTimes(1);
    setFeedScrolling(false);
    setFeedScrolling(true);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("settles only when the last owner releases its list", () => {
    const fn = jest.fn();
    subscribeFeedSettled(fn);
    const a = Symbol(), b = Symbol();
    setFeedScrolling(true, a);
    setFeedScrolling(true, b);
    setFeedScrolling(false, a);
    setFeedScrolling(false, a);
    expect(isFeedScrolling()).toBe(true);
    expect(fn).not.toHaveBeenCalled();
    setFeedScrolling(false, b);
    expect(isFeedScrolling()).toBe(false);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("feed rows never wait for the scroll to settle", () => {
  const icon = readFileSync(resolve(__dirname, "../../components/ui/Icon.tsx"), "utf8");
  const card = readFileSync(resolve(__dirname, "../../components/Home/FeedCard.tsx"), "utf8");
  const header = readFileSync(resolve(__dirname, "../../components/Home/FeedCardHeader.tsx"), "utf8");
  const feed = readFileSync(resolve(__dirname, "../../components/Home/InfiniteVideoFeed.tsx"), "utf8");

  it("draws icons, the action row and header buttons at once", () => {
    expect(icon).not.toMatch(/useReadyAfterScroll|scrollActivity/);
    expect(card).not.toMatch(/DeferredBlock/);
    expect(header).not.toMatch(/DeferredBlock/);
  });

  it("is armed by the feed's drag and momentum and released by settle", () => {
    expect(feed).toContain('useFeedScrollLifecycle(');
    expect(feed).toContain('momentumBegin: handleMomentumScrollBegin');
    expect(feed).toContain('momentumEnd: handleMomentumScrollEnd');
  });
});

it("holds app-wide work through overlapping panels without changing feed tap capture", () => {
  __resetScrollActivityForTests();
  const { subscribeListsIdle, subscribeListsMoving } = require("../../libs/scrollActivity");
  const moving = jest.fn(), idle = jest.fn();
  const offStart = subscribeListsMoving(moving), offStop = subscribeListsIdle(idle);
  const panel = Symbol("menu");
  setFeedScrolling(true, panel, true);
  expect(captureScrollStopTouch()).toBe(false);
  setFeedScrolling(true);
  setFeedScrolling(false);
  expect(moving).toHaveBeenCalledTimes(1);
  expect(idle).not.toHaveBeenCalled();
  setFeedScrolling(false, panel, true);
  expect(idle).toHaveBeenCalledTimes(1);
  offStart();
  offStop();
});

describe('feedTooFastToTap', () => {
  const sa = require('../../libs/scrollActivity');
  beforeEach(() => sa.__resetScrollActivityForTests());

  it('lets a tap through once the feed has slowed to a crawl', () => {
    let speed = 1200;
    sa.registerFeedSpeedProbe(() => speed);
    sa.setFeedScrolling(true);
    expect(sa.feedTooFastToTap()).toBe(true);
    speed = 120;
    // Still "scrolling" until the list reports the glide over, but slow enough.
    expect(sa.isFeedScrolling()).toBe(true);
    expect(sa.feedTooFastToTap()).toBe(false);
  });

  it('still reads a tap that just stopped a fast feed as a stop', () => {
    sa.registerFeedSpeedProbe(() => 0);
    sa.noteFeedStopped(900);
    expect(sa.feedTooFastToTap()).toBe(true);
    expect(sa.feedTooFastToTap(Date.now() + 1000)).toBe(false);
  });

  it('falls back to the glide state where no list can tell its speed', () => {
    expect(sa.feedTooFastToTap()).toBe(false);
    sa.setFeedScrolling(true);
    expect(sa.feedTooFastToTap()).toBe(true);
  });
});
