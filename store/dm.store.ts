import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMemo } from "react";
import { proxy, subscribe, useSnapshot } from "valtio";
import { cancelPendingDeletes } from "../libs/undoable-delete";
import type {
  ID,
  DmConversation,
  DmMessage,
  DmPeerPolicy,
  DmFee,
  OptimisticMessage,
  EditMessageResponse,
  ReactionUpdatedPayload,
  DeleteMessageResponse,
  ReadReceiptResponse,
  DownloadReceiptResponse,
} from "../services/dm/dm.types";


export interface DmEntities {
  contactsById: Record<ID, DmConversation>;
  messagesByConversation: Record<ID, DmMessage[]>; // ascending by createdAt
  peerPoliciesByAddress: Record<string, DmPeerPolicy>;
  /** Optimistic (in-flight) messages keyed by conversationId. Survives navigation. Not persisted. */
  optimisticByConversation: Record<ID, OptimisticMessage[]>;
}

export const dmState = proxy<DmEntities>({
  contactsById: {},
  messagesByConversation: {},
  peerPoliciesByAddress: {},
  optimisticByConversation: {},
});

const confirmedFeeCache = new Map<string, { conversationId: ID; amount?: number }>();

/**
 * Reactions drawn on this device that the server has not echoed back yet,
 * with what the line showed before them. A copy of the message fetched before
 * the server saw the reaction (a page load or refresh racing the tap) must not
 * wipe it off the line, and a refusal puts the old map back.
 */
const localReactions = new Map<string, { dmId: ID; before?: Record<string, string[]>; at: number }>();
const LOCAL_REACTION_MS = 8000;
const pendingReaction = (messageId: string) => {
  const entry = localReactions.get(messageId);
  if (entry && Date.now() - entry.at > LOCAL_REACTION_MS) {
    localReactions.delete(messageId);
    return undefined;
  }
  return entry;
};


const DM_CACHE_PREFIX = "dm-cache-v2";
let ACTIVE_STORAGE_KEY: string | null = null;

let generation = 0;
let hydrated = false;
export const dmGeneration = () => generation;

/** Chats that came off the disk and the server has not listed since. */
const storedOnly = new Set<string>();
// Keep only ids so a delayed inbox or history response cannot restore a
// deleted message. Forget them when the account changes.
const removedIds = new Map<ID, Set<ID>>();
const deletedIds = new Map<ID, Set<ID>>();
type DmCache = Omit<DmEntities, "optimisticByConversation"> & {
  hidden?: [ID, ID[]][];
  deleted?: [ID, ID[]][];
};

function savedIds(index: Map<ID, Set<ID>>): [ID, ID[]][] {
  return Array.from(index, ([id, ids]) => [id, [...ids]]);
}

function rememberRemoval(dmId: ID, messageId: ID, hide: boolean) {
  const index = hide ? removedIds : deletedIds;
  const ids = index.get(dmId) ?? new Set<ID>();
  ids.add(messageId);
  index.set(dmId, ids);
}

function visibleLines(dmId: ID, lines: DmMessage[]): DmMessage[] {
  for (const m of lines) {
    if (m.isDeleted && !m.destruct?.marker) rememberRemoval(dmId, m._id, false);
  }
  const hidden = removedIds.get(dmId);
  const deleted = deletedIds.get(dmId);
  if (!hidden && !deleted) return lines;
  return lines.filter(m => !hidden?.has(m._id)).map(m => {
    if (deleted?.has(m._id)) return deletedLine(m);
    if (m.replyTo && (hidden?.has(m.replyTo._id) || deleted?.has(m.replyTo._id))) {
      return { ...m, replyTo: null };
    }
    return m;
  });
}

/** Every chat the last full contacts fetch listed; null before one lands. */
let lastListed: Set<string> | null = null;

export const setDmCacheKey = (key: string | null): void => {
  const next = key ? `${DM_CACHE_PREFIX}:${key}` : null;
  if (next !== ACTIVE_STORAGE_KEY) {
    cancelPendingDeletes();
    if (persistTimer) clearTimeout(persistTimer);
    if (hydrated) void persist();
    hydrated = false;
    generation++;
    removedIds.clear();
    deletedIds.clear();
    storedOnly.clear();
    lastListed = null;
  }
  ACTIVE_STORAGE_KEY = next;
};

