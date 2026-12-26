import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text", StyleSheet: { absoluteFill: {}, create: (styles: object) => styles } }));
jest.mock("expo-image", () => ({ Image: "ExpoImage" }));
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
  act(() => { tree = create(<ShortsPhotoPager images={["https://a/1.jpg", "https://a/2.jpg"]} active width={390} pagerGesture={{} as any} onShown={onShown} />); });
  return { photo: tree.root.findByType("ExpoImage" as any), edges: tree.root.findByType("BlurredEdges" as any) };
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

  it("does not keep the page waiting for a photo that cannot load", () => {
    const shown = jest.fn();
    const { photo, edges } = render(shown);
    act(() => { edges.props.onLoadEnd(); photo.props.onError(); });
    expect(shown).toHaveBeenCalledTimes(1);
  });
});
