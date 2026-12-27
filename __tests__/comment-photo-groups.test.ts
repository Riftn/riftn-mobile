import { foldPhotoFollowUps, withPhotoGrid } from "../libs/comment-photo-groups";
import type { Comment } from "../services/nft.service";

const row = (id: number, over: Partial<Comment> = {}): Comment => ({
  id,
  address: "0xabc",
  content: "",
  createdAt: "2026-12-21T10:00:00.000Z",
  likeCount: 0,
  ...over,
} as Comment);
const photo = (id: number, at: string, over: Partial<Comment> = {}) =>
  row(id, { imageUrl: `https://cdn/${id}.png`, createdAt: at, parentId: 1, ...over });

describe("photos sent together", () => {
  it("folds bare photo replies from the same author into the comment they came with", () => {
    const root = row(1, { content: "Look", imageUrl: "https://cdn/1.png" });
    const other = row(9, { address: "0xdef", content: "Nice", parentId: 1, createdAt: "2026-12-21T10:05:00.000Z" });
    const { threads, photos } = foldPhotoFollowUps([{ comment: root, replies: [
      photo(2, "2026-12-21T10:00:02.000Z"),
      photo(3, "2026-12-21T10:00:04.000Z"),
      other,
    ] }]);
    expect(threads[0].replies.map((r) => r.id)).toEqual([9]);
    expect(withPhotoGrid(root, photos.get(1)).photoUrls).toEqual(["https://cdn/1.png", "https://cdn/2.png", "https://cdn/3.png"]);
  });

  it("leaves other people, captioned photos and late photos as their own rows", () => {
    const root = row(1, { content: "Bug", imageUrl: "https://cdn/1.png" });
    const { threads, photos } = foldPhotoFollowUps([{ comment: root, replies: [
      photo(2, "2026-12-21T10:00:02.000Z", { address: "0xdef" }),
      photo(3, "2026-12-21T10:00:03.000Z", { content: "and this" }),
      photo(4, "2026-12-21T11:00:00.000Z"),
    ] }]);
    expect(threads[0].replies.map((r) => r.id)).toEqual([2, 3, 4]);
    expect(photos.size).toBe(0);
  });

  it("returns a thread with nothing to fold untouched", () => {
    const thread = { comment: row(1, { content: "Hi" }), replies: [photo(2, "2026-12-21T10:00:01.000Z")] };
    expect(foldPhotoFollowUps([thread]).threads[0]).toBe(thread);
  });
});