export const isDmAccount = (address: string): boolean =>
  ACTIVE_STORAGE_KEY === DM_CACHE_PREFIX + ":" + address;

export const hydrateDmFromStorage = async (
  keyOverride?: string | null,
): Promise<void> => {
  try {
    const key = keyOverride
      ? `${DM_CACHE_PREFIX}:${keyOverride}`
      : ACTIVE_STORAGE_KEY || DM_CACHE_PREFIX;
    const owner = generation;
    const raw = await AsyncStorage.getItem(key);
    if (owner !== generation || key !== ACTIVE_STORAGE_KEY) return;
    if (!raw) { hydrated = true; return; }
    const data = JSON.parse(raw) as Partial<DmCache>;
    // Merge with broadcasts that arrived while storage was being read.
    for (const [id, ids] of data.hidden ?? []) {
      for (const messageId of ids) rememberRemoval(id, messageId, true);
    }
    for (const [id, ids] of data.deleted ?? []) {
      for (const messageId of ids) rememberRemoval(id, messageId, false);
    }
    // Older caches only carry deletion markers in the thread itself.
    for (const [id, lines] of Object.entries(data.messagesByConversation ?? {})) {
      for (const m of lines) {
        if (m.isDeleted && !m.destruct?.marker) rememberRemoval(id, m._id, false);
      }
    }
    hydrated = true;
    // A full fetch that beat the disk read already said which chats exist.
    const stored: Record<ID, DmConversation> = {};
    for (const [id, c] of Object.entries(data.contactsById || {})) {
      if (lastListed && !lastListed.has(String(id))) continue;
      stored[id] = c.messages ? { ...c, messages: visibleLines(id, c.messages) } : c;
      if (!dmState.contactsById[id] && !lastListed) storedOnly.add(String(id));
    }
    Object.assign(dmState.contactsById, { ...stored, ...dmState.contactsById });
    for (const [id, c] of Object.entries(dmState.contactsById)) {
      if (c.messages) c.messages = visibleLines(id, c.messages);
    }
    const cached = data.messagesByConversation ?? {};
    for (const id of new Set([...Object.keys(cached), ...Object.keys(dmState.messagesByConversation)])) {
      const byId = new Map((cached[id] ?? []).map(m => [m._id, m]));
      for (const m of dmState.messagesByConversation[id] ?? []) byId.set(m._id, m);
      dmState.messagesByConversation[id] = visibleLines(id, sortedAscByCreated([...byId.values()]));
    }
    Object.assign(
      dmState.peerPoliciesByAddress,
      data.peerPoliciesByAddress || {},
    );
  } catch {
    // noop
  }
};

const persist = async (): Promise<void> => {
  try {
    if (!ACTIVE_STORAGE_KEY) return;
    const data: DmCache = {
      hidden: savedIds(removedIds),
      deleted: savedIds(deletedIds),
      contactsById: dmState.contactsById,
      messagesByConversation: dmState.messagesByConversation,
      peerPoliciesByAddress: dmState.peerPoliciesByAddress,
    };
    await AsyncStorage.setItem(ACTIVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // noop
  }
};

let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersist() {
  if (!hydrated) return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persist().catch(() => {});
  }, 800);
}
subscribe(dmState, schedulePersist);

export const clearDmStore = (): void => {
  removedIds.clear();
  deletedIds.clear();
  storedOnly.clear();
  lastListed = null;
  dmState.contactsById = {};
  dmState.messagesByConversation = {};
  dmState.peerPoliciesByAddress = {};
  dmState.optimisticByConversation = {};
  confirmedFeeCache.clear();
  localReactions.clear();
};

export const clearDmStorage = async (key?: string | null): Promise<void> => {
  try {
    const k = key
      ? `${DM_CACHE_PREFIX}:${key}`
      : ACTIVE_STORAGE_KEY || DM_CACHE_PREFIX;
    await AsyncStorage.removeItem(k);
  } catch {
    // noop
  }
};


/**
 * Oldest first. Each createdAt is parsed once up front: parsing inside the
 * comparator cost two Date parses per comparison, on every message in or out.
 */
const sortedAscByCreated = (list: DmMessage[]): DmMessage[] =>
  list
    .map((m) => ({ m, at: +new Date(m.createdAt || 0) }))
    .sort((x, y) => x.at - y.at)
    .map((x) => x.m);

