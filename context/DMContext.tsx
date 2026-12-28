import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useUser, useAuthState, useAuthActions } from "./AuthContext";
import { queryClient } from '../config/queryClient';
import { patchTipBadges, publishTipBadges, type TipBadgeAccount } from '../libs/tip-badges';
import { useWebSocketApi } from "./WebSocketContext";
import { DMSocketEvent } from "../services/enums/dm-socket-events.enum";
import {
  dmActions,
  dmState,
  hydrateDmFromStorage,
  useDmContacts,
  useDmMessages,
  clearDmStore,
  clearDmStorage,
  dmGeneration,
  isDmAccount,
  setDmCacheKey,
} from "../store/dm.store";
import { getContactsByAddress, getMessages } from "../services/dm/dm.api";
import type {
  DmConversation,
  DmMessage,
  ID,
  EditMessageResponse,
  DeleteMessageResponse,
  ReadReceiptResponse,
  DownloadReceiptResponse,
} from "../services/dm/dm.types";
import { createLogger } from "../libs/logger";
import { isEncryptedContent } from "../libs/dm-e2ee/crypto";
import { decryptFromPeer, loadIdentity, onIdentityChange, splitOpenedContent, syncPublishedKey } from "../libs/dm-e2ee/keys";
import { clearDecryptedMediaCache } from "../libs/dm-e2ee/media-files";
import { decryptIncoming, peerAddressForConversation } from "../libs/dm-e2ee/peer";

/** Safely extract a plain string ID from either a raw string or a populated Mongoose document. */
function resolveConvId(...vals: unknown[]): string {
  for (const v of vals) {
    if (!v) continue;
    if (typeof v === 'string') return v;
    if (typeof v === 'object' && (v as any)._id) return String((v as any)._id);
  }
  return '';
}

export type LoadMessagesOptions = { q?: string; skip?: number; limit?: number };

interface DMContextValue {
  conversations: DmConversation[];
  contactsLoading: boolean;
  contactsError: string | null;
  refreshContacts: () => Promise<void>;
  loadMessages: (conversationId: ID, opts?: LoadMessagesOptions) => Promise<DmMessage[]>;
  useMessages: typeof useDmMessages;
}

const DMContext = createContext<DMContextValue | null>(null);


