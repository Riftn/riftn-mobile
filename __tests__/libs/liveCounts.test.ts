import { applyEngagement, peekEngagement, clearAllEngagement, engagementGeneration } from "../../libs/engagementCache";
import { __resetScrollActivityForTests, LIST_QUIET_MS, setFeedScrolling } from "../../libs/scrollActivity";
import { QueryClient } from "@tanstack/react-query";
import { cacheConfirmedReaction, mergeLiveCounts, refreshEditedPosts } from "../../libs/liveCounts";

/**
 * The head poll's second job. Three properties have to hold or it does more
 * harm than the stale counts it exists to fix:
 *
 *  - it patches only counts and verified viewer reactions, so a background refresh can never
 *    reorder the timeline or re-slice it under a reader mid-scroll;
 *  - it leaves untouched rows referentially identical, or every memoised row in
 *    the list re-renders once a minute;
 *  - it never passes itself off as a refetch, or an active feed would postpone
 *    revalidation indefinitely.
 */

const KEY = ["home-feed", { sortBy: "createdAt" }, 10];

function feed(result: any[]) {
  return { pages: [{ result, pagination: { hasMore: true } }], pageParams: [1] };
}

function rowsIn(client: QueryClient, key: unknown[] = KEY) {
  return (client.getQueryData(key) as { pages: Array<{ result: any[] }> }).pages[0].result;
}

