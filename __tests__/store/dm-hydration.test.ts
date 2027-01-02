import AsyncStorage from "@react-native-async-storage/async-storage";
import { clearDmStore, dmActions, dmState, hydrateDmFromStorage, setDmCacheKey } from "../../store/dm.store";

it("keeps an earlier account's delayed cache out of the active inbox", async () => {
  let finish!: (value: string) => void;
  setDmCacheKey("alice");
  jest.spyOn(AsyncStorage, "getItem").mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const late = hydrateDmFromStorage("alice");
  setDmCacheKey("bob");
  clearDmStore();
  await hydrateDmFromStorage("bob");
  finish(JSON.stringify({ contactsById: { private: { _id: "private" } } }));
  await late;
  expect(dmState.contactsById).toEqual({});
  setDmCacheKey(null);
});

it("drops chats the server no longer lists, saved or seen before the fetch", async () => {
  setDmCacheKey("carol");
  clearDmStore();
  jest.spyOn(AsyncStorage, "getItem").mockResolvedValueOnce(
    JSON.stringify({ contactsById: { kept: { _id: "kept" }, gone: { _id: "gone" } } }),
  );
  await hydrateDmFromStorage("carol");
  dmState.contactsById.seen = { _id: "seen" } as any;
  const before = Object.keys(dmState.contactsById).filter((id) => id !== "gone");
  // A chat that arrives while the fetch is out is not in `before` and stays.
  dmState.contactsById.arrived = { _id: "arrived" } as any;
  dmActions.upsertContacts([{ _id: "kept" } as any]);
  dmActions.pruneContacts(before, ["kept"]);
  expect(Object.keys(dmState.contactsById).sort()).toEqual(["arrived", "kept"]);
  setDmCacheKey(null);
});

it("keeps a deleted chat out when the saved list loads after the fetch", async () => {
  setDmCacheKey("dave");
  clearDmStore();
  let finish!: (value: string) => void;
  jest.spyOn(AsyncStorage, "getItem").mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const late = hydrateDmFromStorage("dave");
  dmActions.upsertContacts([{ _id: "kept" } as any]);
  dmActions.pruneContacts([], ["kept"]);
  finish(JSON.stringify({ contactsById: { kept: { _id: "kept" }, gone: { _id: "gone" } } }));
  await late;
  expect(Object.keys(dmState.contactsById)).toEqual(["kept"]);
  setDmCacheKey(null);
});

it("keeps a local deletion out of a late cache load only for that account", async () => {
  const row = { _id: "same", content: "private" };
  const saved = JSON.stringify({ messagesByConversation: { thread: [row] } });
  setDmCacheKey("first");
  clearDmStore();
  dmActions.removeMessage({ dmId: "thread", messageId: "same", forMe: true });
  dmActions.pruneContacts([], ["thread"]);
  jest.spyOn(AsyncStorage, "getItem").mockResolvedValueOnce(saved);
  await hydrateDmFromStorage("first");
  expect(dmState.messagesByConversation.thread).toEqual([]);

  setDmCacheKey("second");
  jest.spyOn(AsyncStorage, "getItem").mockResolvedValueOnce(saved);
  await hydrateDmFromStorage("second");
  expect(dmState.messagesByConversation.thread).toEqual([row]);
  setDmCacheKey(null);
});

it("redacts legacy socket deletes before hydration and after restarting the account", async () => {
  const dmId = "thread";
  const row = { _id: "gone", content: "private" };
  const contact = { _id: dmId, messages: [row] };
  setDmCacheKey("owner");
  clearDmStore();
  dmActions.removeMessage({ dmId, _id: row._id });
  dmActions.removeMessage({ dmId, messageId: "hidden", forMe: true });
  dmActions.upsertMessages(dmId, [{ _id: "live", content: "new" } as any]);
  jest.spyOn(AsyncStorage, "getItem").mockResolvedValueOnce(JSON.stringify({
    contactsById: { thread: contact }, messagesByConversation: { thread: [row] },
  }));
  const write = jest.spyOn(AsyncStorage, "setItem");
  await hydrateDmFromStorage("owner");
  expect(JSON.stringify(dmState)).not.toContain("private");
  expect(dmState.messagesByConversation.thread.some(m => m._id === "live")).toBe(true);
  setDmCacheKey(null);
  const saved = write.mock.calls[write.mock.calls.length - 1][1];
  setDmCacheKey("owner");
  clearDmStore();
  jest.spyOn(AsyncStorage, "getItem").mockResolvedValueOnce(saved);
  await hydrateDmFromStorage("owner");
  dmActions.upsertContacts([contact as any]);
  dmActions.upsertMessages(dmId, [row, { ...row, _id: "hidden" }] as any);
  expect(JSON.stringify(dmState)).not.toContain("private");
  expect(dmState.messagesByConversation.thread.find(m => m._id === "gone")?.isDeleted).toBe(true);
  expect(dmState.messagesByConversation.thread.some(m => m._id === "hidden")).toBe(false);
  setDmCacheKey(null);
});
