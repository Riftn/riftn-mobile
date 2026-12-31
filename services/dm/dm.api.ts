import { apiClient } from "../../libs/api.client";
import { xhrUploadFormData } from "../../libs/xhr-upload";
import { DHB_PRELISTING_USD } from "../../libs/dmLocked";
import { getFileName, guessMime } from "../../libs/assets.util";
import { getAccountSummaries } from "../user.service";
import { DmAction, DmDisableStatus } from "../enums/dm-preferences.enum";
import {
  getOtherParticipant,
  type DmConversation,
  type DmMessage,
  type DmMsgType,
  type DmUser,
  type UploadDmMediaParams,
  type DmLockStatus,
  type ID,
} from "./dm.types";

function firstBadgeBalance(...values: unknown[]): number | string | null | undefined {
  return values.find((value) => {
    if (typeof value === "number") return Number.isFinite(value);
    return typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value));
  }) as number | string | null | undefined;
}

/** Merge the thin DM participant shape with the canonical account row. */
export function mergeDmUserProfile(user: DmUser, profile: Record<string, any>): DmUser {
  return {
    ...user,
    username: user.username || profile.username,
    address: user.address || profile.address || profile.walletAddress || profile.wallet_address,
    displayName: user.displayName || profile.displayName || profile.display_name,
    avatarImageUrl:
      user.avatarImageUrl || profile.avatarImageUrl || profile.avatarUrl || profile.avatar_url,
    badgeBalance: firstBadgeBalance(
      user.badgeBalance,
      profile.badgeBalance,
      profile.badge_balance,
      profile.stakedDHB,
      profile.staked,
    ),
    badgeLock: user.badgeLock || profile.badgeLock || profile.badge_lock || null,
    stakedDHB: user.stakedDHB ?? profile.stakedDHB,
    staked: user.staked ?? profile.staked,
  };
}

function sameDmUser(a: DmUser | undefined, b: DmUser): boolean {
  if (!a) return false;
  if (a._id && b._id && String(a._id) === String(b._id)) return true;
  const aAddress = String(a.address || "").toLowerCase();
  const bAddress = String(b.address || "").toLowerCase();
  return !!aAddress && aAddress === bAddress;
}

/**
 * Contacts intentionally return a compact participant. Web fills any missing
 * identity fields from account_info; doing the same here keeps badges and
 * names consistent across clients and lets React Native render one packed row.
 */
export async function enrichDmContacts(
  contacts: DmConversation[],
  myAddress: string,
): Promise<DmConversation[]> {
  const missing = contacts.flatMap((conversation) => {
    const other = getOtherParticipant(conversation, undefined, myAddress);
    if (!other?.address) return [];
    const hasBadgeBalance = firstBadgeBalance(other.badgeBalance) !== undefined;
    return other.displayName && hasBadgeBalance ? [] : [other.address];
  });
  const profiles = await getAccountSummaries(missing).catch(() => []);
  const profileByAddress = new Map(profiles.map(profile => [profile.address.toLowerCase(), profile] as const));
  return contacts.map((conversation) => {
      const other = getOtherParticipant(conversation, undefined, myAddress);
      if (!other) return conversation;

      const hasBadgeBalance = firstBadgeBalance(other.badgeBalance) !== undefined;
      if (other.displayName && hasBadgeBalance) {
        return conversation;
      }

      if (!other.address) return conversation;
      const profile = profileByAddress.get(other.address.toLowerCase());
      if (!profile) return conversation;
        const merged = mergeDmUserProfile(other, profile);

        return {
          ...conversation,
          participants: conversation.participants.map((entry) =>
            sameDmUser(entry.participant, other)
              ? { ...entry, participant: merged }
              : entry,
          ),
          messages: conversation.messages?.map((message) =>
            typeof message.sender === "object" && sameDmUser(message.sender, other)
              ? { ...message, sender: merged }
              : message,
          ),
        };
    });
}


export async function getContactsByAddress(
  address: string,
): Promise<DmConversation[]> {
  const addr = (address || "").toLowerCase();
  const contacts = await apiClient.get<DmConversation[]>(`/dm/contacts/${addr}`);
  return Array.isArray(contacts) ? enrichDmContacts(contacts, addr) : contacts;
}

export async function getConversation(id: string): Promise<DmConversation> {
  const { result } = await apiClient.get<{ result: DmConversation }>(`/dm/${id}`);
  if (!Array.isArray(result?.participants)) throw new Error("Conversation participants unavailable");
  return result;
}


export interface GetMessagesParams {
  address: string;
  q?: string;
  skip?: number;
  limit?: number;
}

