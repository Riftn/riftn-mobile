import {
  autoChatColour, chatColourMode, isChatColourMode, parseChatColour, personBubble, personChatColour, personNameColour,
} from "../libs/chat-people-colours";

const A = "0x1111111111111111111111111111111111111111";

describe("colours in Public Chat", () => {
  it("starts on Bubbles in Colourful and Off elsewhere, until you pick", () => {
    expect(chatColourMode(null, true)).toBe("bubbles");
    expect(chatColourMode(null, false)).toBe("off");
    expect(chatColourMode("off", true)).toBe("off");
    expect(chatColourMode("names", false)).toBe("names");
    expect(isChatColourMode("rainbow")).toBe(false);
  });

  it("gives an address the same colour as the website does", () => {
    // Web checks these same three (src/lib/chat-people-colours.test.ts).
    expect([A, "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd", "0x52908400098527886e0f7030069857d2e4169ee7"].map(autoChatColour)).toEqual(["teal", "blue", "teal"]);
    expect(autoChatColour(A.toUpperCase())).toBe(autoChatColour(A));
  });

  it("shows a saved pick, your newest one first", () => {
    expect(parseChatColour("#fff")).toBeNull();
    expect(personChatColour(A, "pink")).toBe("pink");
    expect(personChatColour(A, "nope")).toBe("teal");
    expect(personChatColour(A, "pink", { pick: "blue", onDevice: null })).toBe("blue");
    expect(personChatColour(A, "pink", { pick: null, onDevice: "blue" })).toBe("teal");
    expect(personChatColour(A, null, { pick: undefined, onDevice: "green" })).toBe("green");
  });

  it("paints a deeper bubble over a scene and a pale one on a light page", () => {
    expect(personBubble("teal", "dark").fill).toBe("rgba(15,118,110,0.44)");
    expect(personBubble("teal", "colourful").fill).toBe("rgba(15,118,110,0.62)");
    expect(personBubble("teal", "light").fill).toBe("rgba(15,118,110,0.13)");
    expect(personBubble("teal", "picture").fill).toBe("rgba(11,85,79,0.8)");
    expect(personNameColour("teal", "dark")).toBe("#5eead4");
    expect(personNameColour("teal", "light")).toBe("rgba(11,87,81,1)");
  });
});