const getSenderIdStr = (m: DmMessage): string => {
  if (typeof m.sender === "object" && m.sender?._id) return String(m.sender._id);
  return String(m.sender || "");
};


function isBareSender(sender: unknown): boolean {
  if (!sender || typeof sender !== "object") return true;
  const s = sender as { address?: string; username?: string; displayName?: string };
  return !s.address && !s.username && !s.displayName;
}

// Keep the row's position and sender without retaining quotes, attachment
// keys, translations or local upload data.
function deletedLine(m: DmMessage, opened = m.destruct?.marker ? m.destruct : null): DmMessage {
  return {
    _id: m._id, _clientKey: m._clientKey, conversation: m.conversation,
    sender: m.sender, author: m.author, createdAt: m.createdAt, updatedAt: m.updatedAt,
    isRead: m.isRead, isDeleted: true, msgType: "msg", content: "", mediaUrls: [],
    destruct: opened ? { ...opened, marker: true } : null,
  };
}

// The upload-complete event can beat the original HTTP response or a page fetch.
function keepCompletedVoice(previous: DmMessage | undefined, incoming: DmMessage): DmMessage {
  if (!previous || previous._id !== incoming._id || previous.msgType !== "voice" ||
      (previous.uploadStatus !== "success" && previous.uploadStatus !== "complete") || incoming.uploadStatus !== "pending" ||
      incoming.isDeleted || incoming.destruct?.marker || !previous.mediaUrls?.length) return incoming;
  return {
    ...incoming, uploadStatus: previous.uploadStatus, mediaUrls: previous.mediaUrls,
    encMedia: previous.encMedia ?? incoming.encMedia,
    voiceDuration: previous.voiceDuration ?? incoming.voiceDuration,
  };
}

