import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { SharedValue } from "react-native-reanimated";
import ProfileStickyOverlay from "../../components/Profile/ProfileStickyOverlay";
import ProfileScrollViewport from "../../components/Profile/ProfileScrollViewport";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  Platform: { OS: "android" }, StyleSheet: { create: (styles: unknown) => styles },
}));
jest.mock("../../components/Profile/useProfileCollapse", () => ({ PROFILE_BAR_HEIGHT: 60 }));
let mockPin!: (next: boolean, previous: boolean) => void;
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: "AnimatedView" },
  useAnimatedStyle: (read: () => unknown) => read,
  useDerivedValue: (read: () => number) => ({ get value() { return read(); } }),
  useAnimatedReaction: (_: unknown, apply: typeof mockPin) => { mockPin = apply; },
  runOnJS: (fn: unknown) => fn,
}));

it("pins and unpins without rendering the list or tab bar again, or moving the list origin", () => {
  const pinned = { value: false } as SharedValue<boolean>;
  const List = jest.fn(() => null);
  const Bar = jest.fn(() => null);
  function Profile() {
    return <>
      <ProfileScrollViewport tabsPinned={pinned}><List /></ProfileScrollViewport>
      <ProfileStickyOverlay pinned={pinned} height={60}><Bar /></ProfileStickyOverlay>
    </>;
  }
  let page!: ReactTestRenderer;
  act(() => { page = create(<Profile />); });
  const views = () => page.root.findAll(node => String(node.type) === "AnimatedView");
  for (const next of [true, false, true, false]) {
    act(() => { pinned.value = next; mockPin(next, !next); });
    const [clip, content, overlay] = views();
    const offset = clip.props.style[1]().transform[0].translateY;
    expect(offset).toBe(next ? 56 : 0);
    expect(offset + content.props.style[1]().transform[0].translateY).toBe(0);
    expect(overlay.props.pointerEvents).toBe(next ? "auto" : "none");
    expect(overlay.props.accessibilityElementsHidden).toBe(!next);
    expect(overlay.props.importantForAccessibility).toBe(next ? "auto" : "no-hide-descendants");
  }
  expect(List).toHaveBeenCalledTimes(1);
  expect(Bar).toHaveBeenCalledTimes(1);
  act(() => page.unmount());
});
