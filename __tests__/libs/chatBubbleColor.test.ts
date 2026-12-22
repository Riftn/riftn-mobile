import { CHAT_BUBBLE_COLORS, CHAT_BUBBLE_HEX, bubbleInk } from "../../libs/chat-bubble-color";

describe("chat bubble colours", () => {
  it("offers six colours, each with white text that reads", () => {
    expect(CHAT_BUBBLE_COLORS).toHaveLength(6);
    for (const color of CHAT_BUBBLE_COLORS) expect(bubbleInk(CHAT_BUBBLE_HEX[color])).toBe("#ffffff");
  });

  it("turns to dark text on a pale colour", () => {
    expect(bubbleInk("#fde68a")).toBe("#0b0b0c");
  });
});