export const dmActions = {
  /** Merge conversations from the contacts API. */
  upsertContacts(contacts: DmConversation[]): void {
    for (const c of contacts) {
      storedOnly.delete(String(c._id));
      const prev = dmState.contactsById[c._id];
      // Normalise contact.messages → newest-first for preview
      const existing = c.messages?.length ? dmState.messagesByConversation[c._id] || [] : [];
      const map = new Map(existing.map((m) => [m._id, m]));
      const previewMessages = c.messages && visibleLines(c._id, c.messages).map((m) => {
        const previous = map.get(m._id);
        if (previous?.isDeleted) return previous;
        return m.isDeleted || m.destruct?.marker ? deletedLine(m) : keepCompletedVoice(previous, m);
      });
      if (previewMessages && previewMessages.length > 1) {
        previewMessages.sort(
          (x, y) => +new Date(y.createdAt) - +new Date(x.createdAt),
        );
      }
      dmState.contactsById[c._id] = {
        ...(prev || {}),
        ...c,
        ...(previewMessages ? { messages: previewMessages } : {}),
      } as DmConversation;

      // Seed conversation messages
      if (c.messages?.length && previewMessages) {
        for (const m of previewMessages) {
          if (m.isDeleted) {
            map.set(m._id, m);
            continue;
          }
          const prev = map.get(m._id);
          // The chat list's preview copy is often older than a reaction just sent.
          map.set(m._id, prev && pendingReaction(m._id) ? { ...prev, ...m, reactions: prev.reactions } : { ...(prev || {}), ...m });
        }
        const merged = sortedAscByCreated(Array.from(map.values()));
        dmState.messagesByConversation[c._id] = visibleLines(c._id, merged);
      }
    }
  },

  // Only a successful first page describes the current window. Older pages,
  // in-flight sends and arrivals during the request must survive a refresh.
  recoverMessageHead(id: ID, rows: DmMessage[], limit: number, startedAt: number): void {
    const fresh = new Set(rows.map(m => m._id));
    const oldest = rows.length < limit ? -Infinity : Math.min(...rows.map(m => Date.parse(m.createdAt)));
    const existing = dmState.messagesByConversation[id] ?? [];
    const missing = new Set(existing.filter(m => {
      const time = Date.parse(m.createdAt);
      return !fresh.has(m._id) && !m._id.startsWith("temp") && !m.isDeleted &&
        time > oldest && time < startedAt - 120_000;
    }).map(m => m._id));
    if (missing.size) {
      // Absence is not a permanent delete event. Evict only the stale copy.
      dmState.messagesByConversation[id] = existing.filter(m => !missing.has(m._id))
        .map(m => m.replyTo && missing.has(m.replyTo._id) ? { ...m, replyTo: null } : m);
    }
    dmActions.upsertMessages(id, rows.map(m =>
      m.replyTo && missing.has(m.replyTo._id) ? { ...m, replyTo: null } : m));
  },

  /** Merge messages into a conversation's list. */
  upsertMessages(conversationId: ID, msgs: DmMessage[]): void {
    const existing = dmState.messagesByConversation[conversationId] || [];
    const map = new Map<string, DmMessage>(existing.map((m) => [m._id, m]));

    for (const m of msgs) {
      const prev = map.get(m._id);
      if (prev?.isDeleted) continue;
      if (m.isDeleted || m.destruct?.marker) {
        map.set(m._id, deletedLine(m));
        continue;
      }
      const merged = { ...(prev || {}), ...keepCompletedVoice(prev, m) };
      // The upload answer and some socket events name the sender by id only.
      // A line never changes author, and a bare sender never replaces your
      // name and picture (that drew your own photo as an unknown person).
      if (prev) {
        if (prev.author === "me") merged.author = "me";
        if (isBareSender(m.sender) && !isBareSender(prev.sender)) merged.sender = prev.sender;
      }
      if (prev?.destruct?.openedAt && merged.destruct && !merged.destruct.openedAt && prev.destruct.mode === merged.destruct.mode) {
        merged.destruct = { ...merged.destruct, openedAt: prev.destruct.openedAt };
      }

      // Apply cached fee confirmation that arrived before this message
      const cached = confirmedFeeCache.get(m._id);
      if (cached) {
        merged.paymentStatus = "confirmed";
        if (cached.amount != null) merged.tipAmount = cached.amount;
        confirmedFeeCache.delete(m._id);
      }
      // Protect populated mediaUrls from empty server payloads (upload pending)
      if (
        prev?.mediaUrls?.length &&
        Array.isArray(m.mediaUrls) &&
        m.mediaUrls.length === 0
      ) {
        merged.mediaUrls = prev.mediaUrls;
      }
      // Preserve local isRead:true only for received messages (author !== "me").
      // For sent messages (author === "me"), the server is the source of truth
      // on whether the peer has read them — never override server value.
      if (prev?.isRead && !m.isRead && m.author !== "me") {
        merged.isRead = true;
      }
      // A reaction sent from here and not yet echoed stays on the line.
      if (prev && pendingReaction(m._id)) merged.reactions = prev.reactions;
      map.set(m._id, merged);
    }

    const sorted = visibleLines(conversationId, sortedAscByCreated(Array.from(map.values())));
    dmState.messagesByConversation[conversationId] = sorted;

    // Keep contact preview in sync
    const contact = dmState.contactsById[conversationId];
    if (contact) {
      const newest = [...sorted].slice(-10).reverse();
      const lastCreatedAt = sorted.length
        ? sorted[sorted.length - 1].createdAt
        : contact.updatedAt;
      dmState.contactsById[conversationId] = {
        ...contact,
        messages: newest,
        updatedAt: lastCreatedAt || contact.updatedAt,
        // Writing back takes a chat out of Requests.
        ...(contact.isRequest && msgs.some((m) => m.author === "me") ? { isRequest: false } : {}),
      };
    }
  },

  /**
   * Apply an edit to a stored message.
   *
   * A message the server has not acknowledged yet still sits in the optimistic
   * list rather than the stored one, so patching `messagesByConversation` alone
   * left the bubble showing the old words with no sign anything had happened.
   */
  applyEdit(edit: EditMessageResponse): void {
    const patch = <T extends DmMessage>(m: T): T => m.isDeleted ? m : ({
      ...m,
      content: edit.content,
      isEdited: edit.isEdited ?? true,
      editedAt: edit.editedAt,
      ...(edit.original !== undefined ? { original: edit.original } : {}),
    });

    const list = dmState.messagesByConversation[edit.dmId];
    if (list) {
      const idx = list.findIndex((m) => m._id === edit.messageId);
      if (idx >= 0) {
        list[idx] = patch(list[idx]);
        dmState.messagesByConversation[edit.dmId] = [...list];
      }
    }

    const pending = dmState.optimisticByConversation[edit.dmId];
    if (pending) {
      const idx = pending.findIndex((m) => m._id === edit.messageId);
      if (idx >= 0) {
        pending[idx] = patch(pending[idx]);
        dmState.optimisticByConversation[edit.dmId] = [...pending];
      }
    }
  },

  /**
   * Draw a reaction toggled on this device straight away, before the server
   * echoes it. Until the echo (or a refusal) the line keeps this map, whatever
   * older copies of the message arrive in the meantime.
   */
  reactLocally(update: ReactionUpdatedPayload): void {
    const row = dmState.messagesByConversation[update.dmId]?.find((m) => m._id === update.messageId);
    if (!row) return;
    if (!pendingReaction(update.messageId)) {
      const before = row.reactions
        ? Object.fromEntries(Object.entries(row.reactions).map(([emoji, who]) => [emoji, [...who]]))
        : undefined;
      localReactions.set(update.messageId, { dmId: update.dmId, before, at: Date.now() });
    } else {
      localReactions.get(update.messageId)!.at = Date.now();
    }
    dmActions.applyReactions(update, true);
  },

  /** The server refused: put back what the chat's unconfirmed lines showed before. */
  undoLocalReactions(dmId: ID): void {
    for (const [messageId, entry] of Array.from(localReactions)) {
      if (entry.dmId !== dmId) continue;
      localReactions.delete(messageId);
      if (Date.now() - entry.at > LOCAL_REACTION_MS) continue;
      dmActions.applyReactions({ dmId, messageId, reactions: entry.before ?? {} }, true);
    }
  },

  /** Whether the chat has a reaction waiting for the server. */
  hasLocalReactions(dmId: ID): boolean {
    for (const [messageId, entry] of Array.from(localReactions)) {
      if (entry.dmId === dmId && pendingReaction(messageId)) return true;
    }
    return false;
  },

  /** Replace one message's reaction map (server echo, or `local` from reactLocally). */
  applyReactions(update: ReactionUpdatedPayload, local = false): void {
    if (!local) localReactions.delete(update.messageId);
    const list = dmState.messagesByConversation[update.dmId];
    if (!list) return;
    const idx = list.findIndex((m) => m._id === update.messageId);
    if (idx < 0) return;
    // A local toggle is normally followed by an identical socket echo. Keep
    // the original snapshot in that case, including the message's identity.
    const before = list[idx].reactions ?? {};
    const after = update.reactions ?? {};
    const keys = Object.keys(after);
    if (keys.length === Object.keys(before).length && keys.every(emoji => {
      const addresses = before[emoji];
      const next = after[emoji];
      return Array.isArray(addresses) && Array.isArray(next) && addresses.length === next.length
        && addresses.every((address, i) => address === next[i]);
    })) return;
    const updated = [...list];
    updated[idx] = { ...list[idx], reactions: { ...after } };
    dmState.messagesByConversation[update.dmId] = updated;
  },

  applyDestructOpened({ dmId, messageId, openedAt }: { dmId: ID; messageId: ID; openedAt: string }): void {
    const list = dmState.messagesByConversation[dmId];
    const index = list?.findIndex((m) => m._id === messageId) ?? -1;
    if (!list || index < 0) return;
    const message = list[index];
    if (!message.destruct || message.destruct.openedAt || message.destruct.marker) return;
    if (message.author !== "me" && message.destruct.mode !== "time") return;
    const updated = [...list];
    updated[index] = { ...message, destruct: { ...message.destruct, openedAt } };
    dmState.messagesByConversation[dmId] = updated;
  },

  /** Remove a message from the store. */
  removeMessage(del: DeleteMessageResponse): void {
    const { dmId } = del;
    const messageId = del.messageId ?? del._id;
    if (!dmId || !messageId) return;
    const opened = del.marker && del.destruct ? del.destruct : undefined;
    const remove = !!del.forMe || (del.reason === "destruct" && !opened);
    if (remove || !opened) {
      rememberRemoval(dmId, messageId, remove);
      // An unloaded thread has no observable rows to trigger the normal write.
      schedulePersist();
    }
    const update = (lines: DmMessage[]) => lines
      .filter((m) => !remove || m._id !== messageId)
      .map((m) => {
        if (m._id === messageId) return deletedLine(m, opened);
        if (m.replyTo?._id !== messageId) return m;
        const replyTo = opened && !remove ? {
          _id: messageId, sender: m.replyTo.sender, msgType: m.replyTo.msgType,
          content: "", mediaUrls: [], voiceDuration: null, destruct: { ...opened, marker: true },
        } : null;
        return { ...m, replyTo };
      });

    const list = dmState.messagesByConversation[dmId];
    if (list) dmState.messagesByConversation[dmId] = update(list);
    const contact = dmState.contactsById[dmId];
    if (contact?.messages) {
      dmState.contactsById[dmId] = { ...contact, messages: update(contact.messages) };
    }
  },

  /** Clear all messages for a conversation. */
  clearMessages(conversationId: ID): void {
    dmState.messagesByConversation[conversationId] = [];
    const contact = dmState.contactsById[conversationId];
    if (contact) {
      dmState.contactsById[conversationId] = {
        ...contact,
        messages: [],
      };
    }
  },

  /** The chat was read on another device: its unread number goes, loaded here or not. */
  clearUnread(conversationId: ID): void {
    dmActions.markAllRead(conversationId);
    const contact = dmState.contactsById[conversationId];
    if (contact?.unreadCount) dmState.contactsById[conversationId] = { ...contact, unreadCount: 0 };
  },

  /** Mark all non-mine messages read. */
  markAllRead(conversationId: ID, currentUserId?: ID): void {
    const list = dmState.messagesByConversation[conversationId];
    if (!list) return;
    let changed = false;
    const updated = list.map((m) => {
      const isMine =
        m.author === "me" ||
        (currentUserId && getSenderIdStr(m) === currentUserId);
      if (!isMine && !m.isRead) {
        changed = true;
        return { ...m, isRead: true };
      }
      return m;
    });
    if (changed) {
      dmState.messagesByConversation[conversationId] = updated;
    }
    // Always reset unreadCount on the contact — even when no messages
    // were individually toggled (server may have returned them pre-read
    // while the contact still carries a stale unreadCount from the API).
    const contact = dmState.contactsById[conversationId];
    if (contact) {
      dmState.contactsById[conversationId] = {
        ...contact,
        unreadCount: 0,
        ...(changed && contact.messages
          ? {
              messages: (contact.messages || []).map((m) => {
                const isMine =
                  (m as DmMessage).author === "me" ||
                  (currentUserId && getSenderIdStr(m as DmMessage) === currentUserId);
                return !isMine && !(m as DmMessage).isRead
                  ? { ...m, isRead: true }
                  : m;
              }),
            }
          : {}),
      };
    }
  },

  /** A message request was accepted (or answered): it belongs to the inbox now. */
  acceptRequest(conversationId: ID): void {
    const contact = dmState.contactsById[conversationId];
    if (contact?.isRequest) dmState.contactsById[conversationId] = { ...contact, isRequest: false };
  },

  /**
   * Bump a conversation's unread counter for a newly received message.
   * Must be called BEFORE the message is inserted via upsertMessages — the
   * guard skips messages already present so duplicate socket deliveries and
   * history loads never double-count. The open chat is self-correcting:
   * ChatScreen re-runs markAllRead on every new message while focused.
   */
  incrementUnread(conversationId: ID, messageId?: ID): void {
    const contact = dmState.contactsById[conversationId];
    if (!contact) return;
    if (messageId) {
      const list = dmState.messagesByConversation[conversationId] || [];
      if (list.some((m) => m._id === messageId)) return;
    }
    dmState.contactsById[conversationId] = {
      ...contact,
      unreadCount: (contact.unreadCount || 0) + 1,
    };
  },

  /** Apply a read receipt (other user read our messages). */
  applyReadReceipt(receipt: ReadReceiptResponse): void {
    const list = dmState.messagesByConversation[receipt.dmId];
    if (!list) return;
    let changed = false;
    const updated = list.map((m) => {
      if (m.author === "me" && !m.isRead) {
        console.log("[TICK_DEBUG] applyReadReceipt: marking isRead=true", {
          msgId: m._id,
          content: m.content?.slice(0, 30),
          author: m.author,
          dmId: receipt.dmId,
          readBy: receipt.readBy,
        });
        changed = true;
        return { ...m, isRead: true };
      }
      return m;
    });
    if (changed) {
      dmState.messagesByConversation[receipt.dmId] = updated;
    }
  },

  /** Apply a download receipt. */
  applyDownloadReceipt(receipt: DownloadReceiptResponse): void {
    const list = dmState.messagesByConversation[receipt.dmId];
    if (!list) return;
    const idx = list.findIndex((m) => m._id === receipt.messageId);
    if (idx >= 0) {
      list[idx] = { ...list[idx], isDownloaded: true };
      dmState.messagesByConversation[receipt.dmId] = [...list];
    }
  },

  /** Apply fee/tip confirmed on-chain — flip paymentStatus to 'confirmed'. */
  applyFeeConfirmed(conversationId: ID, messageId: ID, amount?: number): void {
    let applied = false;

    // 1) Try to update in messagesByConversation
    const list = dmState.messagesByConversation[conversationId];
    if (list) {
      const idx = list.findIndex((m) => m._id === messageId);
      if (idx >= 0) {
        list[idx] = {
          ...list[idx],
          paymentStatus: "confirmed",
          ...(amount != null ? { tipAmount: amount } : {}),
        };
        dmState.messagesByConversation[conversationId] = [...list];
        applied = true;
      }
    }

    // 2) Also try to update any matching optimistic message
    const optList = dmState.optimisticByConversation[conversationId];
    if (optList) {
      const optIdx = optList.findIndex((m) => m._tempId === messageId || m._id === messageId);
      if (optIdx >= 0) {
        optList[optIdx] = {
          ...optList[optIdx],
          paymentStatus: "confirmed",
          ...(amount != null ? { tipAmount: amount } : {}),
        };
        dmState.optimisticByConversation[conversationId] = [...optList];
        applied = true;
      }
    }

    // 3) If the message wasn't found anywhere, cache the confirmation
    //    so upsertMessages can apply it when the server message arrives.
    if (!applied) {
      confirmedFeeCache.set(messageId, { conversationId, amount });
    }
  },

  /** Cache peer DM policy. */
  setPeerPolicy(address: string, policy: Partial<DmPeerPolicy>): void {
    if (!address) return;
    const key = address.toLowerCase();
    const prev = dmState.peerPoliciesByAddress[key] || {
      address: key,
      disabled: false,
      updatedAt: new Date().toISOString(),
    };
    dmState.peerPoliciesByAddress[key] = {
      ...prev,
      ...policy,
      address: key,
      updatedAt: new Date().toISOString(),
    };
  },


  /** Add an optimistic message (newest-first order). */
  addOptimistic(conversationId: ID, msg: OptimisticMessage): void {
    const list = dmState.optimisticByConversation[conversationId] || [];
    dmState.optimisticByConversation[conversationId] = [msg, ...list];
  },

  /** Remove an optimistic message by tempId (after server confirms). */
  removeOptimistic(conversationId: ID, tempId: string): void {
    const list = dmState.optimisticByConversation[conversationId];
    if (!list) return;
    dmState.optimisticByConversation[conversationId] = list.filter(
      (m) => m._tempId !== tempId,
    );
  },

  /** Mark an optimistic message as failed. */
  failOptimistic(conversationId: ID, tempId: string, reason?: string): void {
    const list = dmState.optimisticByConversation[conversationId];
    if (!list) return;
    dmState.optimisticByConversation[conversationId] = list.map((m) =>
      m._tempId === tempId
        ? { ...m, uploadStatus: "failed" as const, failureReason: reason }
        : m,
    );
  },

  /** Put a failed optimistic message back to "sending" for a retry, where it is. */
  retryOptimistic(conversationId: ID, tempId: string): void {
    const list = dmState.optimisticByConversation[conversationId];
    if (!list) return;
    dmState.optimisticByConversation[conversationId] = list.map((m) =>
      m._tempId === tempId
        ? { ...m, uploadStatus: m.msgType === "media" ? ("pending" as const) : undefined, failureReason: undefined }
        : m,
    );
  },

  /** Remove a conversation entirely from local state (after permanent delete). */
  removeConversation(conversationId: ID): void {
    delete dmState.contactsById[conversationId];
    delete dmState.messagesByConversation[conversationId];
    delete dmState.optimisticByConversation[conversationId];
  },

  /**
   * After a full contacts fetch: drop the chats this device had before the
   * fetch that the server no longer lists. A chat the other person deleted
   * for both while this phone was offline used to live on in the saved list
   * forever, because the fetch only ever merged. Chats that arrived during
   * the fetch are not in `before`, so they stay.
   */
  pruneContacts(before: ID[], listed: ID[]): void {
    const keep = new Set(listed.map(String));
    lastListed = keep;
    for (const id of new Set([...before.map(String), ...storedOnly])) {
      if (!keep.has(id)) dmActions.removeConversation(id);
    }
    storedOnly.clear();
  },

  /** Update conversationId for all optimistic messages (used when conversation is created mid-send). */
  migrateOptimistic(fromConvId: ID, toConvId: ID): void {
    const list = dmState.optimisticByConversation[fromConvId];
    if (!list?.length) return;
    const existing = dmState.optimisticByConversation[toConvId] || [];
    dmState.optimisticByConversation[toConvId] = [
      ...list.map((m) => ({ ...m, conversation: toConvId })),
      ...existing,
    ];
    delete dmState.optimisticByConversation[fromConvId];
  },
};


