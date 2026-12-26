import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { AppState, View } from "react-native";
import AccountLiveChatScreen, { PublicCallChat } from "../../screens/LiveChatScreen";
import { isPublicChatOpen, setPublicChatOpen } from "../../libs/public-chat-alerts";
import { globalReactions } from "../../libs/global-chat-reactions";

// Exercise the real chat screen, reaction index and jump hook. The call host
// has a navigation container but no screen route.
const mockRoute = jest.fn((): object => { throw new Error("No route inside a call"); });
const mockScroll = jest.fn();
const mockLatest = jest.fn();
const mockJump = jest.fn();
const mockLiveChat = jest.fn();
const mockCatchUp = jest.fn();
const mockMenu = jest.fn();
const mockBar = jest.fn();
const mockHidden = new Set<string>();
const mockListeners = new Set<() => void>();
jest.mock("../../components/page/PageKit", () => ({ KitButton: () => null }));
jest.mock('../../components/ui/EmptyArt', () => () => null);
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("@react-navigation/native", () => ({
  useRoute: () => mockRoute(), useNavigation: () => ({}),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));
jest.mock("react-native", () => ({
  View: "View", Text: "Text", TouchableOpacity: "TouchableOpacity", Pressable: "Pressable", Platform: { OS: "ios" },
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
  Keyboard: { dismiss: jest.fn() },
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  AppState: { currentState: "active", addEventListener: (_: string, fn: () => void) => {
    mockListeners.add(fn);
    return { remove: () => mockListeners.delete(fn) };
  } },
}));
jest.mock("react-native-gesture-handler", () => {
  const React = require("react");
  return {
    GestureHandlerRootView: "View",
    FlatList: React.forwardRef((props: object, ref: unknown) => {
      React.useImperativeHandle(ref, () => ({ scrollToIndex: mockScroll, scrollToOffset: jest.fn() }));
      return require("react").createElement("View", { ...props, testID: "messages" });
    }),
  };
});
jest.mock("react-native-reanimated", () => ({
  __esModule: true, default: { View: "View" }, useSharedValue: (value: number) => ({ value }), useAnimatedStyle: () => ({}),
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }) }));
jest.mock("../../context/AuthContext", () => ({ useAuthActions: () => ({ requireAuth: (run: () => void) => run() }), useUser: () => ({ walletAddress: "Me" }) }));
jest.mock("../../context/UserProfileSheetContext", () => ({ useUserProfileSheet: () => ({}) }));
jest.mock("../../hooks/useLiveChat", () => ({ useLiveChat: (room?: string) => mockLiveChat(room) }));
jest.mock("../../components/common/ImageTranslationSheet", () => "ImageTranslationSheet");
jest.mock("../../hooks/useImageTranslation", () => ({ useImageTranslation: () => ({}) }));
jest.mock("../../components/Tip/GlassTipSheet", () => () => null);
jest.mock("../../hooks/useKeyboardRide", () => ({ useKeyboardRide: () => ({ lift: { value: 0 } }) }));
jest.mock("../../hooks/useFeedScrollLifecycle", () => ({ usePanelScrollEvents: () => ({}) }));
jest.mock("../../hooks/useChatReadPosition", () => ({ useChatReadPosition: () => ({ ready: true, report: jest.fn() }) }));
jest.mock("../../hooks/useDraftState", () => ({ useDraftState: () => [null, jest.fn()] }));
jest.mock("../../hooks/usePublicChatUnread", () => ({ publicChatUnread: { catchUp: (...args: unknown[]) => mockCatchUp(...args) } }));
jest.mock("../../components/DM/DmVideoTile", () => ({ useVideoPoster: () => ({ poster: null, failed: false }) }));
jest.mock("../../libs/public-chat-hidden", () => ({ useHiddenLines: () => mockHidden }));
jest.mock("../../libs/blocked-authors", () => ({ isAuthorBlocked: () => false, useBlockedAuthorsVersion: () => 0 }));
jest.mock("../../libs/notificationMute", () => ({ mutedAccountsKey: () => ["muted"] }));
jest.mock("@tanstack/react-query", () => ({ useQuery: () => ({ isSuccess: true, isFetching: false, data: [] }) }));
jest.mock("../../libs/storage", () => ({ storage: { getString: jest.fn(), set: jest.fn() } }));
jest.mock("../../libs/chatMessageLink", () => ({ useLinkedMessage: jest.fn() }));
jest.mock("../../libs/skia", () => ({ optionalSkia: () => null }));
jest.mock("../../store/dm.store", () => ({ useDmContacts: () => [] }));
jest.mock("../../components/Chat/MessageMenuHost", () => ({ MessageMenuHost: ({ children }: { children: (held: null, close: () => void) => object }) => children(null, () => {}), useMessageMenu: () => ({}) }));
jest.mock("../../components/LiveChat/LiveChatSearch", () => ({ useChatSearch: () => ({ results: [] }) }));
jest.mock("../../components/LiveChat/WhaleChat", () => ({ useWhaleChat: () => ({ tab: "public" }), WhaleChatButton: () => null, WhaleChatTabs: () => null }));
jest.mock("../../components/theme/CardFrost", () => ({ ChatFrost: () => null }));
jest.mock("../../components/ChatReactions/ReactionArrival", () => ({ ReactionArrivalScope: "View" }));
jest.mock("../../components/DM/UnreadJump", () => {
  const { Text } = require("react-native");
  return {
    ThreadJumpButton: ({ show, up, reaction, onPress }: { show: boolean; up: boolean; reaction?: boolean; onPress: () => void }) =>
      show ? <Text onPress={onPress}>{reaction ? "jump:reaction" : up ? "jump:unread" : "jump:latest"}</Text> : null,
  };
});
jest.mock("../../components/DeHubLoader", () => ({ DeHubLoader: () => null }));
jest.mock("../../components/LiveChat/ChatLinesSkeleton", () => ({ ChatLinesSkeleton: () => null }));
jest.mock("expo-document-picker", () => () => null);
jest.mock("../../libs/attachments", () => () => null);
jest.mock("../../components/Chat/SwipeToReply", () => () => null);
jest.mock("../../components/DM/ChatBubbleColorSheet", () => () => null);
jest.mock("../../components/ui/Icon", () => () => null);
jest.mock("../../components/Call/GroupCallButtons", () => () => null);
jest.mock("../../libs/groupCall", () => () => null);
jest.mock("../../components/DM/MessageSurface", () => () => null);
jest.mock("../../components/ScreenHeader", () => () => null);
jest.mock("../../components/common/ConfirmModal", () => () => null);
jest.mock("../../components/LiveChat/LiveChatMessage", () => () => null);
jest.mock("../../libs/assistant", () => ({ isAssistantAddress: () => false }));
jest.mock("../../components/LiveChat/CommunityMuteNotice", () => () => null);
jest.mock("../../components/LiveChat/LiveChatLens", () => ({ LiveChatLens: () => null }));
jest.mock("../../components/LiveChat/ChatTextSizeButton", () => () => null);
jest.mock("../../components/LiveChat/PublicChatHeaderMenu", () => () => null);
jest.mock("../../components/Communities/CommunityChatPanel", () => () => null);
jest.mock("../../libs/whale-chat", () => () => null);
jest.mock("../../components/Communities/CatchUpSheet", () => () => null);
jest.mock("../../libs/community-recap", () => () => null);
jest.mock("../../components/LiveChat/LiveChatInput", () => () => null);
jest.mock("../../components/LiveChat/LiveChatContextMenu", () => ({
  __esModule: true,
  default: (props: object) => { mockMenu(props); return null; },
  canPickLine: (m: { _id: string }) => !m._id.startsWith("temp-"),
}));
jest.mock("../../components/DM/MessageSelectBar", () => ({ __esModule: true, default: (props: object) => { mockBar(props); return null; } }));
jest.mock("../../components/DM/BulkChatBar", () => ({ BulkTick: () => null, CHECKED_FILL: {} }));
jest.mock("../../libs/clipboard.utils", () => () => null);
jest.mock("../../components/LiveChat/PinnedMessagesBar", () => () => null);
jest.mock("../../components/ui/WhenOpened", () => () => null);
jest.mock("../../services/livechat.service", () => ({
  searchLiveChat: async () => ({ messages: [], signInRequired: false }),
}));
jest.mock("expo-image-picker", () => () => null);
jest.mock("../../libs/photo-upload-prep", () => () => null);
jest.mock("../../libs/clipboard-image", () => () => null);
jest.mock("../../libs/permissions.util", () => () => null);
jest.mock("../../libs/toast", () => () => null);
jest.mock("../../components/DM/ForwardPickerModal", () => () => null);
jest.mock("../../components/Communities/GroupGiftSheet", () => () => null);
jest.mock("../../hooks/useAppTokens", () => ({ useAppTokensEnabled: () => true }));
jest.mock("../../services/dm/dm.api", () => () => null);
jest.mock("../../navigation/linking.config", () => () => null);
jest.mock("../../services/nft.service", () => () => null);
jest.mock("../../libs/video-access", () => () => null);
jest.mock("../../components/DM/DeleteMessageSheet", () => () => null);
jest.mock("../../components/ui/HoldSheet", () => ({}));

