import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import GroupCallModal from "../../components/Call/GroupCallModal";
import { PUBLIC_CHAT_CALL_ID } from "../../libs/groupCall";
import { isPublicChatOpen, setPublicChatOpen } from "../../libs/public-chat-alerts";
import { ScreenNames } from "../../navigation/ScreenNames";

const mockNavigate = jest.fn();
const mockMinimize = jest.fn();
const mockCommunity = jest.fn();
const mockMembership = jest.fn();
let mockSignedIn = true;
let mockCall = { id: "first", group_id: PUBLIC_CHAT_CALL_ID, call_type: "video" };

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable", Platform: { OS: "ios" },
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
  useWindowDimensions: () => ({ height: 844, width: 390 }),
  Easing: { in: jest.fn(), out: jest.fn() },
  Animated: {
    Value: jest.fn(), View: "View",
    timing: () => ({ start: (done: (result: { finished: boolean }) => void) => done({ finished: true }), stop: jest.fn() }),
  },
}));
jest.mock("react-native-agora", () => ({}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock("../../context/CallContext", () => ({
  useCall: () => ({
    currentCall: mockCall, isCallActive: true, setMinimized: mockMinimize,
    groupParticipants: [], groupModeration: { canModerate: false },
  }),
}));
jest.mock("../../context/AuthContext", () => ({
  useAuthState: () => ({ isSignedIn: mockSignedIn }),
  useAuth: () => ({ user: { walletAddress: "0xMe" } }),
  useUser: () => ({ walletAddress: "0xMe" }),
}));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ themeChoice: "system" }) }));
jest.mock("../../libs/groupCall", () => ({ PUBLIC_CHAT_CALL_ID: "public" }));
jest.mock("../../libs/storage", () => ({ storage: {} }));
jest.mock("../../libs/toast", () => ({}));
jest.mock("../../libs/townHall", () => ({ townHallModeNow: () => "hall", loadTownHallMode: () => new Promise(() => {}) }));
jest.mock("../../components/Call/CallChrome", () => ({
  CallStage: require("react-native").View, CallFoot: () => null, CallDock: () => null,
  CallControl: () => null, Fill: () => null, useStage: () => ({ palette: {} }),
}));
jest.mock("../../components/Call/CallDuration", () => ({ CallDuration: () => null }));
jest.mock("../../components/Call/CallCaptions", () => ({ CallCaptionsControl: () => null, CallCaptionsOverlay: () => null }));
jest.mock("../../components/Call/CallBackgroundPicker", () => ({}));
jest.mock("../../components/Call/CallModSheet", () => ({}));
jest.mock("../../components/Call/TownHall", () => ({ TownHall: () => null }));
jest.mock("../../components/Call/usePeerIdentity", () => ({ usePeerIdentity: () => ({ name: "Me" }) }));
jest.mock("../../components/common/Avatar", () => () => null);
jest.mock("../../components/ui/Icon", () => () => null);
jest.mock("../../components/Communities/CommunityChatPanel", () => ({ CommunityChatPanel: () => null }));
jest.mock("../../services/communities.service", () => ({
  getCommunityBySlug: (id: string) => mockCommunity(id),
  getCommunityMembership: (id: string, wallet: string) => mockMembership(id, wallet),
}));
jest.mock("../../screens/LiveChatScreen", () => ({
  PublicCallChat: () => require("react").createElement(require("react-native").View, { testID: "public-chat" }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockSignedIn = true;
  mockCall = { id: "first", group_id: PUBLIC_CHAT_CALL_ID, call_type: "video" };
});

it("opens public video chat in place and leaves it behind on a room change", () => {
  const view = render(<GroupCallModal />);
  expect(view.queryByTestId("public-chat")).toBeNull();
  fireEvent.press(view.getByLabelText("calls.roomChat"));
  expect(view.getByTestId("public-chat")).toBeTruthy();
  expect(mockMinimize).not.toHaveBeenCalled();
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(mockCommunity).not.toHaveBeenCalled();

  mockCall = { ...mockCall, id: "second", group_id: "group-b" };
  view.rerender(<GroupCallModal />);
  expect(view.queryByTestId("public-chat")).toBeNull();
  expect(mockCommunity).not.toHaveBeenCalled();
  mockCommunity.mockReturnValue(new Promise(() => {}));
  mockMembership.mockReturnValue(new Promise(() => {}));
  fireEvent.press(view.getByLabelText("calls.roomChat"));
  expect(mockCommunity).toHaveBeenCalledWith("group-b");
  expect(mockMembership).toHaveBeenCalledWith("group-b", "0xme");
  expect(view.queryByTestId("public-chat")).toBeNull();
});

it("unmounts the public chat when the session ends", () => {
  const view = render(<GroupCallModal />);
  fireEvent.press(view.getByLabelText("calls.roomChat"));
  expect(view.getByTestId("public-chat")).toBeTruthy();
  mockSignedIn = false;
  view.rerender(<GroupCallModal />);
  expect(view.queryByTestId("public-chat")).toBeNull();
  expect(mockCommunity).not.toHaveBeenCalled();
});

it("still minimises public voice calls to open the chat page", () => {
  mockCall.call_type = "audio";
  const view = render(<GroupCallModal />);
  fireEvent.press(view.getByLabelText("calls.roomChat"));
  expect(mockMinimize).toHaveBeenCalledWith(true);
  expect(mockNavigate).toHaveBeenCalledWith(ScreenNames.LiveChat);
  expect(view.queryByTestId("public-chat")).toBeNull();
});

it("keeps alerts paused when the chat page is still open under the call", () => {
  const page = Symbol();
  const sheet = Symbol();
  setPublicChatOpen(true, page);
  setPublicChatOpen(true, sheet);
  setPublicChatOpen(false, sheet);
  expect(isPublicChatOpen()).toBe(true);
  setPublicChatOpen(false, page);
  expect(isPublicChatOpen()).toBe(false);
});