describe("mergeLiveCounts", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    clearAllEngagement();
    queryClient = new QueryClient();
  });

  it("updates reactions without a count change and ignores incomplete or previous-account polls", () => {
    const poll = { generation: engagementGeneration(), startedAt: Date.now() };
    const row = { tokenId: 7, isLiked: true, isDisliked: false, myReaction: "like", isSaved: true };
    const boost = ["boosted-post", "7"];
    queryClient.setQueryData(KEY, feed([row]), { updatedAt: 123 });
    queryClient.setQueryData(boost, { result: row });
    mergeLiveCounts(queryClient, [{ ...row, myReaction: "love", isSaved: false }], poll);
    expect(rowsIn(queryClient)[0]).toMatchObject({ myReaction: "love", isSaved: true });
    expect(queryClient.getQueryData(boost)).toMatchObject({ result: { myReaction: "love" } });
    mergeLiveCounts(queryClient, [{ tokenId: 7, myReaction: null }], poll);
    expect(rowsIn(queryClient)[0].myReaction).toBe("love");
    mergeLiveCounts(queryClient, [{ ...row, isLiked: false, myReaction: null }], poll);
    clearAllEngagement();
    mergeLiveCounts(queryClient, [row], poll);
    expect(rowsIn(queryClient)[0]).toMatchObject({ myReaction: null, isLiked: false });
    expect(queryClient.getQueryState(KEY)?.dataUpdatedAt).toBe(123);
  });

  it("retires only a settled reaction on a later poll and preserves pending saves", () => {
    const poll = { generation: engagementGeneration(), startedAt: Date.now() };
    const vote = { isLiked: true, isDisliked: false, myReaction: "love" as const, likeCount: 1,
      dislikeCount: 0, reactionCounts: { love: 1 } };
    const rows = [{ tokenId: 7, isLiked: false, isDisliked: true, myReaction: "dislike", totalVotes: { for: 0, against: 1 }, views: 10 }];
    queryClient.setQueryData(KEY, feed([{ tokenId: 7 }]));
    applyEngagement("7", { ...vote, isSaved: true });
    mergeLiveCounts(queryClient, rows, poll);
    expect(peekEngagement(rowsIn(queryClient)[0]).myReaction).toBe("love");
    cacheConfirmedReaction(queryClient, "7", vote, poll.generation);
    mergeLiveCounts(queryClient, rows, poll);
    expect(rowsIn(queryClient)[0]).toMatchObject({ myReaction: "love", totalVotes: { for: 1, against: 0 }, views: 10 });
    mergeLiveCounts(queryClient, rows, { ...poll, startedAt: Date.now() + 1 });
    expect(peekEngagement(rowsIn(queryClient)[0])).toMatchObject({ myReaction: "dislike", isSaved: true });
  });

  it("coalesces updates across swipes and drops queued rows on a wallet switch", () => {
    jest.useFakeTimers();
    const scan = jest.spyOn(queryClient.getQueryCache(), "getAll");
    try {
      queryClient.setQueryData(KEY, feed([{ tokenId: 10, views: 1 }]));
      setFeedScrolling(true);
      mergeLiveCounts(queryClient, [{ tokenId: 10, views: 2 }]);
      setFeedScrolling(false);
      mergeLiveCounts(queryClient, [{ tokenId: 10, views: 4 }]);
      jest.advanceTimersByTime(LIST_QUIET_MS - 1);
      expect(scan).not.toHaveBeenCalled();
      expect(rowsIn(queryClient)[0].views).toBe(1);
      jest.advanceTimersByTime(1);
      expect(scan).toHaveBeenCalledTimes(1);
      expect(rowsIn(queryClient)[0].views).toBe(4);
      setFeedScrolling(true);
      mergeLiveCounts(queryClient, [{ tokenId: 10, views: 8 }]);
      clearAllEngagement();
      setFeedScrolling(false);
      jest.advanceTimersByTime(1000);
      expect(rowsIn(queryClient)[0].views).toBe(4);
    } finally {
      scan.mockRestore();
      __resetScrollActivityForTests();
      jest.useRealTimers();
    }
  });

  it("walks the cache once across all feed roots and boosts", () => {
    queryClient.setQueryData(KEY, feed([{ tokenId: 10, views: 1 }]));
    queryClient.setQueryData(["boosted-post", 10], { result: { tokenId: 10, views: 1 } });
    const scan = jest.spyOn(queryClient.getQueryCache(), "getAll");
    mergeLiveCounts(queryClient, [{ tokenId: 10, views: 7 }]);
    expect(scan).toHaveBeenCalledTimes(1);
    expect(rowsIn(queryClient)[0].views).toBe(7);
    expect(queryClient.getQueryData(["boosted-post", 10])).toMatchObject({ result: { views: 7 } });
    scan.mockRestore();
  });

  it("lifts counts onto the cached card", () => {
    queryClient.setQueryData(
      KEY,
      feed([{ tokenId: 5205, name: "post", totalViews: 9, totalVotes: { for: 0, against: 0 }, commentCount: 0 }]),
    );

    mergeLiveCounts(queryClient, [
      { tokenId: 5205, totalViews: 16, totalVotes: { for: 1, against: 0 }, commentCount: 2 },
    ]);

    expect(rowsIn(queryClient)[0]).toMatchObject({
      name: "post",
      totalViews: 16,
      totalVotes: { for: 1, against: 0 },
      commentCount: 2,
    });
  });

  it("leaves order, media and unrelated fields alone", () => {
    queryClient.setQueryData(
      KEY,
      feed([
        { tokenId: 1, imageUrl: "a.jpg", totalViews: 1 },
        { tokenId: 2, imageUrl: "b.jpg", totalViews: 2 },
      ]),
    );

    // The poll returns them the other way round, with a post the feed lacks.
    mergeLiveCounts(queryClient, [
      { tokenId: 9, totalViews: 99 },
      { tokenId: 2, totalViews: 20, imageUrl: "REPLACED.jpg" },
      { tokenId: 1, totalViews: 10 },
    ]);

    const rows = rowsIn(queryClient);
    expect(rows.map((r) => r.tokenId)).toEqual([1, 2]);
    expect(rows[1].imageUrl).toBe("b.jpg");
    expect(rows.map((r) => r.totalViews)).toEqual([10, 20]);
  });

  it("ignores partial viewer flags", () => {
    queryClient.setQueryData(KEY, feed([{ tokenId: 1, isLiked: true, totalViews: 1 }]));

    // A poll served without viewer fields must not un-like the card.
    mergeLiveCounts(queryClient, [{ tokenId: 1, isLiked: false, totalViews: 2 }]);

    expect(rowsIn(queryClient)[0].isLiked).toBe(true);
    expect(rowsIn(queryClient)[0].totalViews).toBe(2);
  });

  it("keeps unchanged rows referentially identical", () => {
    const still = { tokenId: 1, totalViews: 7 };
    queryClient.setQueryData(KEY, feed([still, { tokenId: 2, totalViews: 1 }]));

    mergeLiveCounts(queryClient, [
      { tokenId: 1, totalViews: 7 },
      { tokenId: 2, totalViews: 4 },
    ]);

    expect(rowsIn(queryClient)[0]).toBe(still);
  });

  it("is a no-op when nothing moved", () => {
    const before = feed([{ tokenId: 1, totalViews: 7 }]);
    queryClient.setQueryData(KEY, before);

    mergeLiveCounts(queryClient, [{ tokenId: 1, totalViews: 7 }]);

    expect(queryClient.getQueryData(KEY)).toBe(before);
  });

  it("patches every feed root holding the post", () => {
    const imagesKey = ["home-images", {}, 20];
    const profileKey = ["infinite-feed", "0xabc"];
    queryClient.setQueryData(KEY, feed([{ tokenId: 5205, totalViews: 9 }]));
    queryClient.setQueryData(imagesKey, feed([{ tokenId: 5205, totalViews: 9 }]));
    queryClient.setQueryData(profileKey, feed([{ tokenId: 5205, totalViews: 9 }]));

    mergeLiveCounts(queryClient, [{ tokenId: 5205, totalViews: 16 }]);

    expect(rowsIn(queryClient)[0].totalViews).toBe(16);
    expect(rowsIn(queryClient, imagesKey)[0].totalViews).toBe(16);
    expect(rowsIn(queryClient, profileKey)[0].totalViews).toBe(16);
  });

  it("matches rows keyed on id as well as tokenId", () => {
    queryClient.setQueryData(KEY, feed([{ id: "77", totalViews: 1 }]));
    mergeLiveCounts(queryClient, [{ tokenId: 77, totalViews: 5 }]);
    expect(rowsIn(queryClient)[0].totalViews).toBe(5);
  });

  it("does not pass a count patch off as a refetch", () => {
    queryClient.setQueryData(KEY, feed([{ tokenId: 1, totalViews: 1 }]));
    const query = queryClient.getQueryCache().findAll({ queryKey: ["home-feed"] })[0];
    query.setState({ ...query.state, dataUpdatedAt: 0 });

    mergeLiveCounts(queryClient, [{ tokenId: 1, totalViews: 2 }]);

    // Still stale: the list itself was never revalidated, only its numbers.
    expect(query.state.dataUpdatedAt).toBe(0);
  });

  it("ignores rows with no usable id and pages with no result array", () => {
    queryClient.setQueryData(KEY, { pages: [{ pagination: {} }], pageParams: [1] });
    expect(() => mergeLiveCounts(queryClient, [{ totalViews: 1 }])).not.toThrow();
    expect(() => mergeLiveCounts(queryClient, [])).not.toThrow();
  });
});

