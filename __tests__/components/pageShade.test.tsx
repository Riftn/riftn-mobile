/** A page's shade runs past the page, up behind the clock and down behind the home line, or it ends in a hard line across the scenery. */
import React from "react";
import renderer, { act } from "react-test-renderer";
import { PageShade } from "../../components/common/WindowEdges";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Platform: { OS: "ios" }, StyleSheet: { absoluteFill: {} }, View: "View" }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) }));

it("reaches both edges of the window from inside a page that stands between them", () => {
  let tree!: renderer.ReactTestRenderer;
  act(() => { tree = renderer.create(<PageShade color="rgba(0,0,0,0.35)" />); });
  const shade = tree.root.findAll((node) => node.props.testID === "page-shade")[0];
  expect(shade.props.style).toMatchObject({ top: -59, bottom: -34, left: 0, right: 0, backgroundColor: "rgba(0,0,0,0.35)" });
  expect(shade.props.pointerEvents).toBe("none");
  act(() => tree.unmount());
});
