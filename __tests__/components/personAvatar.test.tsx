import React from "react";
import { act, create } from "react-test-renderer";
jest.mock("dehub-jsx/jsx-runtime", () => require("react/jsx-runtime"));
jest.mock("react-native", () => ({ TouchableOpacity: "TouchableOpacity", Platform: { OS: "ios" } }));

const mockShow = jest.fn();
let mockSheet: { showUserProfile: jest.Mock } | undefined = { showUserProfile: mockShow };
jest.mock("../../context/UserProfileSheetContext", () => ({ useMaybeUserProfileSheet: () => mockSheet }));
jest.mock("../../libs/item-menu", () => ({ holdPerson: jest.fn() }));
jest.mock("../../components/common/Avatar", () => "Avatar");

import PersonAvatar from "../../components/common/PersonAvatar";

const render = (el: React.ReactElement) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(el); });
  return tree;
};
const buttons = (tree: ReturnType<typeof create>) =>
  tree.root.findAll((n) => n.props.accessibilityRole === "button" && typeof n.props.onPress === "function");

beforeEach(() => { jest.useFakeTimers(); mockShow.mockClear(); mockSheet = { showUserProfile: mockShow }; });
afterEach(() => jest.useRealTimers());

it("opens the person's profile, by handle first and by wallet without one", () => {
  buttons(render(<PersonAvatar person={{ username: "@usd", address: "0x1" }} name="usd" />))[0].props.onPress();
  buttons(render(<PersonAvatar person={{ address: "0x2" }} name="x" />))[0].props.onPress();
  expect(mockShow.mock.calls.map((c) => c[0])).toEqual(["usd", "0x2"]);
});

it("closes the sheet it sits in before the profile opens", () => {
  const leave = jest.fn();
  buttons(render(<PersonAvatar person={{ username: "usd" }} onLeave={leave} name="usd" />))[0].props.onPress();
  expect(leave).toHaveBeenCalledTimes(1);
  expect(mockShow).not.toHaveBeenCalled();
  act(() => { jest.runAllTimers(); });
  expect(mockShow).toHaveBeenCalledWith("usd");
});

it("stays a plain picture when there is nobody to open", () => {
  expect(buttons(render(<PersonAvatar person={null} name="x" />))).toHaveLength(0);
  mockSheet = undefined;
  expect(buttons(render(<PersonAvatar person={{ username: "usd" }} name="x" />))).toHaveLength(0);
});
