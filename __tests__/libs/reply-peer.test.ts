import { replyPeer } from "../../libs/reply-peer";

const ME = "0x" + "1".repeat(40);
const PEER = "0x" + "2".repeat(40);
const chat = (extra: object = {}) => ({
  _id: "c1",
  participants: [{ participant: { address: ME } }, { participant: { address: PEER, username: "ana" } }],
  ...extra,
}) as any;

describe("replyPeer", () => {
  it("finds the other person when the server leaves the chat type out", () => {
    expect(replyPeer(chat(), "c1", ME)?.address).toBe(PEER);
    expect(replyPeer(chat({ conversationType: "dm" }), "c1", ME, PEER)?.address).toBe(PEER);
  });
  it("still refuses a group, another chat or another sender", () => {
    expect(replyPeer(chat({ conversationType: "group" }), "c1", ME)).toBeNull();
    expect(replyPeer(chat(), "c2", ME)).toBeNull();
    expect(replyPeer(chat(), "c1", ME, "0x" + "3".repeat(40))).toBeNull();
  });
});
