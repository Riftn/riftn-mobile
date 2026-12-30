import { queryClient, saveQueryCacheNow, serializePersistedClient, SAVED_CACHE_BUDGET } from "../../config/queryClient";

const entry = (key: string, data: unknown, at = 1) =>
  ({ queryKey: [key], queryHash: `["${key}"]`, state: { data, dataUpdatedAt: at, status: "success", error: null } }) as any;
const client = (queries: any[]) => ({ buster: "v1", timestamp: 7, clientState: { mutations: [], queries } }) as any;

describe("the saved cache as text", () => {
  afterAll(() => queryClient.clear());

  it("reads back as exactly what plain JSON would have written", () => {
    const whole = client([entry("a", { list: [1, "é\"\n", null] }), entry("b", "word"), entry("c", undefined), entry("d", null), entry("e", 0)]);
    expect(JSON.parse(serializePersistedClient(whole))).toEqual(JSON.parse(JSON.stringify(whole)));
  });

  it("writes an answer out once, however often it is saved", () => {
    let written = 0;
    const data = { toJSON() { written += 1; return { ok: true }; } };
    serializePersistedClient(client([entry("a", data)]));
    const again = JSON.parse(serializePersistedClient(client([entry("a", data, 2)])));
    expect(written).toBe(1);
    expect(again.clientState.queries[0].state).toMatchObject({ data: { ok: true }, dataUpdatedAt: 2 });
  });

  it("leaves out what JSON cannot write and keeps the rest", () => {
    const loop: any = {};
    loop.self = loop;
    const saved = JSON.parse(serializePersistedClient(client([entry("bad", loop), entry("good", { ok: 1 })])));
    expect(saved.clientState.queries.map((q: any) => q.queryKey[0])).toEqual(["good"]);
  });

  it("keeps the home feed first when there is too much", () => {
    const big = "x".repeat(SAVED_CACHE_BUDGET / 2);
    const text = serializePersistedClient(client([entry("old", { big }, 1), entry("new", { big }, 9), entry("home-feed", { big }, 0)]));
    expect(text.length).toBeLessThanOrEqual(SAVED_CACHE_BUDGET);
    expect(JSON.parse(text).clientState.queries.map((q: any) => q.queryKey[0])).toEqual(["home-feed"]);
  });

  it("saves without falling over", () => {
    queryClient.setQueryData(["pages"], { pages: [[1], [2]], pageParams: [0, 1] });
    expect(() => saveQueryCacheNow("test")).not.toThrow();
  });
});
