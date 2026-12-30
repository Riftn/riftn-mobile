/** A page that writes straight on the scenery turns the whole picture down, not only the part between the clock and the home line. */
import React from "react";
import renderer, { act } from "react-test-renderer";
import { SceneVeil, useSceneVeil } from "../../components/theme/SceneVeil";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ StyleSheet: { absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } } }));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: "AnimatedView" },
  useSharedValue: (value: number) => jest.requireActual("react").useRef({ value }).current,
  useAnimatedStyle: (style: () => object) => style(),
  withTiming: (value: number) => value,
}));

function Page({ on }: { on: boolean }) {
  useSceneVeil(on);
  return null;
}

it("lies over the whole window while such a page is open, and only then", () => {
  let veil!: renderer.ReactTestRenderer;
  let page!: renderer.ReactTestRenderer;
  const look = () => {
    act(() => { veil.update(<SceneVeil />); });
    return Object.assign({}, ...veil.root.findByProps({ testID: "scene-veil" }).props.style);
  };
  act(() => { veil = renderer.create(<SceneVeil />); });
  expect(look()).toMatchObject({ opacity: 0, top: 0, bottom: 0 });
  act(() => { page = renderer.create(<Page on />); });
  expect(look()).toMatchObject({ opacity: 1, top: 0, bottom: 0 });
  act(() => { page.update(<Page on={false} />); });
  expect(look().opacity).toBe(0);
  act(() => { page.update(<Page on />); });
  act(() => { page.unmount(); });
  expect(look().opacity).toBe(0);
});
