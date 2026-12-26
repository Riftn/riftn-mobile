import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { nftMarket, type CollectedPage, type MarketOrder } from "../../services/nft-market.service";
import { useCollectedNfts } from "../../hooks/useCollectedNfts";
import { useMyNftListings } from "../../hooks/useMyNftListings";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("../../services/nft-market.service", () => ({ nftMarket: { orders: jest.fn(), collected: jest.fn() } }));
const orders = jest.mocked(nftMarket.orders);
const collected = jest.mocked(nftMarket.collected);

beforeEach(() => {
  orders.mockReset();
  collected.mockReset();
});

function provider() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return function Wrapper({ children }: React.PropsWithChildren) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const order = (id: number) => ({ orderHash: String(id) } as MarketOrder);
const page = (ids: string[], more: Record<string, string> = {}, failed: number[] = []): CollectedPage => ({
  items: ids.map(tokenId => ({ chainId: 1, contract: "mock", tokenId })) as CollectedPage["items"],
  more, failed, hidden: false,
});

it("keeps the first 60 listings on failure, retries the same offset and drops stale pages on refresh", async () => {
  const first = Array.from({ length: 60 }, (_, i) => order(i));
  orders.mockResolvedValueOnce({ items: first, hasMore: true })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ items: [order(59), order(60)], hasMore: false })
    .mockResolvedValueOnce({ items: [order(5)], hasMore: false });
  const { result } = renderHook(() => useMyNftListings("alice", true), { wrapper: provider() });
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));
  await act(async () => { await result.current.fetchNextPage(); });
  await waitFor(() => expect(result.current.isFetchNextPageError).toBe(true));
  expect(result.current.orders).toEqual(first);
  await act(async () => { await result.current.fetchNextPage(); });
  await waitFor(() => expect(result.current.orders).toEqual([...first, order(60)]));
  expect(orders.mock.calls.map(([params]) => params.offset)).toEqual([0, 60, 60]);
  expect(orders).toHaveBeenLastCalledWith({ maker: "alice", kind: "listing", status: "active", limit: 60, offset: 60 });
  expect(result.current.hasNextPage).toBe(false);
  await act(async () => { await result.current.refetch(); });
  await waitFor(() => expect(result.current.orders).toEqual([order(5)]));
});

it("isolates a late listing page when the maker changes", async () => {
  let finish!: () => void;
  orders.mockResolvedValueOnce({ items: [order(1)], hasMore: true })
    .mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve({ items: [order(2)], hasMore: false });
    }))
    .mockResolvedValueOnce({ items: [order(3)], hasMore: false });
  const { result, rerender } = renderHook((maker: string) => useMyNftListings(maker, true),
    { initialProps: "alice", wrapper: provider() });
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));
  const pending = result.current.fetchNextPage();
  rerender("bob");
  await waitFor(() => expect(result.current.orders).toEqual([order(3)]));
  await act(async () => { finish(); await pending; });
  expect(result.current.orders).toEqual([order(3)]);
});

it("keeps successful siblings and retries rejected and reported failures at the original cursor", async () => {
  collected.mockResolvedValueOnce(page(["1"], { 1: "a", 56: "b" }))
    .mockResolvedValueOnce(page(["2"]))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(page([], {}, [56]))
    .mockResolvedValueOnce(page(["2", "3"]));
  const { result } = renderHook(() => useCollectedNfts("alice"), { wrapper: provider() });
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));
  await act(async () => { await result.current.fetchNextPage(); });
  await waitFor(() => expect(result.current.retryPage).toBe(true));
  expect(result.current.items).toEqual(page(["1", "2"]).items);
  await act(async () => { await result.current.retryFailed(); });
  await waitFor(() => expect(result.current.data?.pages).toHaveLength(3));
  expect(result.current.failed).toEqual([56]);
  await act(async () => { await result.current.retryFailed(); });
  await waitFor(() => expect(result.current.failed).toEqual([]));
  expect(result.current.items).toEqual(page(["1", "2", "3"]).items);
  expect(result.current.hasNextPage).toBe(false);
  expect(collected.mock.calls.slice(2)).toEqual(Array(3).fill(["alice", 56, "b"]));
});

it("keeps first-page failures visible and clears stale cursors on a hidden refresh", async () => {
  collected.mockResolvedValueOnce(page(["1"], { 1: "a" }, [56]))
    .mockResolvedValueOnce(page(["2"]))
    .mockResolvedValueOnce({ ...page([]), hidden: true });
  const { result } = renderHook(() => useCollectedNfts("alice"), { wrapper: provider() });
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));
  await act(async () => { await result.current.fetchNextPage(); });
  await waitFor(() => expect(result.current.items).toHaveLength(2));
  expect(result.current.failed).toEqual([56]);
  await act(async () => { await result.current.retryFailed(); });
  await waitFor(() => expect(result.current.hidden).toBe(true));
  expect(result.current.items).toEqual([]);
  expect(result.current.hasNextPage).toBe(false);
  expect(collected).toHaveBeenLastCalledWith("alice");
});

it("pauses on a stalled cursor and leaves it behind when switching wallets", async () => {
  collected.mockResolvedValueOnce(page(["1"], { 1: "a" }))
    .mockResolvedValueOnce(page(["1", "2"], { 1: "a" }))
    .mockResolvedValueOnce(page(["3"]));
  const { result, rerender } = renderHook((wallet: string) => useCollectedNfts(wallet),
    { initialProps: "alice", wrapper: provider() });
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));
  await act(async () => { await result.current.fetchNextPage(); });
  await waitFor(() => expect(result.current.retryPage).toBe(true));
  expect(result.current.items).toEqual(page(["1", "2"]).items);
  rerender("bob");
  await waitFor(() => expect(result.current.items).toEqual(page(["3"]).items));
  expect(result.current.failed).toEqual([]);
  expect(result.current.hasNextPage).toBe(false);
  expect(collected).toHaveBeenLastCalledWith("bob");
});
