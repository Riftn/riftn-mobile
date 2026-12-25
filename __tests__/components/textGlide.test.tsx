/**
 * "see more" grows the text to its new height and "see less" shrinks it back,
 * keeping the full text on screen until the space is small again.
 */
import React, { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View" }));
jest.mock("react-native-reanimated", () => ({ useReducedMotion: () => false }));

import { TextGlide, useTextGlide, type TextGlideControl } from "../../components/common/TextGlide";

let glide: TextGlideControl;
let words = "";

function Caption({ post = "a" }: { post?: string }) {
  const [open, setOpen] = useState(false);
  glide = useTextGlide(setOpen, [post]);
  words = open ? "full" : "short";
  return <TextGlide glide={glide}>{null}</TextGlide>;
}

describe("text that opens in place", () => {
  let view: ReactTestRenderer;
  const measure = (height: number) => act(() => { glide.onLayout({ nativeEvent: { layout: { height } } } as never); });
  const toggle = (open: boolean) => act(() => { glide.toggle(open); });
  const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

  beforeEach(() => {
    jest.useFakeTimers();
    global.requestAnimationFrame = ((step: (time: number) => void) => setTimeout(() => step(Date.now()), 16)) as never;
    global.cancelAnimationFrame = ((id: never) => clearTimeout(id)) as never;
    act(() => { view = create(<Caption />); });
    measure(60);
  });
  afterEach(() => {
    act(() => { view.unmount(); });
    jest.useRealTimers();
  });

  it("starts at the short height, ends at its own, and goes back the same way", () => {
    expect(glide.height).toBeNull();
    toggle(true);
    expect([words, glide.height]).toEqual(["full", 60]);
    measure(260);
    wait(100);
    expect(glide.height).toBeGreaterThan(60);
    expect(glide.height).toBeLessThan(260);
    wait(400);
    expect(glide.height).toBeNull();

    toggle(false);
    wait(100);
    expect(words).toBe("full");
    expect(glide.height).toBeLessThan(260);
    wait(400);
    expect([words, glide.height]).toEqual(["short", null]);
  });

  it("lets go when the new size never comes", () => {
    toggle(true);
    wait(300);
    expect([words, glide.height]).toEqual(["full", null]);
  });

  it("drops the glide when the cell shows another post", () => {
    toggle(true);
    measure(260);
    wait(50);
    act(() => { view.update(<Caption post="b" />); });
    wait(400);
    expect(glide.height).toBeNull();
  });
});
