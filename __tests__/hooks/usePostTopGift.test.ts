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

import { biggerGift, forgetPostTopGift, topGiftOf, usePostTopGift } from "../../hooks/usePostTopGift";
import { emitPostTipped } from "../../libs/tip-events";

beforeEach(() => {
  jest.useFakeTimers();
  rows.list = [];
  rows.asked = [];
  forgetPostTopGift();
});
afterEach(() => jest.useRealTimers());

describe("the biggest gift a post was given", () => {
  it("rechecks a diamond and upgrades the gift when other members tip", () => {
    const post = renderHook((total: number) => usePostTopGift(12593, total), { initialProps: 20 });
    act(() => { jest.advanceTimersByTime(60); });
    expect(post.result.current).toBeUndefined();
    rows.list = [{ token_id: "12593", amount: 100 }];
    post.rerender(100);
    act(() => { jest.advanceTimersByTime(60); });
    expect(post.result.current).toBe("rose");
    rows.list.push({ token_id: "12593", amount: 1000 });
    post.rerender(1100);
    act(() => { jest.advanceTimersByTime(60); });
    expect(post.result.current).toBe("heart");
    expect(topGiftOf([50, 50])).toBeUndefined();
  });

  it("checks a new reader even when a smaller local gift is already known", () => {
    act(() => { emitPostTipped(82, 100); });
    rows.list = [{ token_id: "82", amount: 25000 }];
    const post = renderHook(() => usePostTopGift(82, 25100));
    act(() => { jest.advanceTimersByTime(60); });
    expect(post.result.current).toBe("bouquet");
  });

  it("is the one the richest tip bought, and a tip under the smallest gift is none", () => {
    expect(topGiftOf([100, 25_000, 1_000])).toBe("bouquet");
    expect(topGiftOf([99, 5, 0])).toBeUndefined();
    expect(topGiftOf([])).toBeUndefined();
  });

  it("wins over a smaller one this viewer sent, and gives way to a bigger one", () => {
    expect(biggerGift("bouquet", "rose")).toBe("bouquet");
    expect(biggerGift("rose", "bouquet")).toBe("bouquet");
    expect(biggerGift(undefined, "rose")).toBe("rose");
    expect(biggerGift("rose")).toBe("rose");
  });

  it("reads a whole feed page in one query, and never asks about a post with no tips", () => {
    rows.list = [{ token_id: "41", amount: 100 }, { token_id: "41", amount: 25_000 }, { token_id: "42", amount: 1_000 }];
    const a = renderHook(() => usePostTopGift(41, true));
    const b = renderHook(() => usePostTopGift("42", true));
    const c = renderHook(() => usePostTopGift(43, false));
    act(() => { jest.advanceTimersByTime(60); });
    expect(rows.asked).toEqual([["41", "42"]]);
    expect([a.result.current, b.result.current, c.result.current]).toEqual(["bouquet", "heart", undefined]);
  });

  it("changes at once for a bigger gift sent from this phone, and only then", () => {
    rows.list = [{ token_id: "61", amount: 1_000 }];
    const post = renderHook(() => usePostTopGift(61, true));
    act(() => { jest.advanceTimersByTime(60); });
    act(() => { emitPostTipped(61, 100); });
    expect(post.result.current).toBe("heart");
    act(() => { emitPostTipped(61, 25_000); });
    expect(post.result.current).toBe("bouquet");
    // A tip paid in another unit carries no amount, and a comment's tip is not the post's.
    act(() => { emitPostTipped(61); emitPostTipped("comment:9", 600_000); });
    expect(post.result.current).toBe("bouquet");
  });

  it("shows the first gift on a post that had none", () => {
    const post = renderHook(() => usePostTopGift(71, false));
    act(() => { emitPostTipped(71, 300); });
    expect(post.result.current).toBe("star");
    expect(rows.asked).toEqual([]);
  });
});
