import { createFeedPageReader, flattenFeedPages, newRows, nextFeedPage } from "../../libs/feed-pages";

it('continues beyond short or empty pages when the server has more posts', () => {
  expect(nextFeedPage({ result: [{ tokenId: 1 }], pagination: { hasMore: true } }, 1, 20)).toBe(2);
  expect(nextFeedPage({ result: [], pagination: { hasMore: true } }, 2, 20)).toBe(3);
  expect(nextFeedPage({ result: Array(20).fill({}), pagination: { hasMore: false } }, 3, 20)).toBeUndefined();
});

it('takes only the rows a list does not hold yet', () => {
  const row = (tokenId: number) => ({ tokenId });
  const landed = [row(3), row(4), row(4), row(5)];
  expect(newRows([row(1), row(2), row(3)], landed, (r) => r.tokenId)).toEqual([row(4), row(5)]);
  expect(newRows([row(3), row(4), row(5)], landed, (r) => r.tokenId)).toEqual([]);
});

const none = () => false;

describe("flattenFeedPages", () => {
  it("renders a post once when two pages both return it", () => {
    // Exactly the shape prod produces: /feed pages by offset, so a post
    // published mid-scroll pushes the boundary and page 2 repeats page 1's
    // last row.
    const pages = [
      { result: [{ tokenId: 1 }, { tokenId: 2 }, { tokenId: 3 }] },
      { result: [{ tokenId: 3 }, { tokenId: 4 }] },
    ];

    const out = flattenFeedPages<any>(pages, none);

    expect(out.map((p) => p.tokenId)).toEqual([1, 2, 3, 4]);
  });

  it("keeps the first copy, so the row does not jump pages", () => {
    const pages = [
      { result: [{ tokenId: 7, title: "first" }] },
      { result: [{ tokenId: 7, title: "second" }] },
    ];

    const out = flattenFeedPages<any>(pages, none);

    expect(out).toHaveLength(1);
    expect(out[0].title).toBe("first");
    expect(out[0].__listKey).toContain("-p0-i0");
  });

  it("drops deleted posts", () => {
    const pages = [{ result: [{ tokenId: 1 }, { tokenId: 2 }] }];

    const out = flattenFeedPages<any>(pages, (id) => id === 2);

    expect(out.map((p) => p.tokenId)).toEqual([1]);
  });

  it("does not collapse rows that have no id of their own", () => {
    // Carousel inserts and ads ride the same list without a tokenId; they must
    // not all fold into one row.
    const pages = [{ result: [{ kind: "ad" }, { kind: "ad" }] }];

    expect(flattenFeedPages<any>(pages, none)).toHaveLength(2);
  });

  it("hands back the same wrapper for a raw row that has not changed", () => {
    // The live-count poll rewrites a page with most rows kept by reference; a
    // fresh wrapper per row would re-render every memo'd card for one count.
    const kept = { tokenId: 1 };
    const first = flattenFeedPages<any>([{ result: [kept, { tokenId: 2 }] }], none);
    const second = flattenFeedPages<any>([{ result: [kept, { tokenId: 2, views: 9 }] }], none);

    expect(second[0]).toBe(first[0]);
    expect(second[1]).not.toBe(first[1]);
    expect(second[1].views).toBe(9);
  });

  it("survives a page with no result", () => {
    expect(flattenFeedPages<any>([{ result: null }, {}], none)).toEqual([]);
  });

  it("falls back to id and nftId when tokenId is absent", () => {
    const pages = [{ result: [{ id: 5 }, { id: 5 }, { nftId: 9 }] }];

    const out = flattenFeedPages<any>(pages, none);

    expect(out).toHaveLength(2);
  });
});

it("only checks new rows on append and rebuilds on replacement or truncation", () => {
  const hidden = jest.fn((id: number | string) => id === 3);
  const read = createFeedPageReader<{ tokenId: number }>(hidden);
  const first = { result: [{ tokenId: 1 }] };
  const second = { result: [{ tokenId: 1 }, { tokenId: 2 }, { tokenId: 3 }] };
  const original = read([first]);
  hidden.mockClear();
  expect(read([first, second]).map(row => row.tokenId)).toEqual([1, 2]);
  expect(hidden.mock.calls).toEqual([[2], [3]]);
  expect(original).toHaveLength(1);
  expect(read([second, first]).map(row => row.tokenId)).toEqual([1, 2]);
  expect(read([])).toEqual([]);
  expect(read([first])).toEqual(original);
});
