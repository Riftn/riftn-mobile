/** Rows end behind the floating header, and the cut leaves with it. */
import React from "react";
import renderer, { act } from "react-test-renderer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ StyleSheet: { create: (s: unknown) => s } }));
jest.mock("react-native-reanimated", () => ({ __esModule: true, default: { View: "AnimatedView" }, useAnimatedStyle: (f: () => unknown) => f() }));

import { UnderHeader } from "../../components/common/UnderHeader";

const moves = (height: number, slid?: number) => {
  let tree!: renderer.ReactTestRenderer;
  act(() => { tree = renderer.create(<UnderHeader height={height} slide={slid === undefined ? undefined : ({ value: slid } as never)}>rows</UnderHeader>); });
  return tree.root.findAll((n) => (n.type as unknown) === "AnimatedView").map((n) => n.props.style[1].transform[0].translateY + 0);
};

describe("UnderHeader", () => {
  it("cuts behind the last pane and leaves the rows where they were", () => {
    expect(moves(140, 0)).toEqual([116, -116]);
    expect(moves(140)).toEqual([116, -116]);
  });
  it("follows the header and lets go when it is gone", () => {
    expect(moves(140, -60)).toEqual([56, -56]);
    expect(moves(140, -190).map(Math.abs)).toEqual([0, 0]);
  });
  it("cuts nothing before the header is measured", () => {
    expect(moves(0, 0).map(Math.abs)).toEqual([0, 0]);
  });
});
