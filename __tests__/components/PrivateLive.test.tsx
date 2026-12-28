import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  ActivityIndicator: "ActivityIndicator",
  KeyboardAvoidingView: "KeyboardAvoidingView",
  Platform: { OS: "ios" },
  Pressable: "Pressable",
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles, absoluteFill: {}, absoluteFillObject: {} },
  Text: "Text",
  TextInput: "TextInput",
  View: "View",
}));
jest.mock("expo-image", () => ({ Image: "Image" }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn(), popTo: jest.fn() }) }));
jest.mock("../../context/ThemeContext", () => ({ DarkRoomProvider: ({ children }: any) => children }));
jest.mock("../../components/ui/Icon", () => () => null);
jest.mock("../../components/ui/GlassModal", () => () => null);
jest.mock("../../components/common/Avatar", () => () => null);
jest.mock("../../components/page/PageKit", () => ({
  useKitColors: () => ({ activeBg: "#fff", activeInk: "#000" }),
  KitButton: ({ label, onPress }: any) => {
    const { Pressable, Text } = require("react-native");
    return <Pressable onPress={onPress}><Text>{label}</Text></Pressable>;
  },
}));
jest.mock("../../hooks/useKeyboard", () => ({ __esModule: true, default: () => ({ height: 0, isVisible: false }) }));
jest.mock("../../libs/misc", () => ({ getAvatarUrl: () => "" }));
jest.mock("../../libs/toast", () => ({ toastError: jest.fn() }));
jest.mock("../../context/WebSocketContext", () => ({ useWebSocket: () => ({ on: () => () => undefined }) }));
jest.mock("../../context/AuthContext", () => ({
  useAuthState: () => ({ isSignedIn: true }),
  useUser: () => ({ address: "0xME" }),
  useAuthActions: () => ({ requireAuth: (run: () => void) => run() }),
}));
jest.mock("../../libs/api.client", () => ({ apiClient: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
jest.mock("../../services/live.service", () => ({
  getLiveStream: (id: string) => jest.requireMock("../../libs/api.client").apiClient.get(`/live/${id}`),
}));

import PrivateLiveDoor from "../../components/LiveViewer/PrivateLiveDoor";
import { PrivateLiveList } from "../../components/LiveProducer/PrivateLiveRequests";
import { apiClient } from "../../libs/api.client";
import { isPrivateLiveShut } from "../../services/private-live.service";

const mockApi = apiClient as unknown as Record<"get" | "post", jest.Mock>;
const LIVE = "a".repeat(24);
let client: QueryClient;
const draw = (node: React.ReactElement) => render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
const mine = (status: string, more = {}) => ({ status, note: "", askNote: false, waiting: 0, faces: [], ...more });

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
});
afterEach(() => client.clear());

describe("private live", () => {
  it("is shut to everyone but the host and the people let in", () => {
    expect(["none", "waiting", "declined", "removed", "left"].every((status) => isPrivateLiveShut({ status } as never))).toBe(true);
    expect(isPrivateLiveShut({ status: "host" })).toBe(false);
    expect(isPrivateLiveShut({ status: "accepted" })).toBe(false);
    expect(isPrivateLiveShut(null)).toBe(false);
  });

  it("sends the note and shows the waiting room", async () => {
    mockApi.get.mockResolvedValue(mine("none", { askNote: true }));
    mockApi.post.mockResolvedValue(mine("waiting", { waiting: 2 }));
    const view = draw(<PrivateLiveDoor streamId={LIVE} view={{ status: "none", askNote: true }} host={{ username: "usd" }} onOpened={jest.fn()} />);
    fireEvent.changeText(view.getByLabelText("privateLive.notePlaceholder"), "it is araf");
    fireEvent.press(view.getByText("privateLive.ask"));
    await waitFor(() => view.getByText("privateLive.inRoom"));
    expect(mockApi.post).toHaveBeenCalledWith(`/live/${LIVE}/join`, { note: "it is araf" }, expect.anything());
    expect(view.queryByText("privateLive.ask")).toBeNull();
    view.unmount();
  });

  it("opens only when the live itself reads as open", async () => {
    const opened = jest.fn();
    let row: unknown = { privateLive: { status: "waiting" } };
    mockApi.get.mockImplementation(async (url: string) => (url.endsWith("/join") ? mine("accepted") : row));
    const view = draw(<PrivateLiveDoor streamId={LIVE} view={{ status: "waiting" }} host={{ username: "usd" }} onOpened={opened} />);
    await waitFor(() => expect(mockApi.get).toHaveBeenCalledWith(`/live/${LIVE}`));
    expect(opened).not.toHaveBeenCalled();
    row = { privateLive: { status: "accepted" } };
    await waitFor(() => expect(opened).toHaveBeenCalled(), { timeout: 4_000 });
    view.unmount();
  });

  it("answers one person once, however fast it is tapped", async () => {
    const person = { address: "0xabc", username: "araf", note: "hey", askedAt: "" };
    const data = { waiting: [person], watching: [], declined: [], waitingCount: 1, watchingCount: 0 };
    let finish: (value: unknown) => void = () => undefined;
    mockApi.post.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const view = draw(<PrivateLiveList streamId={LIVE} data={data as never} onRetry={jest.fn()} />);
    fireEvent.press(view.getByLabelText("privateLive.acceptName"));
    fireEvent.press(view.getByLabelText("privateLive.acceptName"));
    await waitFor(() => expect(mockApi.post).toHaveBeenCalledTimes(1));
    expect(mockApi.post).toHaveBeenCalledWith(`/live/${LIVE}/join/accept`, { address: "0xabc" }, expect.anything());
    await act(async () => finish(data));
    view.unmount();
  });
});
