import { appendReaction, confirmChatTip } from "../../libs/live-chat-moments";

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
