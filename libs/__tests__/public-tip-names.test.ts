import { publicTipNames } from "../public-tip-names";

type Row = Parameters<typeof publicTipNames>[0][number];
const message = (extra: object = {}) => ({
  content: "Thanks", tip: { amount: 12.5 }, user: { username: "ash", displayName: "Ash" }, ...extra,
} as Row);
const names = (rows: Row[]) => publicTipNames(rows, address => address === "blocked");

it("uses only published top-level tip bylines and lists a name once", () => {
  expect(names([
    message(), message(), message({ user: { username: "river" } }),
    message({ content: "  " }), message({ parentId: 5 }), message({ tip: null }),
  ])).toEqual(["Ash", "river"]);
});

it("does not recover a sender from hidden, anonymous or missing bylines", () => {
  for (const extra of [
    { user: { username: "@Anonymous", displayName: "Ash" } },
    { anonymous: true }, { isAnonymous: true }, { meta: { anonymous: true } },
    { tip: { amount: 2, isAnonymous: true } }, { isPrivate: true }, { hiddenByCreator: true },
    { notFound: true }, { user: { isBlocked: true, username: "ash" } },
    { user: { displayName: "Ash", username: "Anonymous" } },
    { user: { username: "0x123456789abcdef" } },
    { user: undefined, address: "0x123456789abcdef" },
    { content: "" }, { parentId: 5 }, { tip: { amount: 0 } }, { tip: null }, { address: "blocked" },
  ]) expect(names([message(extra)])).toEqual([]);
});
