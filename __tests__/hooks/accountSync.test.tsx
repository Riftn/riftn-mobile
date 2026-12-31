import React from "react";
import { act, create } from "react-test-renderer";

const mockHandlers: Record<string, (p?: any) => void> = {};
const mockPatch = jest.fn();
const mockInvalidate = jest.fn();
const mockClear = jest.fn();
const mockTotal = jest.fn();
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ AppState: { addEventListener: () => ({ remove: () => {} }) } }));
jest.mock("../../libs/logger", () => ({ createLogger: () => ({ warn: () => {} }) }));
jest.mock("../../config/queryClient", () => ({ queryClient: { invalidateQueries: (a: any) => mockInvalidate(a) } }));
jest.mock("../../context/AuthContext", () => ({
  useUser: () => ({ address: "0xME" }),
  useAuthActions: () => ({ patchUser: mockPatch }),
}));
jest.mock("../../context/WebSocketContext", () => {
  const on = (event: string, handler: any) => { mockHandlers[event] = handler; return () => { delete mockHandlers[event]; }; };
  return { useWebSocketApi: () => ({ on }) };
});
jest.mock("../../libs/notifications-cache", () => ({ unreadTotal: (a: string) => mockTotal(a) }));
jest.mock("../../store/dm.store", () => ({ dmActions: { clearUnread: (id: string) => mockClear(id) } }));
jest.mock("../../hooks/usePublicChatReadSync", () => ({
  PUBLIC_CHAT_ID: "live:global",
  publicChatReadKey: (a: string) => ["spot", a],
}));

import { useAccountSync } from "../../hooks/useAccountSync";

const Probe = () => { useAccountSync(); return null; };

it("follows what another device read, and lets go on unmount", async () => {
  jest.useFakeTimers();
  mockTotal.mockResolvedValue(4);
  let tree: any;
  await act(async () => { tree = create(<Probe />); });

  await act(async () => {
    mockHandlers.notification({ type: "read" });
    mockHandlers.notification({ type: "read" });
    await jest.advanceTimersByTimeAsync(700);
  });
  expect(mockTotal).toHaveBeenCalledTimes(1);
  expect(mockPatch).toHaveBeenCalledWith({ notificationCount: 4 });

  mockHandlers.accountSync({ what: "chatRead", chatId: "live:global" });
  expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ["spot", "0xme"] });
  mockHandlers.accountSync({ what: "chatRead", chatId: "abc" });
  expect(mockClear).toHaveBeenCalledWith("abc");

  await act(async () => { tree.unmount(); });
  expect(Object.keys(mockHandlers)).toEqual([]);
  jest.useRealTimers();
});
