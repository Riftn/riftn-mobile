jest.mock("../../services/nft.service", () => ({ getNFT: jest.fn() }));
jest.mock("../../config/env", () => ({ __esModule: true, default: { CDN_BASE_URL: "https://cdn.example" } }));

import { resolveReplyPostThumbnail } from "../../libs/replyPostDisplay";

describe("reply card picture for a live post", () => {
  it("reads the stream poster key from the CDN", () => {
    expect(resolveReplyPostThumbnail({ tokenId: 1, postType: "live", imageUrl: "live/thumbnails/abc.jpg" }, 1))
      .toBe("https://cdn.example/live/thumbnails/abc.jpg");
  });

  it("keeps a full address as it is", () => {
    expect(resolveReplyPostThumbnail({ tokenId: 1, postType: "live", imageUrl: "https://x.test/a.jpg" }, 1)).toBe("https://x.test/a.jpg");
  });

  it("shows no box when the live has no picture", () => {
    expect(resolveReplyPostThumbnail({ tokenId: 1, postType: "live" }, 1)).toBeUndefined();
  });
});