function foreground(active: boolean) {
  act(() => {
    Object.assign(AppState, { currentState: active ? "active" : "background" });
    mockListeners.forEach(sync => sync());
  });
}

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

it("jumps to a new Global Chat reaction and back to Latest without a route", async () => {
  jest.useFakeTimers();
  const page = Symbol();
  setPublicChatOpen(true, page);
  const old = { _id: "old", roomId: "global", senderAddress: "me", createdAt: "2026-01-01", reactions: {} };
  const recent = { ...old, _id: "recent", senderAddress: "other" };
  const chat = {
    messages: [old, recent], room: { roomId: "global" }, typingUsers: [], connected: true,
    jumpToMessage: mockJump, hasNewer: false, backToLatest: mockLatest,
  };
  mockLiveChat.mockReturnValue(chat);
  const view = render(<PublicCallChat />);
  const list = view.getByTestId("messages");
  fireEvent(list, "layout", { nativeEvent: { layout: { height: 300 } } });
  fireEvent(list, "viewableItemsChanged", { viewableItems: [{ index: 0 }] });
  expect(mockRoute).not.toHaveBeenCalled();
  expect(mockLiveChat).toHaveBeenCalledWith(undefined);
  expect(view.queryByText("jump:reaction")).toBeNull();

  const reacted = { ...old, reactions: { heart: ["other"] } };
  mockLiveChat.mockReturnValue({ ...chat, messages: [reacted, recent] });
  view.rerender(<PublicCallChat />);
  expect(view.getByText("jump:reaction")).toBeTruthy();
  foreground(false);
  expect(view.queryByText("jump:reaction")).toBeNull();
  foreground(true);
  mockJump.mockImplementation(async (id, accept) => {
    expect(id).toBe("old");
    expect(accept({ ...reacted, roomId: "stream:other" })).toBe(false);
    expect(accept({ ...reacted, isDeleted: true })).toBe(false);
    return accept(reacted);
  });
  await act(async () => { fireEvent.press(view.getByText("jump:reaction")); });
  act(() => { jest.advanceTimersByTime(250); });
  expect(mockScroll).toHaveBeenCalledWith(expect.objectContaining({ index: 1 }));
  // The jump landed on an older page: the same button now goes down.
  fireEvent(list, "viewableItemsChanged", { viewableItems: [{ index: 1 }] });
  mockLiveChat.mockReturnValue({ ...chat, messages: [reacted, recent], hasNewer: true });
  view.rerender(<PublicCallChat />);
  expect(view.queryByText("jump:reaction")).toBeNull();
  await act(async () => { fireEvent.press(view.getByText("jump:latest")); });
  expect(mockLatest).toHaveBeenCalledTimes(1);
  expect(globalReactions("me", "global")?.snapshot()[0].pending).toEqual([]);
  view.unmount();
  expect(isPublicChatOpen()).toBe(true);
  setPublicChatOpen(false, page);
  expect(isPublicChatOpen()).toBe(false);
});

