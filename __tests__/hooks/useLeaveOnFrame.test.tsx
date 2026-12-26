import React from "react";
import { Platform } from "react-native";
import { act, renderHook } from "@testing-library/react-native";

const mockNavigation = { addListener: jest.fn(), dispatch: jest.fn(), getState: jest.fn() };
jest.mock("@react-navigation/native", () => {
  const { createContext } = jest.requireActual("react");
  return { NavigationRouteContext: createContext(undefined), useNavigation: () => mockNavigation };
});
import { NavigationRouteContext } from "@react-navigation/native";
import { useLeaveOnFrame } from "../../hooks/useLeaveOnFrame";
import { releaseOpeningVideo } from "../../libs/videoOpening";

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
const frame = { width: 720 } as any;
const OS = Platform.OS;
let leave: (event: any) => void;
const back = (type = "GO_BACK") => ({ preventDefault: jest.fn(), data: { action: { type } } });
const inPage = ({ children }: any) => <NavigationRouteContext.Provider value={{ key: "post" } as any}>{children}</NavigationRouteContext.Provider>;

beforeEach(() => {
  (Platform as any).OS = "android";
  jest.clearAllMocks();
  mockNavigation.addListener.mockImplementation((_: string, cb: any) => { leave = cb; return () => {}; });
  mockNavigation.getState.mockReturnValue({ routes: [{ key: "home" }, { key: "post" }] });
});
afterEach(() => { (Platform as any).OS = OS; act(() => releaseOpeningVideo()); });

it("waits for the frame, then goes back once however often Back is pressed", async () => {
  renderHook(() => useLeaveOnFrame("a", true, async () => frame), { wrapper: inPage });
  const first = back(), second = back();
  await act(async () => { leave(first); leave(second); });
  expect(first.preventDefault).toHaveBeenCalled();
  expect(second.preventDefault).toHaveBeenCalled();
  expect(mockNavigation.dispatch).toHaveBeenCalledTimes(1);
  const own = back();
  leave(own);
  expect(own.preventDefault).not.toHaveBeenCalled();
});

it("lets the page go at once without a clip on screen, and for anything but Back", () => {
  const { rerender } = renderHook(({ showing }: { showing: boolean }) => useLeaveOnFrame("a", showing, async () => frame), { wrapper: inPage, initialProps: { showing: false } });
  const plain = back();
  leave(plain);
  expect(plain.preventDefault).not.toHaveBeenCalled();
  rerender({ showing: true });
  const reset = back("RESET");
  leave(reset);
  expect(reset.preventDefault).not.toHaveBeenCalled();
});

it("does nothing for a card outside any page", () => {
  renderHook(() => useLeaveOnFrame("a", true, async () => frame));
  expect(mockNavigation.addListener).not.toHaveBeenCalled();
});
