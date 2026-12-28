import React from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockRead = jest.fn();
const mockChange = jest.fn();
const mockOpen = jest.fn();
const mockInfo = jest.fn();
jest.mock("react-native-css-interop", () => ({ createInteropElement: require("react").createElement }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../libs/toast", () => ({ toastError: jest.fn(), toastSuccess: jest.fn(), toastInfo: (...args: unknown[]) => mockInfo(...args) }));
jest.mock("../../libs/guest-room", () => ({ openGuestRoom: (...args: unknown[]) => mockOpen(...args) }));
jest.mock("../../services/live-costream", () => ({
  getLiveCoStreamAction: (...args: unknown[]) => mockRead(...args),
  changeLiveCoStreamRequest: (...args: unknown[]) => mockChange(...args),
}));
import { useLiveCoStream } from "../../hooks/useLiveCoStream";

const ask = (roomId: string) => ({ kind: "ask", roomId });
const cancel = (seatId: string) => ({ kind: "cancel", seatId });
const joinSeat = (seatId: string, invited = false) => ({ kind: "join", roomId: "room", host: "host", seatId, invited });

let client: QueryClient;
const start = () => renderHook(() => useLiveCoStream({
  streamId: "stream", owner: "host", wallet: "me", username: "guest", enabled: true, onSignIn: jest.fn(),
}), { wrapper: ({ children }: { children: React.ReactNode }) => React.createElement(QueryClientProvider, { client }, children) });

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
});
afterEach(() => { cleanup(); client.clear(); });

it("opens the guest room in the app as soon as the host says yes", async () => {
  mockRead.mockResolvedValue(cancel("seat-1"));
  const { result } = start();
  await waitFor(() => expect(result.current?.label).toBe("liveViewer.coStreamCancel"));
  expect(mockOpen).not.toHaveBeenCalled();
  mockRead.mockResolvedValue(joinSeat("seat-1"));
  await act(async () => { await client.refetchQueries(); });
  await waitFor(() => expect(mockOpen).toHaveBeenCalledTimes(1));
  expect(mockOpen).toHaveBeenCalledWith({ roomId: "room", host: "host", seatId: "seat-1", wallet: "me", username: "guest", invited: false });
});

it("offers an invite once by itself, and again only from the button", async () => {
  mockRead.mockResolvedValue(joinSeat("seat-2", true));
  const { result } = start();
  await waitFor(() => expect(mockOpen).toHaveBeenCalledTimes(1));
  await act(async () => { await client.refetchQueries(); });
  expect(mockOpen).toHaveBeenCalledTimes(1);
  await act(async () => { await result.current!.onPress(); });
  expect(mockOpen).toHaveBeenCalledTimes(2);
});

it("does not open by itself for a seat approved before the live was opened", async () => {
  mockRead.mockResolvedValue(joinSeat("seat-3"));
  const { result } = start();
  await waitFor(() => expect(result.current?.label).toBe("liveViewer.guestGoOnScreen"));
  expect(mockOpen).not.toHaveBeenCalled();
});

it("says once per room that guest seats are open", async () => {
  mockRead.mockResolvedValue(ask("room-a"));
  const first = start();
  await waitFor(() => expect(mockInfo).toHaveBeenCalledTimes(1));
  await act(async () => { await client.refetchQueries(); });
  first.unmount();
  const again = start();
  await waitFor(() => expect(again.result.current?.label).toBe("liveViewer.coStreamAsk"));
  expect(mockInfo).toHaveBeenCalledTimes(1);
});
