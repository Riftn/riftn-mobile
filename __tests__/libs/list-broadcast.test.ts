jest.mock("expo-crypto", () => ({ digestStringAsync: jest.fn(async (_a: string, s: string) => s), CryptoDigestAlgorithm: { SHA256: "SHA-256" } }));
jest.mock("../../libs/api.client", () => ({ apiClient: { post: jest.fn() } }));
jest.mock("../../libs/dm-e2ee/keys", () => ({ prepareOutgoing: jest.fn() }));
jest.mock("../../libs/dm-send-confirmation", () => ({ confirmDmSend: jest.fn() }));

import { broadcastText, normaliseForHash, uniqueRecipients } from "../../libs/list-broadcast";

const a = (n: number) => "0x" + n.toString(16).padStart(40, "0");

describe("list broadcasts", () => {
  it("puts the note above the shared link", () => {
    expect(broadcastText("share", " Look ", "https://riftn.com/app/post/1")).toBe("Look\nhttps://riftn.com/app/post/1");
    expect(broadcastText("message", "  hi  ")).toBe("hi");
  });
  it("counts people once and leaves the sender out", () => {
    expect(uniqueRecipients([a(1), a(1).toUpperCase().replace("0X", "0x"), a(2), "junk", a(3)], a(3))).toEqual([a(1), a(2)]);
  });
  it("treats spacing and case as the same message", () => {
    expect(normaliseForHash("message", "Hello  World")).toBe(normaliseForHash("message", "hello world"));
    expect(normaliseForHash("message", "hi")).not.toBe(normaliseForHash("share", "hi"));
  });
});
