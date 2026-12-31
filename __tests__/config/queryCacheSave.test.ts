jest.mock("../../libs/queryCacheStore", () => ({ readSavedQueryCache: jest.fn(() => null), writeSavedQueryCache: jest.fn(), savedQueryCacheExists: jest.fn(() => true), dropSavedQueryCache: jest.fn() }));
jest.mock("../../libs/errorReporter", () => ({ reportError: jest.fn() }));
jest.mock("react-native", () => ({ AppState: { addEventListener: jest.fn() } }));

import { serializePersistedClient } from "../../config/queryClient";

const query = (key: string, data: unknown) => ({ queryKey: [key], queryHash: key, state: { data, status: "success" } });

it("saves the rest of the cache when one entry cannot be written", () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  const client: any = {
    timestamp: 1,
    buster: "v1",
    clientState: { mutations: [], queries: [query("home-feed", { pages: [{ result: [1] }] }), query("balance", { raw: BigInt(5) })] },
  };
  const saved = JSON.parse(serializePersistedClient(client));
  expect(saved.clientState.queries.map((q: any) => q.queryKey[0])).toEqual(["home-feed"]);
  expect(require("../../libs/errorReporter").reportError).toHaveBeenCalledTimes(1);
});

it("writes a clean cache untouched", () => {
  const client: any = { timestamp: 1, buster: "v1", clientState: { mutations: [], queries: [query("home-feed", { pages: [] })] } };
  expect(JSON.parse(serializePersistedClient(client))).toEqual(client);
});

it("saves straight to disk when asked", () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  const { queryClient, saveQueryCacheNow } = require("../../config/queryClient");
  const { writeSavedQueryCache } = require("../../libs/queryCacheStore");
  queryClient.setQueryData(["home-feed", 1], { pages: [[1], [2]], pageParams: [0, 1] });
  saveQueryCacheNow("test");
  const [text] = writeSavedQueryCache.mock.calls[writeSavedQueryCache.mock.calls.length - 1];
  const saved = JSON.parse(text);
  expect(saved.buster).toBe("v1");
  expect(saved.clientState.queries[0].state.data.pages).toEqual([[1]]);
  queryClient.clear();
});

