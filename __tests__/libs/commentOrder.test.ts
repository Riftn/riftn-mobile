import { commentMatches, orderThreads } from "../../libs/comment-order";

const row = (id: number, depth: number, over: object = {}) => ({
  id, depth, content: `words ${id}`, createdAt: new Date(2026, 0, id).toISOString(), likeCount: 0,
  address: `0x${id}`, user: { username: `user${id}` }, ...over,
}) as any;
const ids = (rows: { id: number }[]) => rows.map((r) => r.id);
const thread = [row(9, 0), row(4, 0, { likeCount: 7 }), row(5, 1), row(2, 0, { likeCount: 3 })];

describe("comment order", () => {
  it("leaves Recent as the server sent it", () => {
    expect(orderThreads(thread, "recent", "")).toBe(thread);
  });

  it("moves whole threads for Oldest and Liked", () => {
    expect(ids(orderThreads(thread, "oldest", ""))).toEqual([2, 4, 5, 9]);
    expect(ids(orderThreads(thread, "liked", ""))).toEqual([4, 5, 2, 9]);
  });

  it("keeps a pinned comment first in every order", () => {
    const pinned = [row(9, 0, { isPinned: true }), ...thread.slice(1)];
    expect(ids(orderThreads(pinned, "oldest", ""))).toEqual([9, 2, 4, 5]);
  });

  it("finds by words or name, and keeps the thread a reply was found in", () => {
    expect(ids(orderThreads(thread, "recent", " USER5 "))).toEqual([4, 5]);
    expect(commentMatches(thread[2], "words 5")).toBe(true);
    expect(commentMatches(thread[2], "  ")).toBe(false);
  });
});
