import { dmActions, dmState } from "../../store/dm.store";

describe("upsertMessages keeps your own line yours", () => {
  it("does not let a bare sender or 'other' replace your name and side", () => {
    const conv = "conv-upsert-sender";
    dmActions.upsertMessages(conv, [{
      _id: "m1", author: "me", msgType: "media", content: "", createdAt: "2026-12-19T02:00:00Z",
      sender: { _id: "u1", username: "mal", address: "0xabc", displayName: "Mal" },
    } as any]);
    dmActions.upsertMessages(conv, [{
      _id: "m1", author: "other", msgType: "media", content: "", createdAt: "2026-12-19T02:00:00Z",
      sender: { _id: "u1" }, uploadStatus: "success",
    } as any]);
    const line = dmState.messagesByConversation[conv].find((m) => m._id === "m1")!;
    expect(line.author).toBe("me");
    expect((line.sender as any).displayName).toBe("Mal");
    expect(line.uploadStatus).toBe("success");
  });
});
