jest.mock("../../libs/deeplink.events", () => ({ closeProfileSheetForLink: jest.fn() }));

import { closeProfileSheetForLink } from "../../libs/deeplink.events";
import {
  CLEAR_WAIT_MS,
  clearForNavigationThen,
  closeOverlaysThen,
  registerNavigationOverlay,
  viewersOnTop,
} from "../../libs/clear-for-navigation";

const appStack = (routes: { name: string; params?: any }[]) => ({
  type: "stack",
  key: "root",
  index: 0,
  routes: [{ name: "App", state: { type: "stack", key: "app", index: routes.length - 1, routes } }],
});

describe("clear before a notification tap navigates", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (closeProfileSheetForLink as jest.Mock).mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it("finds the photo viewer on top of the app stack", () => {
    expect(viewersOnTop(appStack([{ name: "Root" }, { name: "Search" }, { name: "ImageViewer" }]) as any))
      .toEqual({ key: "app", count: 1 });
    expect(viewersOnTop(appStack([{ name: "Root" }, { name: "ShortsViewer" }, { name: "ImageViewer" }]) as any))
      .toEqual({ key: "app", count: 2 });
    expect(viewersOnTop(appStack([{ name: "Root" }, { name: "FeedDetail", params: { overDrawer: true } }]) as any))
      .toEqual({ key: "app", count: 1 });
  });

  it("leaves pages and the composer alone", () => {
    expect(viewersOnTop(appStack([{ name: "Root" }, { name: "Search" }]) as any)).toBeNull();
    expect(viewersOnTop(appStack([{ name: "Root" }, { name: "Upload" }]) as any)).toBeNull();
    expect(viewersOnTop(appStack([{ name: "Root" }, { name: "FeedDetail" }]) as any)).toBeNull();
  });

  it("navigates at once when nothing is open", () => {
    const run = jest.fn();
    const dispatch = jest.fn();
    clearForNavigationThen({ getRootState: () => appStack([{ name: "Root" }, { name: "Search" }]), dispatch }, run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(dispatch).not.toHaveBeenCalled();
    expect(closeProfileSheetForLink).toHaveBeenCalledTimes(1);
  });

  it("pops the viewer, then navigates once it has gone", () => {
    const run = jest.fn();
    const dispatch = jest.fn();
    clearForNavigationThen({ getRootState: () => appStack([{ name: "Root" }, { name: "ImageViewer" }]), dispatch }, run);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "POP", payload: { count: 1 }, target: "app" }));
    expect(run).not.toHaveBeenCalled();
    jest.advanceTimersByTime(CLEAR_WAIT_MS);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("closes an open overlay (photo from a comment, Saved messages) first", () => {
    const close = jest.fn();
    const unregister = registerNavigationOverlay(close);
    const run = jest.fn();
    clearForNavigationThen({ getRootState: () => appStack([{ name: "Root" }]), dispatch: jest.fn() }, run);
    expect(close).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
    jest.advanceTimersByTime(CLEAR_WAIT_MS);
    expect(run).toHaveBeenCalledTimes(1);
    unregister();
    const again = jest.fn();
    clearForNavigationThen({ getRootState: () => appStack([{ name: "Root" }]), dispatch: jest.fn() }, again);
    expect(again).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("clear before a link from another app opens its page", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("closes an open photo first, then opens the page", () => {
    const run = jest.fn();
    let off = () => {};
    const close = jest.fn(() => off());
    off = registerNavigationOverlay(close);
    closeOverlaysThen(run);
    expect(close).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
    jest.advanceTimersByTime(CLEAR_WAIT_MS);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("opens the page at once when nothing is over it", () => {
    const run = jest.fn();
    closeOverlaysThen(run);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
