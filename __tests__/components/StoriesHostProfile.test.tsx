import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Platform } from "react-native";
import StoryViewerRoute from "../../components/Stories/StoryViewerRoute";
import StoryViewer from "../../components/Stories/StoryViewer";
import { closeStoryViewer } from "../../store/stories.store";

const mockShow = jest.fn();
let mockFocused = true;
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
jest.mock("@react-navigation/native", () => ({ useIsFocused: () => mockFocused }));
jest.mock("valtio", () => ({ useSnapshot: (state: unknown) => state }));
jest.mock("../../store/stories.store", () => ({
  storiesState: { viewer: { entries: [{ items: [{ id: "story" }] }], index: 0, standalone: false, openComments: false } },
  closeStoryViewer: jest.fn(),
}));
jest.mock("../../libs/visualActivity", () => ({ visualActivity: { setStoryViewerOpen: jest.fn() } }));
jest.mock("../../context/UserProfileSheetContext", () => ({ useUserProfileSheet: () => ({ showUserProfile: mockShow }) }));
jest.mock("../../components/Stories/StoryViewer", () => () => null);
jest.mock("../../components/Tip/SentGiftHost", () => () => null);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockFocused = true;
});
afterEach(() => jest.useRealTimers());

it.each(["ios", "android"] as const)("opens the selected profile once on %s", (platform) => {
  Platform.OS = platform;
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<StoryViewerRoute />); });
  act(() => tree.root.findByType(StoryViewer).props.onOpenProfile("selected-address"));
  expect(closeStoryViewer).toHaveBeenCalledTimes(1);
  if (platform === "ios") {
    // The profile waits for the viewer's page to leave first.
    expect(mockShow).not.toHaveBeenCalled();
    act(() => { jest.runAllTimers(); });
  }
  expect(mockShow).toHaveBeenCalledTimes(1);
  expect(mockShow).toHaveBeenCalledWith("selected-address", { source: "moment" });
  act(() => tree.unmount());
});

it("holds the Moment while a post opened from it is on top", () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<StoryViewerRoute />); });
  expect(tree.root.findByType(StoryViewer).props.covered).toBe(false);
  mockFocused = false;
  act(() => tree.update(<StoryViewerRoute />));
  expect(tree.root.findByType(StoryViewer).props.covered).toBe(true);
  mockFocused = true;
  act(() => tree.update(<StoryViewerRoute />));
  expect(tree.root.findByType(StoryViewer).props.covered).toBe(false);
  act(() => tree.unmount());
});