export interface GetMessagesResponse {
  messages: DmMessage[];
}

export async function getMessages(
  conversationId: string,
  params: GetMessagesParams,
): Promise<GetMessagesResponse> {
  const qs = new URLSearchParams();
  if (params.address) qs.set("address", params.address.toLowerCase());
  if (params.q) qs.set("q", params.q);
  if (typeof params.skip === "number") qs.set("skip", String(params.skip));
  if (typeof params.limit === "number") qs.set("limit", String(params.limit));
  return apiClient.get<GetMessagesResponse>(
    `/dm/messages/${conversationId}?${qs.toString()}`,
  );
}


export async function uploadDmMedia(
  params: UploadDmMediaParams,
): Promise<DmMessage> {
  const { conversationId, senderId, files, batchId, msgType, voiceDuration, content, txHash, tipTxHash, replyTo, encryptedKind, mediaOptions, destruct, lockPrice } =
    params;

  const form = new FormData();
  for (const f of files) {
    const name =
      f?.name && String(f.name).trim() ? f.name : getFileName(f.uri, "file");
    const type =
      f?.type && String(f.type).includes("/")
        ? f.type
        : guessMime(f.uri, "application/octet-stream");
    form.append("files", { uri: f.uri, name, type } as unknown as Blob);
  }
  if (batchId) form.append("batchId", batchId);
  form.append("conversationId", String(conversationId));
  form.append("senderId", String(senderId));
  if (msgType) form.append("msgType", msgType);
  if (voiceDuration != null)
    form.append("voiceDuration", String(voiceDuration));
  if (content) form.append("content", content);
  if (txHash) form.append("txHash", txHash);
  if (tipTxHash) form.append("tipTxHash", tipTxHash);
  if (replyTo) form.append("replyTo", String(replyTo));
  if (encryptedKind) form.append("encryptedKind", encryptedKind);
  if (lockPrice && lockPrice > 0 && !encryptedKind) {
    // lockPrice is in USD. The DHB figure rides along for a server without dollar prices.
    form.append("lockPriceUsd", String(lockPrice));
    form.append("lockPrice", String(Math.max(1, Math.ceil(lockPrice / DHB_PRELISTING_USD))));
  }
  if (mediaOptions) form.append("mediaOptions", JSON.stringify(mediaOptions));
  if (destruct) form.append("destruct", String(destruct));

  const endpoint = batchId ? "/dm/upload-photos" : "/dm/upload";
  const post = () => apiClient.post<DmMessage>(endpoint, form, {
    isAuthRequired: true,
    timeoutMs: params.timeoutMs,
  });
  if (!params.onProgress && !params.abortRef) return post();
  // Sent with progress events (the photo's line fills as it goes). The plain
  // client still carries it when this direct route can't connect, e.g. where
  // only the relay gets through.
  try {
    return await xhrUploadFormData<DmMessage>({
      endpoint, formData: form, onProgress: params.onProgress, abortRef: params.abortRef, unwrapResult: false,
    });
  } catch (e: any) {
    if (params.abortRef?.current) throw Object.assign(new Error("Upload cancelled"), { name: "AbortError" });
    if (e?.status) throw e;
    return post();
  }
}

/**
 * Forward an existing DM message into another conversation. `content` is a
 * re-sealed `e2e:` envelope for the target (used for encrypted attachments:
 * the server copies the ciphertext's URL, the new envelope carries its key).
 */
export async function forwardDmMessage(params: {
  conversationId: ID;
  messageId: ID;
  content?: string;
}): Promise<DmMessage | null> {
  const res = await apiClient.post<{ status?: boolean; result?: DmMessage }>("/dm/forward", params, {
    isAuthRequired: true,
  });
  return res?.result ?? null;
}

/** Forward a Public Chat line into a DM: it lands there as a quote card. */
export async function forwardPublicChatLine(params: { conversationId: ID; liveMessageId: string }): Promise<void> {
  const res = await apiClient.post<{ status?: boolean; message?: string; result?: unknown }>("/dm/forward", params, {
    isAuthRequired: true,
  });
  if (res?.status === false || !res?.result) throw new Error(res?.message || "Could not forward the message.");
}

export interface VerifyDmFeeResult {
  verified: boolean;
  txHash?: string;
  error?: string;
}

export interface TipNotifyResult {
  success: boolean;
  tipId?: string;
}

