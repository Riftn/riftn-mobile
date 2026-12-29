jest.mock("react-native-css-interop", () => ({ createInteropElement: jest.requireActual("react").createElement }));
import React from "react";
import { act, create } from "react-test-renderer";
import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";

const mockRelease = jest.fn();
jest.mock("../../hooks/useIsFocusedLazy", () => ({ useIsFocusedLazy: () => true }));
jest.mock("../../libs/firstScreenReady", () => ({ claimFirstScreen: () => mockRelease }));
jest.mock("../../libs/launchTiming", () => ({ noteLaunch: jest.fn() }));

import { useHoldLaunchForFeed } from "../../hooks/useHoldLaunchForFeed";

const Home = () => { useHoldLaunchForFeed(); return null; };
const draw = (client: QueryClient) => create(React.createElement(QueryClientProvider, { client }, React.createElement(Home)));

describe("the launch waits for the feed, then stops watching", () => {
  beforeEach(() => { jest.useFakeTimers(); mockRelease.mockClear(); });
  afterEach(() => jest.useRealTimers());

  it("lets go when the feed has its first page and no longer looks at later answers", () => {
    const client = new QueryClient();
    const stop = new QueryObserver(client, { queryKey: ["home-feed"], enabled: false }).subscribe(() => {});
    const look = jest.spyOn(client.getQueryCache(), "getAll");
    act(() => { draw(client); });
    expect(mockRelease).not.toHaveBeenCalled();

    act(() => { client.setQueryData(["home-feed"], { pages: [] }); jest.advanceTimersByTime(20); });
    expect(mockRelease).toHaveBeenCalledTimes(1);

    look.mockClear();
    act(() => { client.setQueryData(["bell"], 3); jest.advanceTimersByTime(1000); });
    expect(look.mock.calls.length).toBeLessThanOrEqual(1);
    act(() => { client.setQueryData(["bell"], 4); jest.advanceTimersByTime(1000); });
    expect(mockRelease).toHaveBeenCalledTimes(1);
    stop();
    client.clear();
  });

  it("a saved feed lets go at once and is never watched", () => {
    const client = new QueryClient();
    client.setQueryData(["home-feed"], { pages: [] });
    const stop = new QueryObserver(client, { queryKey: ["home-feed"], enabled: false }).subscribe(() => {});
    const watch = jest.spyOn(client.getQueryCache(), "subscribe");
    act(() => { draw(client); });
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(watch).not.toHaveBeenCalled();
    stop();
    client.clear();
  });
});
