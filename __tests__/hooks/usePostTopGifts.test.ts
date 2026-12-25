import { act, renderHook } from "@testing-library/react-native";

const rows: { list: Array<{ token_id: string; amount: number }>; asked: string[][] } = { list: [], asked: [] };

jest.mock("../../services/supabase", () => {
  const query: any = {
    select: () => query,
    in: (_column: string, ids: string[]) => { rows.asked.push(ids); return query; },
    is: () => query,
    order: () => query,
    then: (done: (answer: { data: typeof rows.list; error: null }) => void) => done({ data: rows.list, error: null }),
  };
  return { supabase: { from: () => query } };
});

import { forgetPostTopGifts, topGiftsOf, usePostTopGifts, withGift } from "../../hooks/usePostTopGifts";
import { emitPostTipped } from "../../libs/tip-events";

beforeEach(() => {
  jest.useFakeTimers();
  rows.list = [];
  rows.asked = [];
  forgetPostTopGifts();
});
afterEach(() => jest.useRealTimers());

describe("the gifts a post was given, beside its tip count", () => {
  it("names the biggest three, richest first, each once", () => {
    expect(topGiftsOf([100, 25_000, 1_000, 100, 1_200, 300])).toEqual(["bouquet", "heart", "star"]);
    expect(topGiftsOf([800, 900])).toEqual(["rocket", "posy"]);
  });

  it("counts a tip under the smallest gift as no gift", () => {
    expect(topGiftsOf([99, 5, 0])).toEqual([]);
    expect(withGift(["heart"], 50)).toEqual(["heart"]);
  });

  it("reads a whole feed page in one query, and never asks about a post with no tips", () => {
    rows.list = [{ token_id: "41", amount: 100 }, { token_id: "41", amount: 25_000 }, { token_id: "42", amount: 1_000 }];
    const a = renderHook(() => usePostTopGifts(41, true));
    const b = renderHook(() => usePostTopGifts("42", true));
    const c = renderHook(() => usePostTopGifts(43, false));
    act(() => { jest.advanceTimersByTime(60); });
    expect(rows.asked).toEqual([["41", "42"]]);
    expect(a.result.current).toEqual(["bouquet", "rose"]);
    expect(b.result.current).toEqual(["heart"]);
    expect(c.result.current).toEqual([]);
  });

  it("adds a gift sent from this phone at once, and keeps the richest three", () => {
    rows.list = [{ token_id: "61", amount: 1_000 }, { token_id: "61", amount: 300 }, { token_id: "61", amount: 100 }];
    const post = renderHook(() => usePostTopGifts(61, true));
    act(() => { jest.advanceTimersByTime(60); });
    expect(post.result.current).toEqual(["heart", "star", "rose"]);
    act(() => { emitPostTipped(61, 25_000); });
    expect(post.result.current).toEqual(["bouquet", "heart", "star"]);
    // A tip paid in another unit carries no amount, and a comment's tip is not the post's.
    act(() => { emitPostTipped(61); emitPostTipped("comment:9", 600_000); });
    expect(post.result.current).toEqual(["bouquet", "heart", "star"]);
  });

  it("shows the first gift on a post that had none", () => {
    const post = renderHook(() => usePostTopGifts(71, false));
    act(() => { emitPostTipped(71, 300); });
    expect(post.result.current).toEqual(["star"]);
    expect(rows.asked).toEqual([]);
  });
});