export async function tipNotify(params: {
  txHash: string;
  conversationId: string;
  senderAddress: string;
  chainId?: number;
  tokenAddress?: string;
  amount?: string;
}): Promise<TipNotifyResult> {
  return apiClient.post<TipNotifyResult>("/dm/tip-notify", params, {
    isAuthRequired: true,
  });
}


/**
 * The person being granted access is `userAddress`, not `address`.
 *
 * The server takes the list OWNER from the auth token and ignores any
 * `address` in the body, so a body keyed `address` arrived with the one
 * required field missing and came back 400 — both of these have always failed.
 */
export async function addFreeAccess(address: string): Promise<void> {
  const result = await apiClient.post<{ success?: boolean }>(
    "/dm/free-access",
    { userAddress: address },
    { isAuthRequired: true },
  );
  if (result?.success === false) throw new Error('Could not grant free DM access');
}

export async function removeFreeAccess(address: string): Promise<void> {
  const result = await apiClient.delete<{ success?: boolean }>("/dm/free-access", {
    data: { userAddress: address },
    isAuthRequired: true,
  } as any);
  if (result?.success === false) throw new Error('Could not remove free DM access');
}

export interface FreeAccessUser {
  address: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
}

/** The people who may ring you while "Only people I choose" is on. Only you can read it. */
export async function getCallList(): Promise<FreeAccessUser[]> {
  const res = await apiClient.get<{ success?: boolean; data?: FreeAccessUser[] }>("/dm/call-list", { isAuthRequired: true });
  if (res?.success === false || !Array.isArray(res?.data)) throw new Error("Could not load the call list");
  return res.data.filter(user => Boolean(user?.address));
}

export async function changeCallList(address: string, add: boolean): Promise<void> {
  const result = add
    ? await apiClient.post<{ success?: boolean }>("/dm/call-list", { userAddress: address }, { isAuthRequired: true })
    : await apiClient.delete<{ success?: boolean }>("/dm/call-list", { data: { userAddress: address }, isAuthRequired: true } as any);
  if (result?.success === false) throw new Error("Could not change the call list");
}

export async function getFreeAccessList(
  creatorAddress: string,
): Promise<FreeAccessUser[]> {
  const res = await apiClient.get<{ success?: boolean; data?: FreeAccessUser[] }>(
    `/dm/free-access/${encodeURIComponent(creatorAddress)}`,
    { isAuthRequired: true },
  );
  if (res?.success === false || !Array.isArray(res?.data)) {
    throw new Error('Could not load free DM access');
  }
  return res.data.filter(user => Boolean(user?.address));
}


export interface DmUserStatus {
  address: string;
  disables?: DmDisableStatus[];
  perMessageFee?: number;
  freeAccessUsers?: string[];
  /** Who may ring this person (backend dm-call-privacy). */
  callsFrom?: WhoCanCall;
  /** Whether the signed-in reader may ring this person. */
  callsAllowed?: boolean;
  /** Whether you take messages people send to a whole list. Told only to you. */
  listMessages?: boolean;
}

/** Who may ring you for a one-to-one call. */
export type WhoCanCall = "everyone" | "following" | "chosen" | "nobody";

/** Save only "who can call me"; the DM switches stay as they are. */
export async function updateWhoCanCall(address: string, callsFrom: WhoCanCall): Promise<unknown> {
  return apiClient.post(`/dm/user-status/${(address || "").toLowerCase()}`, { callsFrom }, { isAuthRequired: true });
}

/** Save only "Messages sent to a list"; the DM switches stay as they are. */
export async function updateListMessages(address: string, listMessages: boolean): Promise<unknown> {
  return apiClient.post(`/dm/user-status/${(address || "").toLowerCase()}`, { listMessages }, { isAuthRequired: true });
}

export async function getDmUserStatus(
  address: string,
): Promise<DmUserStatus> {
  const addr = (address || "").toLowerCase();
  return apiClient.get<DmUserStatus>(`/dm/user-status/${addr}`, {
    isAuthRequired: true,
  });
}

/** Message kinds a creator's paid-DM plan can allow, as the API names them. */
export type DmPlanMessageType = "text" | "image" | "gif" | "audio" | "video" | "tip";

export interface DmPlanSettings {
  enabled: boolean;
  minTipDhb?: number;
  allowedMessageTypes?: DmPlanMessageType[];
}

/**
 * Rules a creator attached to DMs through their subscription plan
 * (`account.dmPlanId`). A failed lookup falls back to open DMs, same as web.
 */