describe("mergeLiveCounts on the boosted post", () => {
  it("lifts counts onto the boosted card, which lives outside the feed pages", () => {
    const queryClient = new QueryClient();
    const key = ["boosted-post", "8052"];
    queryClient.setQueryData(key, { result: { tokenId: 8052, name: "builders", totalViews: 417, totalVotes: { for: 127, against: 0 } } });
    const before = queryClient.getQueryState(key)!.dataUpdatedAt;

    mergeLiveCounts(queryClient, [{ tokenId: 8052, totalViews: 858, totalVotes: { for: 207, against: 0 } }]);

    expect((queryClient.getQueryData(key) as any).result).toMatchObject({
      name: "builders",
      totalViews: 858,
      totalVotes: { for: 207, against: 0 },
    });
    // A count patch, not a refetch.
    expect(queryClient.getQueryState(key)!.dataUpdatedAt).toBe(before);
  });

  it("leaves a boosted card with unchanged counts as the same object", () => {
    const queryClient = new QueryClient();
    const key = ["boosted-post", "8052"];
    const data = { result: { tokenId: 8052, totalViews: 858 } };
    queryClient.setQueryData(key, data);

    mergeLiveCounts(queryClient, [{ tokenId: 8052, totalViews: 858 }]);

    expect(queryClient.getQueryData(key)).toBe(data);
  });
});

