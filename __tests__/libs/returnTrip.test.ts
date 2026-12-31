import { armReturnTrip, endMenuTrip, mayPutPageBack, menuRestoreComing, menuTripTarget, noteNavigationAction, notePageBackCancelled,
  notePageBackHalf, notePageLeaving, onNavigationState, resetReturnTrip, returnTargetKey, returnTripActive, subscribePageEvents, takeMenuRestore, takePeekCancel, type PageEvent } from "../../libs/returnTrip";

const tabs = (index: number) => ({
  type: "tab",
  index,
  routes: [{ key: "home", name: "Home" }, { key: "explore", name: "Explore" }],
});
const app = (routes: any[]) => ({ type: "stack", index: routes.length - 1, routes });
const root = (tabIndex: number) => ({ key: "root", name: "Root", state: tabs(tabIndex) });

describe("returnTrip", () => {
  beforeEach(() => {
    resetReturnTrip();
    onNavigationState(app([root(0)]) as any, 0);
  });

  it("reopens the menu after Back from a page it opened", () => {
    armReturnTrip({ kind: "menu" }, undefined, 0);
    noteNavigationAction("NAVIGATE");
    expect(onNavigationState(app([root(0), { key: "packs", name: "Packs" }]) as any, 10)).toBeNull();
    noteNavigationAction("POP");
    expect(onNavigationState(app([root(0)]) as any, 20)).toEqual({ kind: "menu" });
  });

  it("keeps the menu away when a tapped notification closes the page it opened", () => {
    armReturnTrip({ kind: "menu" }, undefined, 0);
    noteNavigationAction("NAVIGATE");
    onNavigationState(app([root(0), { key: "bell", name: "Notifications" }]) as any, 10);
    endMenuTrip();
    noteNavigationAction("POP");
    expect(onNavigationState(app([root(0)]) as any, 20)).toBeNull();
    expect(menuRestoreComing()).toBe(false);
  });

  it("marks a Back to the menu as a restore, read once", () => {
    armReturnTrip({ kind: "menu" }, undefined, 0);
    noteNavigationAction("NAVIGATE");
    onNavigationState(app([root(0), { key: "packs", name: "Packs" }]) as any, 10);
    expect(returnTripActive()).toBe(true);
    expect(menuRestoreComing()).toBe(false);
    noteNavigationAction("POP");
    onNavigationState(app([root(0)]) as any, 20);
    expect(returnTripActive()).toBe(false);
    expect(menuRestoreComing()).toBe(true);
    expect(takeMenuRestore()).toBe(true);
    expect(takeMenuRestore()).toBe(false);
  });

  it("keeps the trip through a page pushed on top", () => {
    armReturnTrip({ kind: "menu" }, undefined, 0);
    onNavigationState(app([root(0), { key: "packs", name: "Packs" }]) as any, 10);
    noteNavigationAction("NAVIGATE");
    onNavigationState(app([root(0), { key: "packs", name: "Packs" }, { key: "post", name: "Post" }]) as any, 20);
    noteNavigationAction("GO_BACK");
    expect(onNavigationState(app([root(0), { key: "packs", name: "Packs" }]) as any, 30)).toBeNull();
    noteNavigationAction("GO_BACK");
    expect(onNavigationState(app([root(0)]) as any, 40)).toEqual({ kind: "menu" });
  });

  it("drops the trip when the user goes elsewhere", () => {
    armReturnTrip({ kind: "menu" }, undefined, 0);
    onNavigationState(app([root(1)]) as any, 10);
    expect(returnTargetKey()).toBe("explore");
    noteNavigationAction("NAVIGATE");
    expect(onNavigationState(app([root(0)]) as any, 20)).toBeNull();
    expect(returnTargetKey()).toBeUndefined();
  });

  it("brings Settings back after Back from a tab the bar opened over it", () => {
    onNavigationState(app([root(0), { key: "settings", name: "AccountSettings" }]) as any, 0);
    armReturnTrip({ kind: "route", name: "AccountSettings" }, "settings", 0);
    onNavigationState(app([root(1)]) as any, 10);
    noteNavigationAction("GO_BACK");
    expect(onNavigationState(app([root(0)]) as any, 20)).toEqual({ kind: "route", name: "AccountSettings" });
  });

  it("knows which Back puts a page back, so it can happen in the same step", () => {
    onNavigationState(app([root(0), { key: "settings", name: "AccountSettings" }]) as any, 0);
    expect(mayPutPageBack("GO_BACK")).toBe(false);
    armReturnTrip({ kind: "route", name: "AccountSettings" }, "settings", 0);
    onNavigationState(app([root(1)]) as any, 10);
    expect(mayPutPageBack("NAVIGATE")).toBe(false);
    expect(mayPutPageBack("GO_BACK")).toBe(true);
    resetReturnTrip();
    armReturnTrip({ kind: "menu" }, undefined, 0);
    onNavigationState(app([root(0), { key: "packs", name: "Packs" }]) as any, 10);
    expect(mayPutPageBack("POP")).toBe(false);
  });

  it("ignores a stale arm with no navigation behind it", () => {
    armReturnTrip({ kind: "menu" }, undefined, 0);
    onNavigationState(app([root(0), { key: "packs", name: "Packs" }]) as any, 5000);
    noteNavigationAction("POP");
    expect(onNavigationState(app([root(0)]) as any, 5010)).toBeNull();
  });

  describe("swipe back to the menu", () => {
    const onBuild = app([root(0), { key: "build", name: "FeatureRequests" }]);
    const open = () => {
      armReturnTrip({ kind: "menu" }, undefined, 0);
      noteNavigationAction("NAVIGATE");
      onNavigationState(onBuild as any, 10);
    };

    it("brings the menu up as the swipe starts, once", () => {
      const events: PageEvent[] = [];
      const off = subscribePageEvents((e) => events.push(e));
      open();
      expect(menuTripTarget()).toBe("build");
      expect(notePageLeaving("build", onBuild as any)).toBe(true);
      expect(notePageLeaving("build", onBuild as any)).toBe(false);
      expect(events).toEqual([{ kind: "back-start", key: "build" }]);
      expect(takeMenuRestore()).toBe(true);
      // The swipe ends: the trip is over and there is nothing left to restore.
      noteNavigationAction("POP");
      expect(onNavigationState(app([root(0)]) as any, 20)).toEqual({ kind: "menu" });
      expect(menuRestoreComing()).toBe(false);
      expect(returnTripActive()).toBe(false);
      off();
    });

    it("a swipe too quick for the menu still brings it up at once, not sliding", () => {
      open();
      notePageLeaving("build", onBuild as any);
      noteNavigationAction("POP");
      expect(onNavigationState(app([root(0)]) as any, 20)).toEqual({ kind: "menu" });
      expect(takeMenuRestore()).toBe(true);
    });

    it("says half way only during that page's swipe", () => {
      const events: PageEvent[] = [];
      open();
      const off = subscribePageEvents((e) => events.push(e));
      notePageBackHalf("build");
      expect(events).toEqual([]);
      notePageLeaving("build", onBuild as any);
      notePageBackHalf("other");
      notePageBackHalf("build");
      expect(events).toEqual([{ kind: "back-start", key: "build" }, { kind: "back-half", key: "build" }]);
      off();
    });

    it("ignores a page leaving after the app moved on (Back button, new page)", () => {
      open();
      const pushed = app([root(0), { key: "build", name: "FeatureRequests" }, { key: "post", name: "FeedDetail" }]);
      expect(notePageLeaving("build", pushed as any)).toBe(false);
      expect(notePageLeaving("other", onBuild as any)).toBe(false);
      expect(menuRestoreComing()).toBe(false);
    });

    it("lets go: the menu goes and the trip stays", () => {
      const events: PageEvent[] = [];
      const off = subscribePageEvents((e) => events.push(e));
      open();
      notePageLeaving("build", onBuild as any);
      takeMenuRestore();
      notePageBackCancelled("build");
      expect(events.map((e) => e.kind)).toEqual(["back-start", "back-cancel"]);
      expect(takePeekCancel()).toBe(true);
      expect(takePeekCancel()).toBe(false);
      expect(returnTripActive()).toBe(true);
      // A later Back still brings the menu back.
      noteNavigationAction("GO_BACK");
      expect(onNavigationState(app([root(0)]) as any, 30)).toEqual({ kind: "menu" });
      expect(menuRestoreComing()).toBe(true);
      off();
    });
  });
});