it("cancels the launch save and AppState subscription on unmount", () => {
  jest.useFakeTimers();
  try {
    const { AppState } = require("react-native");
    const remove = jest.fn();
    AppState.addEventListener.mockReturnValue({ remove });
    const write = require("../../libs/queryCacheStore").writeSavedQueryCache;
    write.mockClear();
    const stop = require("../../config/queryClient").startQueryCachePersistence();
    stop();
    jest.advanceTimersByTime(10000);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(write).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

it("takes one current snapshot after motion, even across a second swipe", () => {
  jest.useFakeTimers();
  const { AppState } = require("react-native");
  const { queryClient, startQueryCachePersistence } = require("../../config/queryClient");
  const { setFeedScrolling, __resetScrollActivityForTests } = require("../../libs/scrollActivity");
  const write = require("../../libs/queryCacheStore").writeSavedQueryCache;
  AppState.addEventListener.mockReturnValue({ remove: jest.fn() });
  write.mockClear();
  const stop = startQueryCachePersistence();
  const scans = jest.spyOn(queryClient.getQueryCache(), "getAll");
  try {
    setFeedScrolling(true);
    for (let i = 0; i < 20; i++) queryClient.setQueryData(["sample"], i);
    jest.advanceTimersByTime(31000);
    expect(scans).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    setFeedScrolling(false);
    jest.advanceTimersByTime(200);
    setFeedScrolling(true);
    jest.advanceTimersByTime(500);
    expect(write).not.toHaveBeenCalled();
    queryClient.setQueryData(["sample"], 42);
    setFeedScrolling(false);
    // A short swipe ends before the old 400 ms timer fires.
    jest.advanceTimersByTime(200);
    setFeedScrolling(true);
    jest.advanceTimersByTime(150);
    setFeedScrolling(false);
    jest.advanceTimersByTime(399);
    expect(scans).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    // Once to get the answers ready, once for the save itself.
    expect(scans).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenCalledTimes(1);
    expect(JSON.parse(write.mock.calls[0][0]).clientState.queries[0].state.data).toBe(42);
  } finally {
    stop();
    scans.mockRestore();
    queryClient.clear();
    __resetScrollActivityForTests();
    jest.useRealTimers();
  }
});

it("restores the saved first page and revalidates it without overwriting newer data", async () => {
  const { queryClient, restoreQueryCache, saveQueryCacheNow } = require("../../config/queryClient");
  const { readSavedQueryCache, writeSavedQueryCache } = require("../../libs/queryCacheStore");
  try {
    queryClient.setQueryData(["returning"], "old", { updatedAt: 1 });
    queryClient.setQueryData(["current"], "old", { updatedAt: 1 });
    writeSavedQueryCache.mockClear();
    saveQueryCacheNow("test");
    readSavedQueryCache.mockReturnValueOnce(writeSavedQueryCache.mock.calls[0][0]);
    queryClient.clear();
    queryClient.setQueryData(["current"], "new");
    await restoreQueryCache();
    expect(queryClient.getQueryData(["returning"])).toBe("old");
    expect(queryClient.getQueryState(["returning"]).dataUpdatedAt).toBe(0);
    expect(queryClient.getQueryData(["current"])).toBe("new");
  } finally {
    queryClient.clear();
  }
});

it("flushes the active account immediately on background and cancels the old timer", () => {
  jest.useFakeTimers();
  const { AppState } = require("react-native");
  const { queryClient, startQueryCachePersistence } = require("../../config/queryClient");
  const write = require("../../libs/queryCacheStore").writeSavedQueryCache;
  const { setFeedScrolling, __resetScrollActivityForTests } = require("../../libs/scrollActivity");
  let change!: (state: string) => void;
  AppState.addEventListener.mockImplementationOnce((_key: string, cb: typeof change) => {
    change = cb;
    return { remove: jest.fn() };
  });
  write.mockClear();
  const stop = startQueryCachePersistence();
  try {
    setFeedScrolling(true);
    queryClient.setQueryData(["former"], "old");
    jest.advanceTimersByTime(10000);
    queryClient.clear();
    queryClient.setQueryData(["active"], "current");
    change("background");
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).not.toContain("former");
    expect(write.mock.calls[0][0]).toContain("current");
    setFeedScrolling(false);
    jest.advanceTimersByTime(31000);
    expect(write).toHaveBeenCalledTimes(1);
  } finally {
    stop();
    queryClient.clear();
    __resetScrollActivityForTests();
    jest.useRealTimers();
  }
});

it("keeps a big cache under budget, home feed first and newest next", () => {
  const { SAVED_CACHE_BUDGET } = require("../../config/queryClient");
  const big = "x".repeat(Math.floor(SAVED_CACHE_BUDGET / 3));
  const at = (key: string, when: number) => ({ queryKey: [key], queryHash: key, state: { data: big, status: "success", dataUpdatedAt: when } });
  const client: any = {
    timestamp: 1,
    buster: "v1",
    clientState: { mutations: [], queries: [at("old", 1), at("newer", 5), at("home-feed", 0), at("newest", 9)] },
  };
  const text = serializePersistedClient(client);
  expect(text.length).toBeLessThanOrEqual(SAVED_CACHE_BUDGET);
  const saved = JSON.parse(text);
  expect(saved.buster).toBe("v1");
  expect(saved.clientState.queries.map((q: any) => q.queryKey[0])).toEqual(["home-feed", "newest"]);
});

it("restores confirmed video reactions before the first refetch", async () => {
  const { queryClient, restoreQueryCache, saveQueryCacheNow } = require("../../config/queryClient");
  const { readSavedQueryCache, writeSavedQueryCache } = require("../../libs/queryCacheStore");
  const { applyEngagement, clearAllEngagement, peekEngagement } = require("../../libs/engagementCache");
  const key = ["home-feed", { type: "video" }];
  const video = { tokenId: 7, isLiked: false, totalVotes: { for: 2, against: 0 }, isSaved: true };
  const like = { isLiked: true, isDisliked: false, myReaction: "like", likeCount: 3, dislikeCount: 0, reactionCounts: { like: 3 } };
  try {
    queryClient.setQueryData(key, { pages: [{ result: [video] }], pageParams: [1] }, { updatedAt: 1 });
    applyEngagement("7", like);
    expect(peekEngagement(video).isLiked).toBe(true);
    expect(queryClient.getQueryData(key).pages[0].result[0].isLiked).toBe(false);
    const { cacheConfirmedReaction } = require("../../libs/liveCounts");
    const { engagementGeneration } = require("../../libs/engagementCache");
    cacheConfirmedReaction(queryClient, "7", like, engagementGeneration());
    writeSavedQueryCache.mockClear();
    saveQueryCacheNow("background");
    readSavedQueryCache.mockReturnValueOnce(writeSavedQueryCache.mock.calls[0][0]);
    clearAllEngagement();
    queryClient.clear();
    await restoreQueryCache();
    const restored = queryClient.getQueryData(key).pages[0].result[0];
    expect(peekEngagement(restored)).toMatchObject({ ...like, isSaved: true });
    expect(queryClient.getQueryState(key).dataUpdatedAt).toBe(0);
  } finally {
    clearAllEngagement();
    queryClient.clear();
  }
});