it("keeps a confirmed unlike across Shorts and boosts without refreshing either query", () => {
  const client = new QueryClient();
  const shorts = ["home-shorts", {}];
  const boost = ["boosted-post", "7"];
  const row = { tokenId: 7, isLiked: true, myReaction: "love", likes: 5, totalVotes: { for: 5, against: 1 }, views: 9 };
  const other = { tokenId: 8, isLiked: true };
  client.setQueryData(shorts, feed([row, other]), { updatedAt: 123 });
  client.setQueryData(boost, { result: row }, { updatedAt: 456 });
  cacheConfirmedReaction(client, "7", {
    isLiked: false, isDisliked: false, myReaction: null, likeCount: 3, dislikeCount: 1,
    reactionCounts: { like: 3, dislike: 1 },
  }, engagementGeneration());
  const expected = { isLiked: false, myReaction: null, likes: 3, totalVotes: { for: 3, against: 1 }, views: 9 };
  expect(rowsIn(client, shorts)[0]).toMatchObject(expected);
  expect(rowsIn(client, shorts)[1]).toBe(other);
  expect(client.getQueryData(boost)).toMatchObject({ result: expected });
  expect(client.getQueryState(shorts)?.dataUpdatedAt).toBe(123);
  expect(client.getQueryState(boost)?.dataUpdatedAt).toBe(456);
});

it("ignores a vote that finished after changing accounts", () => {
  const client = new QueryClient();
  const previous = engagementGeneration();
  clearAllEngagement();
  const current = feed([{ tokenId: 7, isLiked: false }]);
  client.setQueryData(KEY, current);
  cacheConfirmedReaction(client, "7", {
    isLiked: true, isDisliked: false, myReaction: "like", likeCount: 1, dislikeCount: 0,
    reactionCounts: { like: 1 },
  }, previous);
  expect(client.getQueryData(KEY)).toBe(current);
});

describe("refreshEditedPosts", () => {
  it("brings a post edited elsewhere up to date once, words only, and leaves the rest alone", async () => {
    const client = new QueryClient();
    const other = { tokenId: 902, name: "Other" };
    client.setQueryData(KEY, feed([{ tokenId: 901, name: "Old", description: "Old words", views: 5 }, other]), { updatedAt: 123 });
    const editedAt = new Date().toISOString();
    const load = jest.fn(async () => ({ name: "New", description: "New words", views: 99 }));
    await refreshEditedPosts(client, [{ tokenId: 901, editedAt }, { tokenId: 902 }], load);
    await refreshEditedPosts(client, [{ tokenId: 901, editedAt }], load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(rowsIn(client)[0]).toEqual({ tokenId: 901, name: "New", description: "New words", views: 5 });
    expect(rowsIn(client)[1]).toBe(other);
    expect(client.getQueryState(KEY)?.dataUpdatedAt).toBe(123);
  });

  it("skips old edits and asks again after a failure", async () => {
    const client = new QueryClient();
    client.setQueryData(KEY, feed([{ tokenId: 903, name: "Old" }]));
    const load = jest.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ name: "New" });
    await refreshEditedPosts(client, [{ tokenId: 903, editedAt: "2020-01-01T00:00:00Z" }], load);
    expect(load).not.toHaveBeenCalled();
    const row = { tokenId: 903, editedAt: new Date().toISOString() };
    await refreshEditedPosts(client, [row], load);
    await refreshEditedPosts(client, [row], load);
    expect(rowsIn(client)[0].name).toBe("New");
  });
});
