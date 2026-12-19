import { appendReaction, capChatRows, confirmChatTip } from "../../libs/live-chat-moments";

it("counts taps, keeps people and emoji separate, and starts over after a pause", () => {
  const heart = { user: { address: "A" }, reactionType: "HEART", taps: 5, weight: 14 };
  let rows = appendReaction([], heart, 0);
  for (let i = 1; i < 20; i++) rows = appendReaction(rows, heart, i * 350);
  expect(rows).toHaveLength(1);
  expect(rows[0].meta).toMatchObject({ taps: 100, emoji: "❤️" });
  rows = appendReaction(rows, { ...heart, user: { address: "B" } }, 7000);
  rows = appendReaction(rows, { ...heart, reactionType: "HOT" }, 7100);
  expect(appendReaction(rows, heart, 11000)).toHaveLength(4);
});

it("shows a missed tip once and uses the paid amount", () => {
  const tip = { transactionHash: "0xABC", paidAmount: 10 };
  const rows = confirmChatTip([], tip);
  const updated = confirmChatTip(rows, { transactionHash: "0xabc", paidAmount: 9 });
  expect(updated).toHaveLength(1);
  expect(updated[0].meta.amount).toBe(9);
});

it("grows a like burst in place so the join lines around it stay put", () => {
  const heart = { user: { address: "0xBob" }, reactionType: "HEART", taps: 1 };
  let rows: any[] = [{ status: "JOINED", address: "0xbob", createdAt: 0 }];
  rows = appendReaction(rows, heart, 1000);
  rows = [...rows, { status: "JOINED", address: "0xamy", createdAt: 2000 }];
  rows = appendReaction(rows, heart, 3000);
  expect(rows.map(r => r.status)).toEqual(["JOINED", "REACTION", "JOINED"]);
  expect(rows[1].meta.taps).toBe(2);
  expect(rows[1].createdAt).toBe(1000);
});

it("trims likes before arrivals", () => {
  const rows = [{ status: "JOINED", address: "0xamy" },
    ...[1, 2, 3, 4, 5].map(i => ({ status: "REACTION", address: `0x${i}` }))];
  const kept = capChatRows(rows, 3);
  expect(kept).toHaveLength(3);
  expect(kept[0].status).toBe("JOINED");
});

it("brings recorded like lines back for someone returning to the live", () => {
  const { replayReactionRows } = require("../../libs/live-chat-moments");
  const rows = replayReactionRows([
    { status: "JOINED", address: "0xamy", createdAt: 0 },
    { status: "REACTION", address: "0xbob", createdAt: 1000, user: { username: "bob" }, meta: { reactionType: "HEART", taps: 6 } },
    { status: "REACTION", address: "0xbob", createdAt: 2000, meta: { reactionType: "HEART", taps: 4 } },
    { status: "TIP", address: "0xbob", createdAt: 9000, meta: { amount: 5 } },
    { status: "REACTION", address: "0xbob", createdAt: 9500, meta: { reactionType: "HEART" } },
  ]);
  expect(rows.map((r: any) => r.status)).toEqual(["JOINED", "REACTION", "TIP", "REACTION"]);
  expect(rows[1].meta).toMatchObject({ taps: 10, emoji: "❤️" });
  expect(rows[1].user.username).toBe("bob");
  expect(rows[3].meta.taps).toBe(1);
});
