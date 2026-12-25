import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { clearDmStore, dmActions, dmState, useDmMessages, useOptimisticMessages } from "../../store/dm.store";
import type { DmMessage } from "../../services/dm/dm.types";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));

afterEach(() => clearDmStore());

it("does not publish a second thread update for an identical reaction echo", () => {
  dmState.messagesByConversation.chat = [{ _id: "a" }, { _id: "b" }] as unknown as DmMessage[];
  const first = dmState.messagesByConversation.chat[0];
  const apply = (reactions: Record<string, string[]>) =>
    dmActions.applyReactions({ dmId: "chat", messageId: "b", reactions });
  apply({ "🔥": ["me"], "👍": ["them"] });
  const optimistic = dmState.messagesByConversation.chat;
  expect(optimistic[0]).toBe(first);
  apply({ "👍": ["them"], "🔥": ["me"] });
  expect(dmState.messagesByConversation.chat).toBe(optimistic);
  apply({ "🔥": ["another"], "👍": ["them"] });
  expect(dmState.messagesByConversation.chat[1].reactions?.["🔥"]).toEqual(["another"]);
  expect(dmState.messagesByConversation.chat[0]).toBe(first);
  apply({});
  expect(dmState.messagesByConversation.chat[1].reactions).toEqual({});
});

it("keeps a reaction sent from here on the line until the server answers, and undoes it on refusal", () => {
  dmState.messagesByConversation.chat = [{ _id: "a", content: "hi", reactions: { "👍": ["them"] } }] as unknown as DmMessage[];
  dmActions.reactLocally({ dmId: "chat", messageId: "a", reactions: { "👍": ["them"], "❤️": ["me"] } });
  expect(dmState.messagesByConversation.chat[0].reactions?.["❤️"]).toEqual(["me"]);
  // A copy fetched before the server saw the tap.
  dmActions.upsertMessages("chat", [{ _id: "a", content: "hi", reactions: { "👍": ["them"] } } as unknown as DmMessage]);
  expect(dmState.messagesByConversation.chat[0].reactions?.["❤️"]).toEqual(["me"]);
  expect(dmActions.hasLocalReactions("chat")).toBe(true);
  dmActions.undoLocalReactions("chat");
  expect(dmState.messagesByConversation.chat[0].reactions).toEqual({ "👍": ["them"] });
  expect(dmActions.hasLocalReactions("chat")).toBe(false);

  dmActions.reactLocally({ dmId: "chat", messageId: "a", reactions: { "👍": ["them"], "❤️": ["me"] } });
  dmActions.applyReactions({ dmId: "chat", messageId: "a", reactions: { "👍": ["them"], "❤️": ["me"] } });
  expect(dmActions.hasLocalReactions("chat")).toBe(false);
  // Confirmed: the server's copy is the truth again.
  dmActions.upsertMessages("chat", [{ _id: "a", content: "hi", reactions: {} } as unknown as DmMessage]);
  expect(dmState.messagesByConversation.chat[0].reactions).toEqual({});
});

it("keeps both lists through a composer render and observes the next real change", () => {
  dmState.messagesByConversation.chat = [{ _id: "a", content: "first" }, { _id: "b", content: "second" }] as unknown as DmMessage[];
  let messages!: DmMessage[];
  let pending!: DmMessage[];
  function Thread({ reply }: { reply?: string }) {
    messages = useDmMessages("chat");
    pending = useOptimisticMessages("chat");
    return <>{reply}{messages[1].reactions?.["🔥"]?.length ?? 0}</>;
  }
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<Thread />); });
  const original = messages;
  const originalPending = pending;
  act(() => { tree.update(<Thread reply="a" />); });
  expect(messages).toBe(original);
  expect(pending).toBe(originalPending);
  act(() => {
    dmActions.applyReactions({ dmId: "chat", messageId: "b", reactions: { "🔥": ["me"] } });
    tree.update(<Thread reply="b" />);
  });
  expect(messages).not.toBe(original);
  expect(messages[1].reactions?.["🔥"]).toEqual(["me"]);
  expect(pending).toBe(originalPending);
  act(() => tree.unmount());
});
