import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Platform: { OS: "android" }, StyleSheet: { absoluteFill: {}, create: (styles: object) => styles } }));
jest.mock("expo-image", () => ({ Image: "ExpoImage" }));
jest.mock("../../libs/skia", () => ({ optionalSkia: () => null }));
jest.mock("../../libs/cdnImage", () => ({ storageImage: (uri: string) => uri }));

import BlurSafeImage, { steadySample } from "../../components/common/BlurSafeImage";

const draw = (props: object) => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<BlurSafeImage source={{ uri: "https://a/1.jpg" }} blurRadius={40} {...props} />); });
  return tree;
};
const pictures = (tree: ReactTestRenderer) => tree.root.findAllByType("ExpoImage" as any);

describe("the blurred edges round a photo", () => {
  it("are there on the first frame when the page's size is known", () => {
    expect(pictures(draw({ startSize: { width: 390, height: 844 } }))).toHaveLength(1);
    expect(pictures(draw({}))).toHaveLength(0);
  });

  it("do not load the picture again when the measured size is a little off", () => {
    const tree = draw({ startSize: { width: 390, height: 844 } });
    const before = pictures(tree)[0].props.style;
    act(() => tree.root.findByType("View" as any).props.onLayout({ nativeEvent: { layout: { width: 390, height: 820 } } }));
    const after = pictures(tree)[0].props.style;
    expect([after.width, after.height]).toEqual([before.width, before.height]);
    expect(after.height * after.transform[1].scaleY).toBeCloseTo(820);
  });

  it("take a new sample for a really different box", () => {
    const first = steadySample(null, { w: 390, h: 844 }, 40);
    expect(steadySample(first, { w: 390, h: 390 }, 40)).not.toEqual(first);
    expect(steadySample(first, { w: 0, h: 0 }, 40)).toBeNull();
  });
});
