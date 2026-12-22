import { earningPostLink } from "../../libs/earning-post-link";

const post = (over = {}) => ({ tokenId: 7, name: "Hi", postType: null, mine: true, deleted: false, ...over });

describe("earningPostLink", () => {
  it("opens the post a payment was on", () => {
    expect(earningPostLink({ source: "tips", post: post(), note: null })).toEqual({ kind: "post", tokenId: 7 });
  });
  it("reads the post of a fraction sale from its note", () => {
    expect(earningPostLink({ source: "fractionSales", post: null, note: "200 fractions of #10609" })).toEqual({ kind: "post", tokenId: 10609 });
  });
  it("falls back to the sale when the post is gone", () => {
    expect(earningPostLink({ source: "fractionSales", post: post({ deleted: true }), note: null })?.kind).toBe("sale");
    expect(earningPostLink({ source: "tips", post: post({ deleted: true }), note: null })).toBeNull();
  });
  it("ignores numbers in other notes", () => {
    expect(earningPostLink({ source: "bounties", post: null, note: "Bounty #12" })).toBeNull();
  });
});
