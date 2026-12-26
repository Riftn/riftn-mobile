import React from "react";
import { act, render } from "@testing-library/react-native";

jest.mock("dehub-jsx/jsx-runtime", () => require("react/jsx-runtime"), { virtual: true });
jest.mock("react-native", () => {
  class Value { v: number; constructor(v: number) { this.v = v; } setValue(v: number) { this.v = v; } stopAnimation() {} interpolate() { return this; } }
  const run = () => ({ start: (done?: (r: { finished: boolean }) => void) => done?.({ finished: true }), stop: () => {} });
  const ease = () => (t: number) => t;
  return {
    View: "View", Text: "Text",
    Animated: { View: "View", Text: "Text", Value, timing: run, spring: run, sequence: run, parallel: run },
    Easing: { in: ease, out: ease, inOut: ease, bezier: () => (t: number) => t, quad: (t: number) => t, cubic: (t: number) => t },
    StyleSheet: { create: (s: any) => s, flatten: (s: any) => Object.assign({}, ...[s].flat(9).filter(Boolean)), absoluteFill: {}, absoluteFillObject: {} },
    Platform: { OS: "android", select: (o: any) => o.android ?? o.default },
  };
});
jest.mock("react-native-reanimated", () => ({ useReducedMotion: () => false }));
jest.mock("../../hooks/useAppPrefs", () => ({ getAppPrefs: () => ({ chatReactionStyle: "fly" }) }));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ theme: "winter" }) }));
jest.mock("../../components/ChatReactions/EmojiClip", () => ({ EmojiClip: () => null, EmojiClipWarmUp: () => null, EmojiPoster: () => null }));

import { markReactionHost, ReactionArrivalScope, ReactionGlyph } from "../../components/ChatReactions/ReactionArrival";
import { StyleSheet } from "react-native";

/**
 * What React itself says about the emoji's visibility. An animated value does
 * not count: a phone puts its old number back whenever the row redraws.
 */
function emojiOpacity(node: any): number | undefined {
  for (let at = node; at; at = at.parent) {
    if (typeof at.type !== "string") continue;
    const value = StyleSheet.flatten(at.props.style)?.opacity as unknown;
    if (typeof value === "number") return value;
  }
  return undefined;
}

describe("a new reaction chip", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("hides its emoji during the flight and shows it after, however often the row redraws", () => {
    markReactionHost("m1");
    act(() => { jest.advanceTimersByTime(5000); });
    const chip = (people: string[], size = 14) => (
      <ReactionArrivalScope>
        <ReactionGlyph messageId="m1" emoji="🫠" addresses={people} me="0xme" size={size} />
      </ReactionArrivalScope>
    );
    const view = render(chip(["0xa"]));
    expect(emojiOpacity(view.getByText("🫠"))).toBe(0);
    view.rerender(chip(["0xa"], 15));
    act(() => { jest.advanceTimersByTime(4000); });
    view.rerender(chip(["0xa"], 14));
    expect(emojiOpacity(view.getByText("🫠"))).toBe(1);
  });
});
