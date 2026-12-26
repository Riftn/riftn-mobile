import { CHAT_BUBBLE_BASE, CHAT_BUBBLE_LIGHT, CHAT_BUBBLE_HEX, bubbleInk } from "../../libs/chat-bubble-color";

describe("chat bubble colours", () => {
  it("offers six colours, each with white text that reads", () => {
    expect(CHAT_BUBBLE_BASE).toHaveLength(6);
    for (const color of CHAT_BUBBLE_BASE) expect(bubbleInk(CHAT_BUBBLE_HEX[color])).toBe("#ffffff");
  });

  it("offers a pale shade of each, with dark text that reads", () => {
    expect(CHAT_BUBBLE_LIGHT).toEqual(CHAT_BUBBLE_BASE.map((color) => `${color}-light`));
    for (const color of CHAT_BUBBLE_LIGHT) expect(bubbleInk(CHAT_BUBBLE_HEX[color])).toBe("#0b0b0c");
  });

  it("turns to dark text on a pale colour", () => {
    expect(bubbleInk("#fde68a")).toBe("#0b0b0c");
  });
});
