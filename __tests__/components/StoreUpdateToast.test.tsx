import React from "react";
import { act, render } from "@testing-library/react-native";

const mockCustom = jest.fn();
const mockDismissToast = jest.fn();
jest.mock("sonner-native", () => ({
  toast: { custom: (...a: unknown[]) => mockCustom(...a), dismiss: (...a: unknown[]) => mockDismissToast(...a) },
}));
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  Platform: { OS: "android" },
  StyleSheet: { flatten: (style: unknown) => style },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const mockCard: { props?: { onClose: () => void; onActionPress: () => void } } = {};
jest.mock("../../components/ui/GlassToast", () => ({
  __esModule: true,
  default: (props: any) => { mockCard.props = props; return null; },
}));
jest.mock("../../hooks/useScreenActivity", () => ({
  useActiveScreenEffect: (effect: () => void, deps: unknown[]) => require("react").useEffect(effect, deps),
}));
jest.mock("../../libs/bootReveal", () => ({ bootRevealed: true }));
let mockNotice = false;
jest.mock("../../libs/toast", () => ({ noticeOnScreen: () => mockNotice }));
let mockVersion: string | null = "1.22.0";
const mockStore = { dismissStoreUpdate: jest.fn(), snoozeStoreUpdate: jest.fn(), openStoreListing: jest.fn(async () => {}) };
jest.mock("../../libs/storeUpdate", () => ({
  useStoreUpdate: () => mockVersion,
  dismissStoreUpdate: () => mockStore.dismissStoreUpdate(),
  snoozeStoreUpdate: () => mockStore.snoozeStoreUpdate(),
  openStoreListing: () => mockStore.openStoreListing(),
}));

import StoreUpdateToast from "../../components/Home/StoreUpdateToast";

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockNotice = false;
  mockVersion = "1.22.0";
});
afterEach(() => jest.useRealTimers());

const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

it("raises one timed toast and draws nothing on the page", () => {
  const view = render(<StoreUpdateToast />);
  expect(view.toJSON()).toBeNull();
  wait(3_000);
  expect(mockCustom).toHaveBeenCalledTimes(1);
  expect(mockCustom.mock.calls[0][1]).toMatchObject({ id: "store-update", duration: 15_000 });
});

it("stays quiet when the installed build is current", () => {
  mockVersion = null;
  render(<StoreUpdateToast />);
  wait(10_000);
  expect(mockCustom).not.toHaveBeenCalled();
});

it("waits for a once-only notice to finish", () => {
  mockNotice = true;
  render(<StoreUpdateToast />);
  wait(10_000);
  expect(mockCustom).not.toHaveBeenCalled();
  mockNotice = false;
  wait(3_000);
  expect(mockCustom).toHaveBeenCalledTimes(1);
});

it("remembers a close, but only opens the store on Update", () => {
  render(<StoreUpdateToast />);
  wait(3_000);
  render(mockCustom.mock.calls[0][0] as React.ReactElement);
  mockCard.props!.onActionPress();
  expect(mockStore.openStoreListing).toHaveBeenCalledTimes(1);
  expect(mockStore.dismissStoreUpdate).not.toHaveBeenCalled();
  mockCard.props!.onClose();
  expect(mockStore.dismissStoreUpdate).toHaveBeenCalledTimes(1);
  expect(mockDismissToast).toHaveBeenCalledWith("store-update");
});
