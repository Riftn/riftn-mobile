import { confirmedMissingPost, hasDeletedPosition } from "../../libs/fractionPostStatus";

function check(status: number, body?: unknown) {
  return confirmedMissingPost({ status, json: async () => JSON.parse(JSON.stringify(body)) } as Response, "42");
}

it("recognizes the missing post response and explicit deletion", async () => {
  expect(await check(404, { error: "Post not found" })).toBe(true);
  expect(await check(410)).toBe(true);
  expect(await check(200, { result: { tokenId: 42, isDeleted: true } })).toBe(true);
});

it("preserves private, pending, mismatched and uncertain holdings", async () => {
  for (const status of [401, 403, 429, 500, 503]) {
    expect(await check(status, { error: "Post not found" })).toBe(false);
  }
  expect(await check(404)).toBe(false);
  expect(await check(404, { error: "Post not found", processing: true })).toBe(false);
  expect(await check(404, { error: "Post not found", isHidden: true })).toBe(false);
  expect(await check(200, { result: { tokenId: 42, visibility: "direct" } })).toBe(false);
  expect(await check(200, { tokenId: 20, isDeleted: true })).toBe(false);
});

it("guards only offers for the matching deleted position", () => {
  const positions = [{ chainId: 8453, tokenId: "42", postDeleted: true }];
  expect(hasDeletedPosition(positions, { chain_id: 8453, token_id: "42" })).toBe(true);
  expect(hasDeletedPosition(positions, { chain_id: 1, token_id: "42" })).toBe(false);
  expect(hasDeletedPosition(positions, { chain_id: 8453, token_id: "43" })).toBe(false);
  expect(hasDeletedPosition([{ ...positions[0], postDeleted: false }], { chain_id: 8453, token_id: "42" })).toBe(false);
});