export const DMProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const log = useMemo(() => createLogger("DMProvider"), []);
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const ws = useWebSocketApi();
  const { patchUser } = useAuthActions();

  useEffect(() => ws.on(DMSocketEvent.BadgeBalanceUpdated, (account: TipBadgeAccount) => {
    if (account.address?.toLowerCase() !== user?.address?.toLowerCase()) return;
    queryClient.setQueriesData({}, (data: unknown) => patchTipBadges(data, [account]));
    publishTipBadges([account]);
    void patchUser({ badgeBalance: account.badgeBalance, stakedDHB: account.badgeBalance, badgeLock: account.badgeLock } as any);
  }), [ws, user?.address, patchUser]);

  const address = useMemo(
    () => ((user as any)?.walletAddress || (user as any)?.address || "").toLowerCase(),
    [user],
  );
  const userId = ((user as any)?._id || (user as any)?.id) as string | undefined;

  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const fetchingRef = useRef<number | null>(null);
  const socketBoundRef = useRef(false);

  // Refs for stable socket closure access
  const userIdRef = useRef(userId);
  const addressRef = useRef(address);
  useEffect(() => { userIdRef.current = userId; }, [userId]);
  useEffect(() => { addressRef.current = address; }, [address]);


  // Decrypted attachments are plaintext on disk: drop them when the account
  // that opened them signs out or another one signs in. Not on a cold start
  // (no account yet), or every launch would re-download them all.
  const mediaOwnerRef = useRef<string | null>(null);
  useEffect(() => {
    const owner = isSignedIn && address ? address : null;
    if (mediaOwnerRef.current && mediaOwnerRef.current !== owner) {
      clearDecryptedMediaCache().catch(() => {});
    }
    mediaOwnerRef.current = owner;
  }, [isSignedIn, address]);

  useEffect(() => {
    if (!isSignedIn || !address) {
      setContactsLoading(false);
      setContactsError(null);
      setDmCacheKey(null);
      clearDmStore();
      return;
    }
    setDmCacheKey(address);
    const owner = dmGeneration();
    (async () => {
      try {
        clearDmStore();
        await hydrateDmFromStorage(address);
        log.info("hydrate:done", { address: address.slice(0, 8) });
      } catch (e) {
        log.warn("hydrate:error", e);
      }
      // Silent: only loads a key already in the keychain. The first-time
      // signature prompt belongs to the chat screen, not app start.
      try {
        if (owner === dmGeneration() && await loadIdentity(address) && owner === dmGeneration()) syncPublishedKey().catch(() => {});
      } catch (e) {
        log.warn("e2ee:load", e);
      }
    })();
  }, [isSignedIn, address, log]);


  useEffect(() => {
    if (!isSignedIn || !address || socketBoundRef.current) return;
    socketBoundRef.current = true;
    const owner = dmGeneration();
    const unsubs: Array<() => void> = [];

    /** Infer author for any incoming message payload. */
    const inferAuthor = (raw: any): "me" | "other" => {
      if (raw?.author === "me" || raw?.author === "other") return raw.author;
      const senderId = String(raw?.sender?._id || raw?.sender || raw?.senderId || "");
      const senderAddr = String(raw?.sender?.address || raw?.address || "").toLowerCase();
      const meId = String(userIdRef.current || "");
      const meAddr = String(addressRef.current || "");
      if ((meId && senderId === meId) || (meAddr && senderAddr === meAddr)) return "me";
      return "other";
    };

    unsubs.push(
      ws.on(DMSocketEvent.SendMessage, (payload: any) => {
        if (owner !== dmGeneration()) return;
        try {
          const cId = resolveConvId(payload?.conversation, payload?.dmId);
          if (!cId) return;
          const author = inferAuthor(payload);
          // Real-time new messages we sent haven't been read by the receiver yet.
          // Server may return isRead:true (sender read their own msg) — override.
          const isRead = author === "me" ? false : payload.isRead;
          // Bump the conversation's unread counter for freshly received
          // messages so the DM tab badge updates live. Must run before the
          // upsert (its guard skips messages already in the store). The open
          // chat resets itself via ChatScreen's markAllRead.
          if (author === "other" && !isRead) {
            dmActions.incrementUnread(cId, String(payload?._id || payload?.id || ""));
          }
          // Decrypt before the store sees it — bubbles, previews and the
          // optimistic reconcile all read `content` straight from the store.
          void decryptIncoming(cId, addressRef.current, [{ ...payload, author, isRead }])
            .then((msgs) => { if (owner === dmGeneration()) dmActions.upsertMessages(cId, msgs); })
            .catch((err) => log.error("SendMessage decrypt", err));
        } catch (err) {
          log.error("SendMessage handler", err);
        }
      }),
    );

    unsubs.push(
      ws.on(DMSocketEvent.CreateAndStart, (resp: any) => {
        if (owner !== dmGeneration()) return;
        try {
          const data = resp?.data || resp;
          if (data) dmActions.upsertContacts([data as DmConversation]);
        } catch (err) {
          log.error("CreateAndStart handler", err);
        }
      }),
    );

    unsubs.push(
      ws.on(DMSocketEvent.EditMessage, (payload: EditMessageResponse) => {
        if (owner !== dmGeneration()) return;
        try {
          if (isEncryptedContent(payload?.content)) {
            const peer = peerAddressForConversation(payload.dmId, addressRef.current);
            void (peer ? decryptFromPeer(peer, payload.content) : Promise.resolve(null)).then((plain) => {
              // An edit never carries an attachment's descriptor; never show one.
              if (owner !== dmGeneration()) return;
              dmActions.applyEdit({ ...payload, content: plain === null ? "" : splitOpenedContent(plain).content });
            });
            return;
          }
          dmActions.applyEdit(payload);
          log.debug("EditMessage applied", { dmId: payload.dmId, messageId: payload.messageId });
        } catch (err) {
          log.error("EditMessage handler", err);
        }
      }),
    );

    unsubs.push(
      ws.on(DMSocketEvent.DeleteMessage, (payload: DeleteMessageResponse) => {
        if (owner !== dmGeneration()) return;
        try {
          dmActions.removeMessage(payload);
          log.debug("DeleteMessage applied", payload);
        } catch (err) {
          log.error("DeleteMessage handler", err);
        }
      }),
    );

    // A 1:1 chat deleted for both (by the other person, or by you on another
    // device) leaves the saved list wherever you are in the app, not only
    // while the Messages screen is open.
    unsubs.push(
      ws.on(DMSocketEvent.ConversationDeleted, (payload: { dmId?: string; forEveryone?: boolean }) => {
        if (owner !== dmGeneration()) return;
        if (payload?.forEveryone && payload.dmId) dmActions.removeConversation(payload.dmId);
      }),
    );

    unsubs.push(
      ws.on(DMSocketEvent.ForwardMessage, (payload: any) => {
        if (owner !== dmGeneration()) return;
        try {
          const cId = resolveConvId(payload?.conversation, payload?.targetDmId, payload?.dmId);
          if (cId) {
            void decryptIncoming(cId, addressRef.current, [{ ...payload, author: inferAuthor(payload) }])
              .then((msgs) => { if (owner === dmGeneration()) dmActions.upsertMessages(cId, msgs); });
          }
          log.debug("ForwardMessage", { cId });
        } catch (err) {
          log.error("ForwardMessage handler", err);
        }
      }),
    );

    unsubs.push(
      ws.on(DMSocketEvent.readReceipt, (payload: ReadReceiptResponse) => {
        if (owner !== dmGeneration()) return;
        try {
          const meId = userIdRef.current;
          log.info("[TICK_DEBUG] DMContext readReceipt", {
            dmId: payload.dmId,
            readBy: payload.readBy,
            meId,
            isSelf: meId ? String(payload.readBy) === String(meId) : "no-meId",
          });
          if (meId && String(payload.readBy) === String(meId)) return;
          log.info("[TICK_DEBUG] DMContext applying applyReadReceipt (peer read our msgs)");
          dmActions.applyReadReceipt(payload);
        } catch (err) {
          log.error("readReceipt handler", err);
        }
      }),
    );

    unsubs.push(
      ws.on(DMSocketEvent.downloadReceipt, (payload: DownloadReceiptResponse) => {
        if (owner !== dmGeneration()) return;
        try {
          dmActions.applyDownloadReceipt(payload);
        } catch (err) {
          log.error("downloadReceipt handler", err);
        }
      }),
    );

    unsubs.push(
      ws.on(DMSocketEvent.JobMessageId, (payload: any) => {
        if (owner !== dmGeneration()) return;
        try {
          const raw = payload?.message || payload;
          const cId = resolveConvId(raw?.conversation, payload?.dmId);
          const msgId = String(raw?._id || "");
          if (!cId || !msgId) return;
          void decryptIncoming(cId, addressRef.current, [{ ...raw, author: inferAuthor(raw) }])
            .then((msgs) => { if (owner === dmGeneration()) dmActions.upsertMessages(cId, msgs); });
        } catch (err) {
          log.error("JobMessageId handler", err);
        }
      }),
    );

    unsubs.push(
      ws.on(DMSocketEvent.DmFeePayment, (p: any) => log.info("DmFeePayment", p)),
    );
    unsubs.push(
      ws.on(DMSocketEvent.TipSend, (p: any) => log.info("TipSend", p)),
    );
    unsubs.push(
      ws.on(DMSocketEvent.TipUpdate, (p: any) => log.info("TipUpdate", p)),
    );

    unsubs.push(ws.on(DMSocketEvent.ReConnect, () => log.info("DM ReConnect")));
    unsubs.push(ws.on(DMSocketEvent.Error, (e: any) => log.warn("DM Error", e)));

    return () => {
      unsubs.forEach((u) => { try { u(); } catch {} });
      socketBoundRef.current = false;
    };
  }, [ws, log, address, isSignedIn]);


  const refreshContacts = useCallback(async () => {
    const owner = dmGeneration();
    if (!isSignedIn || !address || !isDmAccount(address) || fetchingRef.current === owner) return;
    fetchingRef.current = owner;
    setContactsLoading(true);
    setContactsError(null);
    try {
      const before = Object.keys(dmState.contactsById);
      const contacts = await getContactsByAddress(address);
      if (owner !== dmGeneration()) return;
      if (Array.isArray(contacts)) {
        dmActions.upsertContacts(contacts);
        // The server's list is the whole list, so anything it left out is gone.
        dmActions.pruneContacts(before, contacts.map((c) => c._id));
        // The embedded previews are the newest lines of each thread; open the
        // encrypted ones now that the contact rows (and so the peers) are known.
        await Promise.all(
          contacts.map(async (c) => {
            if (!Array.isArray(c.messages) || !c.messages.length) return;
            const msgs = await decryptIncoming(c._id, address, c.messages);
            if (owner === dmGeneration() && msgs !== c.messages) dmActions.upsertMessages(c._id, msgs);
          }),
        );
      }
      log.info("contacts:fetched", { count: contacts?.length || 0 });
    } catch (e: any) {
      log.error("contacts:error", e);
      if (owner === dmGeneration()) setContactsError(e?.message || "Failed to fetch contacts");
    } finally {
      if (owner === dmGeneration()) {
        setContactsLoading(false);
        fetchingRef.current = null;
      }
    }
  }, [isSignedIn, address, log]);

  // Auto-refresh
  useEffect(() => {
    if (isSignedIn && address) refreshContacts();
  }, [isSignedIn, address, refreshContacts]);

  // Once the encryption identity comes online (first signature on this
  // device), previews fetched before it are sitting in the store unopened.
  useEffect(() => onIdentityChange(() => { void refreshContacts(); }), [refreshContacts]);


  const loadMessages = useCallback(
    async (conversationId: ID, opts: LoadMessagesOptions = {}): Promise<DmMessage[]> => {
      if (!isSignedIn || !address || !isDmAccount(address)) return [];
      const owner = dmGeneration();
      try {
        const resp = await getMessages(conversationId, {
          address,
          q: opts.q,
          skip: opts.skip,
          limit: opts.limit,
        });
        if (owner !== dmGeneration()) return [];
        const msgs = resp?.messages || [];
        if (msgs.length) {
          const normalized = msgs.map((m: any) => {
            if (m.author === "me" || m.author === "other") return m;
            const senderId = String(m?.sender?._id || m?.sender || "");
            const senderAddr = String(m?.sender?.address || "").toLowerCase();
            const mine =
              (userId && senderId === userId) ||
              (address && senderAddr === address);
            return { ...m, author: mine ? "me" : "other" };
          });
          const opened = await decryptIncoming(conversationId, address, normalized);
          if (owner !== dmGeneration()) return [];
          dmActions.upsertMessages(conversationId, opened);
          return opened;
        }
        return [];
      } catch (e: any) {
        log.error("loadMessages:error", e);
        return [];
      }
    },
    [isSignedIn, address, userId, log],
  );


  const conversations = useDmContacts();

  const value = useMemo<DMContextValue>(
    () => ({
      conversations,
      contactsLoading,
      contactsError,
      refreshContacts,
      loadMessages,
      useMessages: useDmMessages,
    }),
    [conversations, contactsLoading, contactsError, refreshContacts, loadMessages],
  );

  return <DMContext.Provider value={value}>{children}</DMContext.Provider>;
};


export function useDMContext(): DMContextValue {
  const ctx = useContext(DMContext);
  if (!ctx) throw new Error("useDMContext must be used within DMProvider");
  return ctx;
}

/** Asks for the inbox again, only when it could not be read. For a sheet that lists its people anywhere in the app. */
export function useRetryContacts(): (() => Promise<void>) | undefined {
  const ctx = useContext(DMContext);
  return ctx?.contactsError ? ctx.refreshContacts : undefined;
}

/** The inbox is on its way for the first time. For the same sheets. */
export function useContactsLoading(): boolean {
  return !!useContext(DMContext)?.contactsLoading;
}

/** @deprecated — use useDMContext() */
export const useDM = useDMContext;
