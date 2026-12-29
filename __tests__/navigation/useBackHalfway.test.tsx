import React from "react";
import { act, create } from "react-test-renderer";
import {
  armReturnTrip, noteNavigationAction, notePageBackCancelled, notePageLeaving, onNavigationState, resetReturnTrip, subscribePageEvents,
} from "../../libs/returnTrip";
import { useBackHalfway } from "../../navigation/useBackHalfway";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));

class Value {
  listeners = new Map<string, (e: { value: number }) => void>();
  addListener(cb: (e: { value: number }) => void) { const id = String(this.listeners.size + 1); this.listeners.set(id, cb); return id; }
  removeListener(id: string) { this.listeners.delete(id); }
  send(value: number) { this.listeners.forEach((cb) => cb({ value })); }
}

const state = (...keys: string[]) => ({ type: "stack", index: keys.length - 1, routes: keys.map((key) => ({ key, name: key })) }) as any;

describe("useBackHalfway", () => {
  const progress = new Value();
  const closing = new Value();
  const forward = new Value();
  let halves = 0;
  let off = () => {};
  let tree: any;
  const Page = () => { useBackHalfway("build", progress as any, closing as any, forward as any); return null; };

  beforeEach(() => {
    resetReturnTrip();
    onNavigationState(state("home"), 0);
    armReturnTrip({ kind: "menu" }, "home", 0);
    noteNavigationAction("NAVIGATE");
    onNavigationState(state("home", "build"), 10);
    halves = 0;
    off = subscribePageEvents((e) => { if (e.kind === "back-half") halves += 1; });
    act(() => { tree = create(<Page />); });
  });
  afterEach(() => { act(() => tree.unmount()); off(); });

  it("reports a page that is half way out, and listens only during the swipe", () => {
    expect(progress.listeners.size).toBe(0);
    notePageLeaving("build", state("home", "build"));
    progress.send(0.3);
    expect(halves).toBe(0);
    progress.send(0.55);
    expect(halves).toBe(1);
    act(() => tree.unmount());
    expect(progress.listeners.size + closing.listeners.size).toBe(0);
  });

  it("does not take a page covered by an editor for one going back", () => {
    notePageLeaving("build", state("home", "build"));
    progress.send(0);
    forward.send(1);
    progress.send(0.7);
    expect(halves).toBe(0);
  });

  it("stays quiet for a small drag that is let go", () => {
    notePageLeaving("build", state("home", "build"));
    progress.send(0.2);
    // The page settles back in place: the same values, not closing.
    progress.send(0);
    closing.send(0);
    progress.send(0.6);
    progress.send(1);
    expect(halves).toBe(0);
    notePageBackCancelled("build");
    expect(progress.listeners.size + closing.listeners.size).toBe(0);
  });
});
