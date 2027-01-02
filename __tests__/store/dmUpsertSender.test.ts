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

it("keeps a completed voice note when an older upload response and preview arrive", () => {
  const id = "voice-race";
  const ready = { _id: "v", msgType: "voice", voiceDuration: 320, uploadStatus: "success",
    mediaUrls: [{ url: "recording" }], encMedia: { kind: "audio" } } as any;
  const pending = { ...ready, uploadStatus: "pending", mediaUrls: [], encMedia: null };
  dmActions.upsertMessages(id, [ready]);
  dmActions.upsertMessages(id, [pending]);
  expect(dmState.messagesByConversation[id][0]).toMatchObject(ready);
  dmActions.upsertContacts([{ _id: id, messages: [pending] } as any]);
  expect(dmState.messagesByConversation[id][0]).toMatchObject(ready);
  dmActions.upsertMessages(id, [{ ...pending, isDeleted: true }]);
  expect(dmState.messagesByConversation[id][0].mediaUrls).toEqual([]);
});

describe("DM deletion", () => {
  const message = {
    _id: "m", sender: "user", author: "me", createdAt: "2026-01-01T00:00:00Z",
    content: "private", mediaUrls: [{ url: "private" }], encMedia: { key: "private" },
    original: { content: "private" }, replyTo: { _id: "other", content: "private" },
  } as any;

  it("keeps only a safe marker across echoes, edits and stale previews", () => {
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
    expect(lines[1]).toMatchObject({ _id: "reply", content: "ok", replyTo: null });
    expect(dmState.contactsById[dmId].messages).toMatchObject([{ _id: "m", isDeleted: true, content: "" }]);
    expect(JSON.stringify([lines, dmState.contactsById[dmId]])).not.toContain("private");
  });

  it("removes a hidden or expired line and keeps an opened photo distinct", () => {
    const dmId = "delete-scope";
    const event = { dmId, messageId: "m" };
    dmActions.upsertMessages(dmId, [{ ...message, _id: "expired" }]);
    dmActions.removeMessage({ ...event, messageId: "expired", reason: "destruct" });
    expect(dmState.messagesByConversation[dmId]).toEqual([]);
    dmActions.upsertMessages(dmId, [message]);
    dmActions.removeMessage({ ...event, reason: "destruct", marker: true, destruct: { mode: "view", kind: "image" } });
    expect(dmState.messagesByConversation[dmId][0].destruct?.marker).toBe(true);
    expect(JSON.stringify(dmState.messagesByConversation[dmId])).not.toContain("private");
    dmActions.removeMessage({ ...event, forMe: true });
    expect(dmState.messagesByConversation[dmId]).toEqual([]);
  });

  it("redacts deleted history and its quotes without affecting a different chat", () => {
    const id = "deleted-history";
    dmActions.upsertMessages(id, [message]);
    dmActions.upsertMessages(id, [
      { ...message, isDeleted: true },
      { _id: "reply", createdAt: "2026-01-01T00:01:00Z", replyTo: message } as any,
    ]);
    expect(dmState.messagesByConversation[id]).toMatchObject([
      { _id: "m", isDeleted: true, content: "", mediaUrls: [] },
      { _id: "reply", replyTo: null },
    ]);
    expect(JSON.stringify(dmState.messagesByConversation[id])).not.toContain("private");
    dmActions.upsertMessages("unrelated", [message]);
    expect(dmState.messagesByConversation.unrelated[0].content).toBe("private");
  });
});

it("reconciles only the refreshed window after a missed delete", () => {
  const id = "reconnect";
  const line = (_id: string, time: number) => ({ _id, createdAt: new Date(time).toISOString() } as any);
  dmActions.upsertMessages(id, [line("older", 1), line("gone", 3), line("live", 500001)]);
  dmActions.recoverMessageHead(id, [line("new", 4), line("boundary", 2)], 2, 500000);
  expect(dmState.messagesByConversation[id].map(m => m._id)).toEqual(["older", "boundary", "new", "live"]);
  dmActions.recoverMessageHead(id, [], 2, 500000);
  expect(dmState.messagesByConversation[id].map(m => m._id)).toEqual(["live"]);
});
