import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text", StyleSheet: { absoluteFill: {}, create: (styles: object) => styles } }));
jest.mock("expo-image", () => ({ Image: "ExpoImage" }));
jest.mock("react-native-reanimated", () => ({
  __esModule: true, default: { View: "AnimatedView" },
  useSharedValue: (value: unknown) => ({ value }), useAnimatedStyle: (style: () => object) => style(), withTiming: (value: unknown) => value,
}));
let mockHeld = false;
jest.mock("../../libs/photos-on-hand", () => ({ photoAsDrawn: () => (mockHeld ? { uri: "copy", width: 100, height: 200 } : undefined) }));
jest.mock("../../components/common/PhotoAsDrawn", () => ({ __esModule: true, default: "PhotoAsDrawn" }));
jest.mock("../../components/common/BlurSafeImage", () => ({ __esModule: true, default: "BlurredEdges" }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("react-native-gesture-handler", () => {
  const pan: Record<string, () => unknown> = {};
  for (const step of ["enabled", "activeOffsetX", "failOffsetY", "blocksExternalGesture", "runOnJS", "onEnd"]) pan[step] = () => pan;
  return { Gesture: { Pan: () => pan }, GestureDetector: "GestureDetector" };
});

import { ShortsPhotoPager } from "../../components/Post/ShortsPhotoPager";

const render = (onShown: () => void) => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ShortsPhotoPager images={["https://a/1.jpg", "https://a/2.jpg"]} active width={390} height={800} pagerGesture={{} as any} onShown={onShown} />); });
  return { tree, photo: tree.root.findByType("ExpoImage" as any), edges: tree.root.findByType("BlurredEdges" as any) };
};

describe("a photo Short", () => {
  it("says it is shown once, after the photo and its blurred edges are both drawn", () => {
    const shown = jest.fn();
    const { photo, edges } = render(shown);
    act(() => photo.props.onDisplay());
    expect(shown).not.toHaveBeenCalled();
    act(() => edges.props.onLoadEnd());
    expect(shown).toHaveBeenCalledTimes(1);
    act(() => { photo.props.onDisplay(); edges.props.onLoadEnd(); });
    expect(shown).toHaveBeenCalledTimes(1);
  });

  it("opens on the picture the card is drawing, until its own is up", () => {
    const { tree, photo } = render(jest.fn());
    expect(tree.root.findByType("PhotoAsDrawn" as any).props).toMatchObject({ uri: "https://a/1.jpg", width: 390, height: 800 });
    act(() => photo.props.onDisplay());
    expect(tree.root.findAllByType("PhotoAsDrawn" as any)).toHaveLength(0);
  });

  it("keeps the blurred edges away until the sharp photo is up", () => {
    jest.useFakeTimers();
    mockHeld = true;
    const shown = jest.fn();
    const { tree, edges } = render(shown);
    const cover = () => tree.root.findByType("AnimatedView" as any);
    expect(cover().props.style).toContainEqual({ opacity: 0 });
    act(() => edges.props.onLoadEnd());
    act(() => { jest.advanceTimersByTime(1000); });
    expect(shown).not.toHaveBeenCalled();
    act(() => tree.root.findByType("PhotoAsDrawn" as any).props.onShown());
    expect(shown).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(1000); });
    expect(shown).toHaveBeenCalledTimes(1);
    mockHeld = false;
    jest.useRealTimers();
  });

  it("does not keep the page waiting for a photo that cannot load", () => {
    const shown = jest.fn();
    const { photo, edges } = render(shown);
    act(() => { edges.props.onLoadEnd(); photo.props.onError(); });
    expect(shown).toHaveBeenCalledTimes(1);
  });
});