export async function getDmPlanSettings(planId: string): Promise<DmPlanSettings> {
  try {
    const res: any = await apiClient.get(`/dm/plan/${encodeURIComponent(planId)}`, {
      isAuthRequired: true,
    });
    const settings = res?.result ?? res?.data ?? res;
    if (!settings || typeof settings !== "object") return { enabled: true };
    return {
      enabled: settings.enabled !== false,
      minTipDhb:
        typeof settings.minTipDhb === "number" && settings.minTipDhb > 0
          ? settings.minTipDhb
          : undefined,
      allowedMessageTypes: Array.isArray(settings.allowedMessageTypes)
        ? settings.allowedMessageTypes
        : undefined,
    };
  } catch {
    return { enabled: true };
  }
}

export async function updateDmUserStatus(
  address: string,
  status: DmDisableStatus,
  action: DmAction,
  perMessageFee?: number,
): Promise<{ message?: string; data?: DmUserStatus }> {
  const addr = (address || "").toLowerCase();
  const payload: Record<string, unknown> = { status, action };
  if (perMessageFee !== undefined) payload.perMessageFee = perMessageFee;
  return apiClient.post(`/dm/user-status/${addr}`, payload, {
    isAuthRequired: true,
  });
}



/** Permanently delete a conversation (hard-delete own msgs, remove from contacts). */
export async function deleteConversation(
  dmId: string,
  address: string,
  options: { forEveryone?: boolean } = {},
): Promise<{ success: boolean; message?: string; deletedMessages?: number }> {
  // forEveryone (1:1 chats): every message and the chat go for both people.
  return apiClient.delete(`/dm/conversation/${dmId}${options.forEveryone ? "?forEveryone=1" : ""}`, {
    data: options.forEveryone ? { address, forEveryone: true } : { address },
    isAuthRequired: true,
  } as any);
}

/**
 * "Mark unread from here" on one message (with `unread: true`): the chat shows
 * `count` in the list and its next open lands on that message.
 */
export interface UnreadFrom {
  messageId: string;
  at: string;
  count: number;
}

/** One person's own settings for one chat (only they see them). */
export interface ChatPref {
  conversationId: string;
  pinnedAt: string | null;
  archivedAt: string | null;
  mutedUntil: string | null;
  markedUnread: boolean;
  /** "Mark unread from here": lines from that message on (0 or missing = a plain dot). */
  markedUnreadCount?: number;
  /** Group/community chats: shown in the Chat list since then. */
  listedAt?: string | null;
  /** DMs: your messages in this chat are end-to-end encrypted since then. */
  encryptedAt?: string | null;
  /** DMs: your messages here go out in the other person's language since then. */
  translateOutAt?: string | null;
  /** Reactions to your messages you haven't seen; cleared when you open the chat. */
  reactions?: ChatReactionSummary | null;
  /** Your own photo behind this chat (only you see it). Null = the theme. */
  background?: ChatBackground | null;
}

/**
 * A chat background: the photo, how far it is zoomed (1 to 4) and how far it
 * is moved (percent of the frame, each way). Mirrors web chat-prefs.ts.
 */
export interface ChatBackground {
  url: string;
  scale: number;
  x: number;
  y: number;
}

/** Reactions other people left on your messages in a chat, not seen yet. */
export interface ChatReactionSummary {
  total: number;
  /** Most used first. */
  emojis: { emoji: string; count: number }[];
  last: { emoji: string; by: string; name: string | null; messageId: string; at: string };
}

/** Public Chat keeps only its waiting reactions in the settings store. */
export const PUBLIC_CHAT_PREF_ID = "live:global";

/**
 * Group, channel and community chats are communities underneath. Their
 * settings live beside the DM ones under this id. Mirrors web chat-prefs.ts.
 */
export function roomChatId(communityId: string): string {
  return `community:${communityId.toLowerCase()}`;
}

export async function getChatPrefs(): Promise<ChatPref[]> {
  const res: any = await apiClient.get(`/dm/chat-prefs`, { isAuthRequired: true } as any);
  const rows = res?.result ?? res?.data?.result;
  return Array.isArray(rows) ? rows : [];
}

export async function setChatPref(
  conversationId: string,
  patch: { pinned?: boolean; archived?: boolean; unread?: boolean; unreadFrom?: UnreadFrom; listed?: boolean; encrypted?: boolean; translateOut?: boolean; seenReactions?: true; mutedUntil?: string | null; background?: ChatBackground | null },
): Promise<void> {
  await apiClient.post(`/dm/chat-prefs/${encodeURIComponent(conversationId)}`, patch, { isAuthRequired: true });
}

/** Accept a message request: the chat moves from Requests to the inbox. */
export async function acceptMessageRequest(dmId: string): Promise<void> {
  await apiClient.post(`/dm/chat-prefs/${dmId}`, { accepted: true }, { isAuthRequired: true });
}