it("keeps a reaction pending when its row is only visible on the covered page", () => {
  const mine = { _id: "covered", roomId: "global", senderAddress: "me", createdAt: "2026-01-02", reactions: {} };
  const last = { ...mine, _id: "last", senderAddress: "other" };
  const chat = { messages: [mine, last], room: { roomId: "global" }, typingUsers: [], connected: true };
  mockLiveChat.mockReturnValue(chat);
  mockRoute.mockReturnValueOnce({ params: {} });
  const page = render(<AccountLiveChatScreen />);
  const layout = { nativeEvent: { layout: { height: 300 } } };
  fireEvent(page.getByTestId("messages"), "layout", layout);
  fireEvent(page.getByTestId("messages"), "viewableItemsChanged", { viewableItems: [{ index: 1 }] });
  const call = render(<PublicCallChat />);
  fireEvent(call.getByTestId("messages"), "layout", layout);
  fireEvent(call.getByTestId("messages"), "viewableItemsChanged", { viewableItems: [{ index: 0 }] });
  mockLiveChat.mockReturnValue({ ...chat, messages: [{ ...mine, reactions: { heart: ["other"] } }, last] });
  call.rerender(<PublicCallChat />);
  expect(call.getByText("jump:reaction")).toBeTruthy();
  expect(page.queryByText("jump:reaction")).toBeNull();
  call.unmount();
  expect(isPublicChatOpen()).toBe(true);
  expect(globalReactions("me", "global")?.snapshot().find(row => row.id === "covered")?.pending).toEqual([]);
  page.unmount();
  expect(isPublicChatOpen()).toBe(false);
});

