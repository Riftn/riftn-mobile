import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { feedEvents } from "../../libs/eventBus";
import { markPublishedProfileStale } from "../../libs/profilePublication";

it("refreshes only the returning publisher's inactive profile Home after publication", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 300_000 } } });
  const key = (author: string) => ["infinite-feed", "profile-feed-all", author, "createdAt", "desc", "", "", "", "all", "", "", "", 10];
  const read = jest.fn().mockResolvedValueOnce({ result: [1] }).mockResolvedValueOnce({ result: [2, 1] });
  const open = () => client.fetchInfiniteQuery({ queryKey: key("Creator"), initialPageParam: 0, queryFn: read });
  await open();
  client.setQueryData(key("other"), { pages: [{ result: [3] }], pageParams: [0] });
  markPublishedProfileStale(client, "creator");
  feedEvents.requestRefresh({ quiet: true });
  expect(read).toHaveBeenCalledTimes(1);
  expect(client.getQueryState(key("other"))?.isInvalidated).toBe(false);
  expect((await open()).pages[0].result).toEqual([2, 1]);
  client.clear();
});

it("leaves a mounted profile and unrelated feeds alone", () => {
  const client = new QueryClient();
  const queryKey = ["infinite-feed", "profile-feed-all", "creator"];
  const other = ["infinite-feed", "community-feed", "creator"];
  client.setQueryData(queryKey, [1]);
  client.setQueryData(other, [2]);
  const observer = new QueryObserver(client, { queryKey, staleTime: Infinity });
  const stop = observer.subscribe(() => {});
  markPublishedProfileStale(client, "creator");
  expect(client.getQueryState(queryKey)?.isInvalidated).toBe(false);
  expect(client.getQueryState(other)?.isInvalidated).toBe(false);
  stop();
  client.clear();
});
