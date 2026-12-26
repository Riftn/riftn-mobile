import { act, renderHook } from "@testing-library/react-native";
import { useLiveChat } from "../../hooks/useLiveChat";

const mockAuth = { isSignedIn: false, isBootLoading: true };
let mockUser: object | null = null;
const mockHandlers: Record<string, (e: Error) => void> = {};
jest.mock("socket.io-client", () => ({ io: () => ({ on: (name: string, run: (e: Error) => void) => { mockHandlers[name] = run; }, emit: jest.fn(), disconnect: jest.fn(), removeAllListeners: jest.fn() }) }));
jest.mock("../../context/AuthContext", () => ({ useUser: () => mockUser, useAuthState: () => ({ ...mockAuth }) }));
jest.mock("../../libs/auth.utils", () => ({ getAuthToken: async () => "test" }));
jest.mock("../../libs/token-refresh", () => ({}));
jest.mock("../../libs/blocked-authors", () => ({ isAuthorBlocked: () => false, useBlockedAuthorsVersion: () => 0 }));
jest.mock("../../libs/toast", () => ({}));
jest.mock("../../services/livechat.service", () => ({
  LIVE_CHAT_PAGE_SIZE: 20, loadInitialLiveChatMessages: async () => null, getLiveChatOnlineCount: async () => ({ count: 1 }),
}));

beforeEach(() => { jest.useFakeTimers(); Object.assign(mockAuth, { isSignedIn: false, isBootLoading: true }); mockUser = null; });
afterEach(() => jest.useRealTimers());

const open = () => renderHook(() => useLiveChat());

it("keeps the loading lines while the app finds out who is signed in", () => {
  const { result, rerender } = open();
  act(() => { jest.advanceTimersByTime(3000); });
  expect(result.current.joining).toBe(true);
  // Nobody is: now it may say so.
  mockAuth.isBootLoading = false;
  rerender({});
  act(() => { jest.advanceTimersByTime(1); });
  expect(result.current.joining).toBe(false);
});

it("waits for a known person's session to renew, but not for ever", () => {
  mockAuth.isBootLoading = false;
  mockUser = { address: "0xab" };
  const { result } = open();
  act(() => { jest.advanceTimersByTime(9000); });
  expect(result.current.joining).toBe(true);
  act(() => { jest.advanceTimersByTime(1500); });
  expect(result.current.joining).toBe(false);
});

it("one failed try is not 'not connected' while there is nothing to read yet", async () => {
  Object.assign(mockAuth, { isSignedIn: true, isBootLoading: false });
  const { result } = open();
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  const fail = async () => act(async () => { mockHandlers.connect_error?.(new Error("network")); await Promise.resolve(); await Promise.resolve(); });
  await fail();
  expect(result.current.joining).toBe(true);
  await fail();
  expect(result.current.joining).toBe(false);
});
