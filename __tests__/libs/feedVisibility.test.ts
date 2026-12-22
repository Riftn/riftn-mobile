import { createFeedVisibilityStore } from "../../libs/feedVisibility";
import { __resetScrollActivityForTests, setFeedScrolling } from "../../libs/scrollActivity";

describe("Android feed media during motion", () => {
  afterEach(__resetScrollActivityForTests);

  it("releases departing players immediately and only activates the last rows", () => {
    const store = createFeedVisibilityStore(true, true);
    const passing = jest.fn();
    const landing = jest.fn();
    store.subscribe("b", passing);
    store.subscribe("c", landing);
    store.update(new Set(["a", "still"]), "a");
    setFeedScrolling(true);
    store.update(new Set(["b", "still"]), "b");
    expect(store.isVisible("a")).toBe(false);
    expect(store.isAutoplay("a")).toBe(false);
    expect(store.isVisible("still")).toBe(true);
    store.update(new Set(["c", "d"]), "c");
    expect(landing).not.toHaveBeenCalled();
    setFeedScrolling(false);
    expect(passing).not.toHaveBeenCalled();
    expect(landing).toHaveBeenCalledTimes(1);
    expect(store.isAutoplay("c")).toBe(true);
    expect(store.isVisible("d")).toBe(true);
    expect(store.isAutoplay("d")).toBe(false);
  });

  it("does not revive a stale player after the list loses focus", () => {
    const store = createFeedVisibilityStore(true, true);
    setFeedScrolling(true);
    store.update(new Set(["old"]), "old");
    store.setLive(false);
    store.update(new Set(["new"]), "new");
    setFeedScrolling(false);
    expect(store.isVisible("new")).toBe(false);
    store.setLive(true);
    expect(store.isAutoplay("old")).toBe(false);
    expect(store.isAutoplay("new")).toBe(true);
  });

  it("keeps ordinary stores live during a swipe", () => {
    setFeedScrolling(true);
    const store = createFeedVisibilityStore();
    store.update(new Set(["a"]), "a");
    expect(store.isAutoplay("a")).toBe(true);
  });
});

describe("createFeedVisibilityStore", () => {
  it("notifies only the rows whose visibility changed", () => {
    const store = createFeedVisibilityStore();
    const calls: string[] = [];
    store.subscribe("a", () => calls.push("a"));
    store.subscribe("b", () => calls.push("b"));
    store.subscribe("c", () => calls.push("c"));

    store.update(new Set(["a", "b"]), null);
    expect(calls.sort()).toEqual(["a", "b"]);

    calls.length = 0;
    // b stays visible, a leaves, c enters: b must not hear about it.
    store.update(new Set(["b", "c"]), null);
    expect(calls.sort()).toEqual(["a", "c"]);
    expect(store.isVisible("a")).toBe(false);
    expect(store.isVisible("b")).toBe(true);
    expect(store.isVisible("c")).toBe(true);
  });

  it("notifies the row losing and the row gaining the autoplay slot", () => {
    const store = createFeedVisibilityStore();
    const calls: string[] = [];
    store.subscribe("a", () => calls.push("a"));
    store.subscribe("b", () => calls.push("b"));

    store.update(new Set(["a", "b"]), "a");
    calls.length = 0;
    store.update(new Set(["a", "b"]), "b");
    expect(calls.sort()).toEqual(["a", "b"]);
    expect(store.isAutoplay("a")).toBe(false);
    expect(store.isAutoplay("b")).toBe(true);
  });

  it("stops notifying after unsubscribe", () => {
    const store = createFeedVisibilityStore();
    const calls: string[] = [];
    const off = store.subscribe("a", () => calls.push("a"));
    off();
    store.update(new Set(["a"]), null);
    expect(calls).toEqual([]);
  });

  // A tab switch used to reach every mounted cell through renderItem. Now it
  // is one flag, and only the rows that were on screen hear it.
  it("going dark reaches only the rows that were visible or autoplaying", () => {
    const store = createFeedVisibilityStore();
    const calls: string[] = [];
    store.subscribe("a", () => calls.push("a"));
    store.subscribe("b", () => calls.push("b"));
    store.subscribe("c", () => calls.push("c"));
    store.update(new Set(["a", "b"]), "a");
    calls.length = 0;

    store.setLive(false);
    expect(calls.sort()).toEqual(["a", "b"]);
    expect(store.isVisible("a")).toBe(false);
    expect(store.isAutoplay("a")).toBe(false);
    expect(store.isVisible("b")).toBe(false);

    calls.length = 0;
    // Same value again is a no-op.
    store.setLive(false);
    expect(calls).toEqual([]);

    // Coming back restores the same rows without a new tick.
    store.setLive(true);
    expect(calls.sort()).toEqual(["a", "b"]);
    expect(store.isVisible("a")).toBe(true);
    expect(store.isAutoplay("a")).toBe(true);
    expect(store.isVisible("c")).toBe(false);
  });

  it("keeps a tick's bookkeeping while dark and applies it on return", () => {
    const store = createFeedVisibilityStore(false);
    const calls: string[] = [];
    store.subscribe("a", () => calls.push("a"));
    store.subscribe("b", () => calls.push("b"));

    store.update(new Set(["a"]), "a");
    // Dark: nobody's answer moved, so nobody is told.
    expect(calls).toEqual([]);
    expect(store.isVisible("a")).toBe(false);

    store.setLive(true);
    expect(calls).toEqual(["a"]);
    expect(store.isVisible("a")).toBe(true);
    expect(store.isAutoplay("a")).toBe(true);
    expect(store.isVisible("b")).toBe(false);
  });
});
