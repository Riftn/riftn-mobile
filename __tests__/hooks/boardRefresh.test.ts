jest.mock("react-native-css-interop", () => ({ createInteropElement: jest.requireActual("react").createElement }));
import React from "react";
import { AppState } from "react-native";
import { act, create } from "react-test-renderer";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";

jest.mock("../../services/supabase", () => ({ supabase: {} }));
jest.mock("../../context/AuthContext", () => ({ useUser: () => null }));
jest.mock("../../context/ThemeContext", () => ({ useOptionalThemeName: () => null }));
jest.mock("../../libs/build-mentions", () => ({ notifyBuildMentions: jest.fn() }));
jest.mock("../../libs/toast", () => ({ toastError: jest.fn(), toastSuccess: jest.fn(), toastWarning: jest.fn() }));
jest.mock("../../libs/deviceInfo", () => ({ collectAppDeviceInfo: jest.fn() }));
jest.mock("../../i18n", () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock("../../libs/storage-upload", () => ({}));

import { useBoardRefresh } from "../../hooks/useFeatureRequests";

it("looks for new requests when the app is opened again, without a restart", async () => {
  jest.useFakeTimers();
  let change: (state: string) => void = () => undefined;
  jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, fn: any) => { change = fn; return { remove: jest.fn() }; }) as any);
  const rows = jest.fn(async () => ({ pages: [[]], pageParams: [0] }));
  const deep = jest.fn(async () => ({ pages: [[], [], []], pageParams: [0] }));
  const Board = () => {
    useBoardRefresh();
    useQuery({ queryKey: ["feature-requests", "newest"], queryFn: rows, staleTime: 60_000 });
    useQuery({ queryKey: ["feature-requests", "deep"], queryFn: deep, staleTime: 60_000 });
    return null;
  };
  const client = new QueryClient();
  let tree: any;
  await act(async () => { tree = create(React.createElement(QueryClientProvider, { client }, React.createElement(Board))); });
  await act(async () => { await jest.advanceTimersByTimeAsync(10); });
  expect(rows).toHaveBeenCalledTimes(1);
  await act(async () => { change("background"); change("active"); await jest.advanceTimersByTimeAsync(10); });
  expect(rows).toHaveBeenCalledTimes(2);
  expect(deep).toHaveBeenCalledTimes(1);
  await act(async () => { tree.unmount(); });
  client.clear();
});