it("does not register a topic as a Global Chat reader or clear public unread lines", () => {
  const roomId = "topic";
  mockRoute.mockReturnValueOnce({ params: { roomId } });
  mockLiveChat.mockReturnValue({
    messages: [{ _id: "topic-line", roomId, senderAddress: "other", createdAt: "2026-01-03" }],
    room: { roomId }, typingUsers: [], connected: true,
  });
  const page = render(<AccountLiveChatScreen />);
  const list = page.getByTestId("messages");
  fireEvent(list, "layout", { nativeEvent: { layout: { height: 300 } } });
  fireEvent(list, "viewableItemsChanged", { viewableItems: [{ index: 0 }] });
  expect(mockLiveChat).toHaveBeenCalledWith(roomId);
  expect(isPublicChatOpen()).toBe(false);
  expect(mockCatchUp).not.toHaveBeenCalled();
});

it("picks several lines from Select and leaves when the bar is closed", () => {
  const line = { _id: "one", roomId: "global", senderAddress: "me", content: "hi", createdAt: "2026-01-01", reactions: {} };
  const lines = [line, { ...line, _id: "two" }, { ...line, _id: "temp-3" }];
  mockLiveChat.mockReturnValue({
    messages: lines, room: { roomId: "global" }, typingUsers: [], staff: [], connected: true,
    jumpToMessage: mockJump, hasNewer: false, backToLatest: mockLatest,
  });
  const view = render(<PublicCallChat />);
  const row = (id: string) => {
    const { data, renderItem } = view.getByTestId("messages").props;
    const index = data.findIndex((item: { data?: { _id: string } }) => item.data?._id === id);
    return render(<>{renderItem({ item: data[index], index })}<View /></>).queryByTestId("public-pick-row");
  };
  expect(row("two")).toBeNull();
  act(() => mockMenu.mock.lastCall[0].onSelect(line));
  expect(mockBar.mock.lastCall[0].count).toBe(1);
  const press = row("two")!.props.onPress;
  act(() => press());
  expect(mockBar.mock.lastCall[0].count).toBe(2);
  expect(row("temp-3")!.props.accessibilityState).toEqual({ checked: false, disabled: true });
  act(() => mockBar.mock.lastCall[0].onCancel());
  expect(row("two")).toBeNull();
});
