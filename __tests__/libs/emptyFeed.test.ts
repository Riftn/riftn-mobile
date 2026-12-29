import { emptyFeedPending, emptyFeedRecheck, feedIsNarrowed } from "../../libs/empty-feed";

const settled = { fetchingMore: false, canTopUp: false };

describe("a feed with no posts", () => {
  it("is asked again three times before an open feed is called empty", () => {
    expect([1, 2, 3, 4].map((answers) => emptyFeedPending({ ...settled, answers, narrowed: false }))).toEqual([true, true, true, false]);
    expect([1, 2, 3, 4].map((answers) => emptyFeedRecheck(answers, false))).toEqual([600, 1500, 3000, false]);
  });

  it("is believed at once when the reader narrowed the feed", () => {
    expect(emptyFeedPending({ ...settled, answers: 1, narrowed: true })).toBe(false);
    expect(emptyFeedRecheck(1, true)).toBe(3000);
    expect(emptyFeedRecheck(4, true)).toBe(false);
  });

  it("keeps waiting while more pages are on their way", () => {
    expect(emptyFeedPending({ answers: 9, narrowed: true, fetchingMore: true, canTopUp: false })).toBe(true);
    expect(emptyFeedPending({ answers: 9, narrowed: true, fetchingMore: false, canTopUp: true })).toBe(true);
  });

  it("knows an open tab from a narrowed one", () => {
    expect(feedIsNarrowed({ postType: "feed-simple", sortBy: "createdAt", sortOrder: "desc", status: "all", category: "" })).toBe(false);
    expect(feedIsNarrowed({ category: "Art" })).toBe(true);
    expect(feedIsNarrowed({ followingOnly: true })).toBe(true);
    expect(feedIsNarrowed(undefined)).toBe(false);
  });
});
