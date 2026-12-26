import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useLiveChat } from "../../hooks/useLiveChat";
import { readRecentChat, writeRecentChat } from "../../libs/livechat-cache";

const mockEvents = new Map<string, (data: unknown) => void>();
jest.mock("socket.io-client", () => ({
  io: () => ({
    on: (event: string, handler: (data: unknown) => void) => mockEvents.set(event, handler),
    emit: jest.fn(), disconnect: jest.fn(), removeAllListeners: () => mockEvents.clear(),
  }),
}));
jest.mock("../../context/AuthContext", () => ({
  useUser: () => null, useAuthState: () => ({ isSignedIn: true }),
}));
jest.mock("../../libs/auth.utils", () => ({ getAuthToken: async () => "test" }));
jest.mock("../../libs/token-refresh", () => ({}));
jest.mock("../../libs/blocked-authors", () => ({
  isAuthorBlocked: () => false, useBlockedAuthorsVersion: () => 0,
}));
jest.mock("../../libs/toast", () => ({}));
jest.mock("../../services/livechat.service", () => ({
  LIVE_CHAT_PAGE_SIZE: 20,
  loadInitialLiveChatMessages: async () => null,
  getLiveChatOnlineCount: async () => ({ count: 1 }),
}));

it("removes a deleted pin from the viewer, cache and stale room snapshots", async () => {
  const line = {
    _id: "a", roomId: "global", senderAddress: "sender", content: "first",
    createdAt: "2026-01-01T00:00:00Z", messageType: "text" as const, isPinned: true,
  };
  writeRecentChat(undefined, [line]);
  const { result } = renderHook(() => useLiveChat());
  await waitFor(() => expect(mockEvents.has("livechat:roomJoined")).toBe(true));
  const snapshot = {
    room: { roomId: "global", pinnedMessages: [line] },
    messages: [{ ...line, _id: "b", isPinned: false }, line],
    yourUser: { isModerator: false },
  };
  act(() => { mockEvents.get("livechat:roomJoined")!(snapshot); });
  expect(result.current.room?.pinnedMessages).toHaveLength(1);
  act(() => { mockEvents.get("livechat:messageDeleted")!({ messageId: "a" }); });
  expect(result.current.room?.pinnedMessages).toEqual([]);
  expect(readRecentChat()).toEqual([]);
  const accept = jest.fn(() => true);
  await expect(result.current.jumpToMessage("a", accept)).resolves.toBe(false);
  expect(accept).not.toHaveBeenCalled();
  await expect(result.current.jumpToMessage("b", () => false)).resolves.toBe(false);
  await expect(result.current.jumpToMessage("b", accept)).resolves.toBe(true);
  expect(accept).toHaveBeenCalledTimes(1);
  act(() => {
    mockEvents.get("livechat:roomJoined")!(snapshot);
    mockEvents.get("livechat:messagePinned")!(line);
    mockEvents.get("livechat:newMessage")!(line);
  });
  expect(result.current.room?.pinnedMessages).toEqual([]);
  expect(result.current.messages.map(m => m._id)).toEqual(["b"]);
  expect(result.current.isModerator).toBe(false);
});
