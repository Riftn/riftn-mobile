import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Platform } from "react-native";
import { NavigationContainerRefContext } from "@react-navigation/native";
import StoriesHost from "../../components/Stories/StoriesHost";
import { closeSquare, closeStoryViewer, openSquare, openStoryViewer } from "../../store/stories.store";
import { setProfileSheetCloser } from "../../libs/deeplink.events";

jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: ({ children }: any) => children },
  useAnimatedStyle: () => ({}),
  useSharedValue: (value: number) => jest.requireActual("react").useRef({ value }).current,
  withTiming: (value: number) => value,
}));
jest.mock("@react-navigation/native", () => ({
  NavigationContainerRefContext: jest.requireActual("react").createContext(null),
  CommonActions: { reset: jest.fn() },
  StackActions: { pop: () => ({ type: "POP" }) },
}));
jest.mock("../../components/ui/DarkPageModal", () => () => null);
const mockSquare = jest.fn(() => null);
jest.mock("../../components/Stages/SquareDoor", () => ({ SquareWorld: () => mockSquare() }));
jest.mock("../../components/Stories/StoryCreator", () => () => null);

const entry = (id: string) => [{ author: { address: id }, items: [{ id }] }] as any;

function makeNav() {
  const home = { key: "home", name: "App" };
  let routes = [home];
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());
  return {
    isReady: () => true,
    getRootState: () => ({ key: "root", type: "stack", index: routes.length - 1, routes }),
    navigate: jest.fn((name: string) => { routes = [home, { key: name, name }]; changed(); }),
    dispatch: jest.fn(() => { routes = [home]; changed(); }),
    addListener: (_: string, listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => { closeStoryViewer(); jest.useRealTimers(); });

it.each([["ios", 1], ["android", 2]] as const)("opens the next Moments once the last page has left on %s", async (platform, atOnce) => {
  Platform.OS = platform;
  const nav = makeNav();
  let tree!: ReactTestRenderer;
  const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  act(() => { tree = create(<NavigationContainerRefContext.Provider value={nav as any}><StoriesHost /></NavigationContainerRefContext.Provider>); });
  openStoryViewer(entry("a"), 0, true);
  await settle();
  expect(nav.navigate).toHaveBeenCalledTimes(1);
  closeStoryViewer();
  await settle();
  expect(nav.dispatch).toHaveBeenCalledTimes(1);
  openStoryViewer(entry("b"), 0, true);
  await settle(100);
  expect(nav.navigate).toHaveBeenCalledTimes(atOnce);
  await settle(500);
  expect(nav.navigate).toHaveBeenCalledTimes(2);
  act(() => tree.unmount());
});

it("does not open Moments that were closed again while waiting", async () => {
  Platform.OS = "ios";
  const nav = makeNav();
  let tree!: ReactTestRenderer;
  const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  act(() => { tree = create(<NavigationContainerRefContext.Provider value={nav as any}><StoriesHost /></NavigationContainerRefContext.Provider>); });
  openStoryViewer(entry("a"), 0, true);
  await settle();
  closeStoryViewer();
  await settle();
  openStoryViewer(entry("b"), 0, true);
  await settle();
  closeStoryViewer();
  await settle(1000);
  expect(nav.navigate).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it("closes a profile sheet before the viewer opens, so the story is not behind it", async () => {
  Platform.OS = "ios";
  const nav = makeNav();
  const order: string[] = [];
  setProfileSheetCloser(() => order.push("sheet"));
  nav.navigate.mockImplementationOnce(() => { order.push("viewer"); });
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<NavigationContainerRefContext.Provider value={nav as any}><StoriesHost /></NavigationContainerRefContext.Provider>); });
  openStoryViewer(entry("a"), 0, true);
  await act(async () => { await jest.advanceTimersByTimeAsync(0); });
  expect(order).toEqual(["sheet", "viewer"]);
  setProfileSheetCloser(null);
  act(() => tree.unmount());
});

it("opens the square once the Moments it was entered from have left", async () => {
  Platform.OS = "ios";
  const nav = makeNav();
  let tree!: ReactTestRenderer;
  const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  act(() => { tree = create(<NavigationContainerRefContext.Provider value={nav as any}><StoriesHost /></NavigationContainerRefContext.Provider>); });
  openStoryViewer(entry("square"), 0);
  await settle();
  openSquare();
  await settle(100);
  expect(nav.dispatch).toHaveBeenCalledTimes(1);
  expect(mockSquare).not.toHaveBeenCalled();
  await settle(600);
  expect(mockSquare).toHaveBeenCalled();
  closeSquare();
  await settle();
  act(() => tree.unmount());
});
