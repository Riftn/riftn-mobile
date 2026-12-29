import { warmInitialReplyPosts, loadReplyPost, peekReplyPost } from "../../libs/replyPostDisplay";
import type { UserReplyItem } from "../../services/user.service";

jest.mock("../../libs/misc", () => ({}));
const mockGetNFT = jest.fn(async (id: number) => ({ result: { tokenId: id, title: "Post " + id } }));
jest.mock("../../services/nft.service", () => ({ getNFT: (id: number) => mockGetNFT(id) }));

it("warms only two batches of a long profile, leaves later rows available and shares duplicate lookups", async () => {
  const history = Array.from({ length: 500 }, (_, index) => ({ tokenId: index + 1 } as UserReplyItem));
  warmInitialReplyPosts(history);
  warmInitialReplyPosts(history);
  await Promise.all(history.slice(0, 8).map(row => loadReplyPost(row.tokenId)));
  expect(mockGetNFT).toHaveBeenCalledTimes(8);
  expect(peekReplyPost(8)).toBeDefined();
  expect(peekReplyPost(9)).toBeUndefined();
  await loadReplyPost(500);
  expect(mockGetNFT).toHaveBeenCalledTimes(9);
  expect(peekReplyPost(500)).toBeDefined();
});
