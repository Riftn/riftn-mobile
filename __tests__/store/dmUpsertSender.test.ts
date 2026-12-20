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

describe("DM deletion", () => {
  const message = {
    _id: "m", sender: "user", author: "me", createdAt: "2026-01-01T00:00:00Z",
    content: "private", mediaUrls: [{ url: "private" }], encMedia: { key: "private" },
    original: { content: "private" }, replyTo: { _id: "other", content: "private" },
  } as any;

  it("keeps one safe marker across echoes, edits and stale previews", () => {
    const dmId = "delete-both";
    const contact = { _id: dmId, messages: [message] } as any;
    dmActions.upsertContacts([contact]);
    dmActions.upsertMessages(dmId, [{ ...message, _id: "reply", content: "ok", replyTo: message, mediaUrls: [], encMedia: null, original: null }]);
    dmActions.removeMessage({ dmId, messageId: "m" });
    dmActions.removeMessage({ dmId, messageId: "m" });
    dmActions.applyEdit({ dmId, messageId: "m", content: "private" } as any);
    dmActions.upsertMessages(dmId, [message]);
    dmActions.upsertContacts([contact]);
    const lines = dmState.messagesByConversation[dmId];
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ _id: "m", author: "me", isDeleted: true, content: "", mediaUrls: [] });
    expect(lines[1]).toMatchObject({ content: "ok", replyTo: null });
    expect(JSON.stringify([lines, dmState.contactsById[dmId]])).not.toContain("private");
  });

  it("removes a hidden or expired line and keeps an opened photo distinct", () => {
    const dmId = "delete-scope";
    const event = { dmId, messageId: "m" };
    dmActions.upsertMessages(dmId, [message]);
    dmActions.removeMessage({ ...event, reason: "destruct" });
    expect(dmState.messagesByConversation[dmId]).toEqual([]);
    dmActions.upsertMessages(dmId, [message]);
    dmActions.removeMessage({ ...event, reason: "destruct", marker: true, destruct: { mode: "view", kind: "image" } });
    expect(dmState.messagesByConversation[dmId][0].destruct?.marker).toBe(true);
    expect(JSON.stringify(dmState.messagesByConversation[dmId])).not.toContain("private");
    dmActions.removeMessage({ ...event, forMe: true });
    expect(dmState.messagesByConversation[dmId]).toEqual([]);
  });
});