export const useDmContacts = (): DmConversation[] => {
  const contacts = useSnapshot(dmState).contactsById;
  // Sorted once per change to the contacts, not once per render: the same
  // array comes back until then, so callers' memos keyed on it hold (inbox
  // filters, the DM context value). Dates are parsed once, not per comparison.
  return useMemo(
    () =>
      (Object.values(contacts) as DmConversation[])
        .map((c) => ({ c, at: +new Date(c.updatedAt || c.lastMessageAt || 0) }))
        .sort((x, y) => y.at - x.at)
        .map((x) => x.c),
    [contacts],
  );
};

export const useDmMessages = (conversationId: ID): DmMessage[] => {
  // Selecting Reply and measuring the composer do not change the messages.
  // Preserve the list and all of the thread indexes derived from it.
  const rows = useSnapshot(dmState).messagesByConversation[conversationId];
  return useMemo(() => [...((rows ?? []) as DmMessage[])], [rows]);
};

/** Return optimistic (in-flight) messages for a conversation. Newest first. */
export const useOptimisticMessages = (conversationId: ID): OptimisticMessage[] => {
  const rows = useSnapshot(dmState).optimisticByConversation[conversationId];
  return useMemo(() => [...((rows ?? []) as OptimisticMessage[])], [rows]);
};

