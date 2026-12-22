jest.mock("react-native-css-interop", () => ({ createInteropElement: require("react").createElement }));
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { useOneListen } from "../../hooks/useOneListen";
import { isPlayOnceNote, seenOnceKind } from "../../libs/dm-destruct";

let api: ReturnType<typeof useOneListen>;
const Probe = ({ on, done }: { on: boolean; done: () => void }) => { api = useOneListen(on, done); return null; };
const mount = (on: boolean, done: () => void) => {
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => { tree = TestRenderer.create(React.createElement(Probe, { on, done })); });
  return tree;
};

describe("a note that plays one time", () => {
  it("is spent once at the end", () => {
    const done = jest.fn();
    const tree = mount(true, done);
    api.started(); api.finished(); api.finished();
    act(() => tree.unmount());
    expect(done).toHaveBeenCalledTimes(1);
  });
  it("is spent when left halfway but not when never started", () => {
    const done = jest.fn();
    act(() => mount(true, done).unmount());
    expect(done).not.toHaveBeenCalled();
    const tree = mount(true, done);
    api.started();
    act(() => tree.unmount());
    expect(done).toHaveBeenCalledTimes(1);
  });
  it("never spends the sender's own copy", () => {
    const done = jest.fn();
    mount(false, done);
    api.started(); api.finished();
    expect(done).not.toHaveBeenCalled();
  });
  it("knows voice and round video notes, and leaves other view-once media alone", () => {
    expect(isPlayOnceNote({ msgType: "voice", destruct: { mode: "view" } })).toBe(true);
    expect(isPlayOnceNote({ msgType: "media", mediaUrls: [{ type: "video" }], mediaOptions: { round: true }, destruct: { mode: "view" } })).toBe(true);
    expect(isPlayOnceNote({ msgType: "media", mediaUrls: [{ type: "video" }], destruct: { mode: "view" } })).toBe(false);
    expect(isPlayOnceNote({ msgType: "voice" })).toBe(false);
    expect(seenOnceKind({ msgType: "media", destruct: { mode: "view", kind: "voice" } })).toBe("voice");
  });
});
