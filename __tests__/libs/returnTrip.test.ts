import { armReturnTrip, menuRestoreComing, noteNavigationAction, onNavigationState, resetReturnTrip, returnTargetKey, returnTripActive, takeMenuRestore } from "../../libs/returnTrip";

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

  it("ignores a stale arm with no navigation behind it", () => {
    armReturnTrip({ kind: "menu" }, undefined, 0);
    onNavigationState(app([root(0), { key: "packs", name: "Packs" }]) as any, 5000);
    noteNavigationAction("POP");
    expect(onNavigationState(app([root(0)]) as any, 5010)).toBeNull();
  });
});