export async function bulkDeleteMessages(
  dmId: string,
  messageIds: string[],
  address: string,
): Promise<void> {
  await apiClient.post(
    "/dm/delete-messages",
    { dmId, messageIds, address },
    { isAuthRequired: true },
  );
}

export async function pinDmMessage(
  dmId: string,
  messageId: string,
  address: string,
): Promise<void> {
  await apiClient.post(
    `/dm/${dmId}/pin`,
    { messageId, address },
    { isAuthRequired: true },
  );
}

export async function unpinDmMessage(
  dmId: string,
  messageId: string,
  address: string,
): Promise<void> {
  await apiClient.delete(`/dm/${dmId}/pin`, {
    data: { messageId, address },
    isAuthRequired: true,
  } as any);
}

/** Price, who to pay, and (for the sender or a buyer) the real file. */
export async function getLockedMedia(messageId: ID): Promise<DmLockStatus> {
  return apiClient.get<DmLockStatus>(`/dm/locked/${messageId}`, { isAuthRequired: true });
}

/**
 * Hand in the tip that pays for a locked photo. `pending` means the payment
 * is not indexed yet; a `dmMediaUnlocked` socket event follows.
 */
export async function unlockLockedMedia(messageId: ID, txHash: string): Promise<DmLockStatus> {
  return apiClient.post<DmLockStatus>(`/dm/locked/${messageId}/unlock`, { txHash }, { isAuthRequired: true });
}

/**
 * The recipient has watched a view-once attachment (the server removes it for
 * both), or opened an on-open one (its countdown starts; `expiresAt` says when
 * it goes).
 */
export async function markDmMessageViewed(messageId: string): Promise<{ status?: string; expiresAt?: string; replaysLeft?: number }> {
  const res = await apiClient.post<{ status?: string; expiresAt?: string; replaysLeft?: number }>(`/dm/message/${encodeURIComponent(messageId)}/viewed`, {}, { isAuthRequired: true });
  return res && typeof res === "object" ? res : {};
}

/** Chat tabs: the person's own tabs, tab order and hidden built-ins. Mirrors web chat-tabs.ts. */
export interface ChatTab {
  id: string;
  name: string;
  emoji: string;
  /** DM ids, `community:<uuid>` for group/community chats, `public` for Public Chat. */
  chats: string[];
}
export interface ChatTabsState {
  tabs: ChatTab[];
  order: string[];
  hidden: string[];
}
export const BUILTIN_CHAT_TABS = ["all", "unread", "direct", "communities", "requests"] as const;
export const DEFAULT_CHAT_TABS: ChatTabsState = { tabs: [], order: [...BUILTIN_CHAT_TABS], hidden: [] };
export const PUBLIC_CHAT_TAB_ID = "public";
export const MAX_CHAT_TABS = 10;
export const MAX_CHAT_TAB_NAME = 20;

export async function getChatTabs(): Promise<ChatTabsState> {
  const res: any = await apiClient.get(`/dm/chat-tabs`, { isAuthRequired: true } as any);
  const r = res?.result ?? res?.data?.result;
  return r && Array.isArray(r.tabs) ? r : DEFAULT_CHAT_TABS;
}

export async function saveChatTabs(state: ChatTabsState): Promise<ChatTabsState | null> {
  const res: any = await apiClient.put(`/dm/chat-tabs`, state, { isAuthRequired: true });
  const r = res?.result ?? res?.data?.result;
  return r && Array.isArray(r.tabs) ? r : null;
}

/**
 * Where you stopped reading one chat, kept on the server so the app and the
 * website open it on the same line. Chat ids: a DM id, `community:<uuid>`,
 * or `live:<room>` for the public chat. Mirrors web read-position.ts.
 */
export interface ChatReadPosition {
  chatId: string;
  messageId: string;
  /** The line's own time (ISO). Lines after it are unread. */
  at: string;
  savedAt: string | null;
}

export async function getChatReadPosition(chatId: string): Promise<ChatReadPosition | null> {
  const res: any = await apiClient.get(`/dm/read-position/${encodeURIComponent(chatId)}`, { isAuthRequired: true } as any);
  const row = res?.result ?? res?.data?.result ?? null;
  return row && row.messageId && row.at ? row : null;
}

export async function saveChatReadPosition(chatId: string, messageId: string, at: string): Promise<void> {
  await apiClient.post(`/dm/read-position/${encodeURIComponent(chatId)}`, { messageId, at }, { isAuthRequired: true });
}