export const useUnreadCount = (
  conversationId: ID,
  currentUserId?: ID,
): number => {
  const snap = useSnapshot(dmState);
  const contact = snap.contactsById[conversationId] as DmConversation | undefined;
  if (contact?.unreadCount !== undefined) return contact.unreadCount;
  const list =
    (snap.messagesByConversation[conversationId] as DmMessage[] | undefined) ||
    contact?.messages ||
    [];
  let count = 0;
  for (const m of list) {
    const isMine =
      (m as DmMessage).author === "me" ||
      (currentUserId && getSenderIdStr(m as DmMessage) === currentUserId);
    if (!isMine && !(m as DmMessage).isRead) count++;
  }
  return count;
};

/**
 * Total number of unread messages across all conversations (sum), mirroring
 * the web app's `useTotalUnreadCount`. Prefers the server-provided
 * `unreadCount` on each contact and falls back to counting local messages.
 */
export const useTotalUnreadMessagesCount = (currentUserId?: ID): number => {
  const snap = useSnapshot(dmState);
  let total = 0;
  for (const convId of Object.keys(snap.contactsById)) {
    const contact = snap.contactsById[convId] as DmConversation | undefined;
    // Message requests wait in their own list and never light the nav badge.
    if (contact?.isRequest) continue;
    if (contact?.unreadCount !== undefined) {
      total += contact.unreadCount;
      continue;
    }
    const list =
      (snap.messagesByConversation[convId] as DmMessage[] | undefined) ||
      contact?.messages ||
      [];
    for (const m of list) {
      const isMine =
        (m as DmMessage).author === "me" ||
        (currentUserId && getSenderIdStr(m as DmMessage) === currentUserId);
      if (!isMine && !(m as DmMessage).isRead) total++;
    }
  }
  return total;
};

export const getPeerPolicy = (
  address?: string | null,
): DmPeerPolicy | undefined => {
  if (!address) return undefined;
  return dmState.peerPoliciesByAddress[address.toLowerCase()];
};

