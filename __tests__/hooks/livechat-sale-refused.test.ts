import { act, renderHook } from "@testing-library/react-native";
import { useLiveChat } from "../../hooks/useLiveChat";

const mockMe = "0x00000000000000000000000000000000000000ab";
const mockUser = { address: mockMe };
const mockHandlers = new Map<string, Set<(data?: unknown) => void>>();
const mockRefusal = { current: {} as Record<string, unknown> };
const mockToast = jest.fn();
const mockFire = (name: string, data?: unknown) => [...(mockHandlers.get(name) ?? [])].forEach((run) => run(data));
const mockSocket = {
  connected: true,
  on: (name: string, run: (data?: unknown) => void) => { mockHandlers.set(name, (mockHandlers.get(name) ?? new Set()).add(run)); },
  off: (name: string, run: (data?: unknown) => void) => { mockHandlers.get(name)?.delete(run); },
  emit: (name: string) => { if (/send|edit/i.test(name)) mockFire("livechat:error", mockRefusal.current); },
  connect: jest.fn(), disconnect: jest.fn(), removeAllListeners: () => mockHandlers.clear(),
};
jest.mock("socket.io-client", () => ({ io: () => mockSocket }));
jest.mock("../../context/AuthContext", () => ({ useUser: () => mockUser, useAuthState: () => ({ isSignedIn: true, isBootLoading: false }) }));
jest.mock("../../libs/auth.utils", () => ({ getAuthToken: async () => "test" }));
jest.mock("../../libs/token-refresh", () => ({ tokenRefreshManager: { attemptRefresh: async () => null } }));
jest.mock("../../libs/blocked-authors", () => ({ isAuthorBlocked: () => false, useBlockedAuthorsVersion: () => 0 }));
jest.mock("../../libs/toast", () => ({ toastError: (text: string) => mockToast(text) }));
jest.mock("../../services/livechat.service", () => ({
  LIVE_CHAT_PAGE_SIZE: 20, loadInitialLiveChatMessages: async () => null, getLiveChatOnlineCount: async () => ({ count: 1 }),
}));

const sale = { code: "AUTOMOD", rule: "selling", message: "The public chat is not the right place for this" };
beforeEach(() => { mockHandlers.clear(); mockToast.mockClear(); });

const open = async () => {
  const hook = renderHook(() => useLiveChat());
  await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
  return hook;
};
const run = async (work: () => Promise<boolean>) => {
  let done: boolean | undefined;
  await act(async () => { done = await work(); });
  return done;
};

it("a refused sale empties the box, with one toast", async () => {
  mockRefusal.current = sale;
  const { result, unmount } = await open();
  expect(await run(() => result.current.sendMessage({ content: "selling my tokens" }))).toBe(true);
  expect(mockToast.mock.calls).toEqual([[sale.message]]);
  expect(result.current.messages).toEqual([]);
  expect(await run(() => result.current.editMessage("a", "selling my tokens"))).toBe(true);
  unmount();
});

it("any other refusal gives the words back, and a refused gift is still a failed one", async () => {
  mockRefusal.current = { code: "AUTOMOD", rule: "links", message: "x" };
  const { result, unmount } = await open();
  expect(await run(() => result.current.sendMessage({ content: "hello" }))).toBe(false);
  mockRefusal.current = sale;
  expect(await run(() => result.current.sendMessage({ content: "gift", messageType: "gift" }))).toBe(false);
  unmount();
});
