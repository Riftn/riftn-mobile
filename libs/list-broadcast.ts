/**
 * One message, voice note or video to everyone on a Friends list, each in
 * their own private chat, now or later (same as web lib/list-broadcast). The
 * server does the sending, holds the limits and leaves out people who blocked
 * you, don't take these messages or have no tie to you. This file only asks it.
 */
import { apiClient } from "./api.client";
import { prepareOutgoing } from "./dm-e2ee/keys";
import { xhrUploadFormData } from "./xhr-upload";

export type BroadcastKind = "message" | "share" | "voice" | "video";
export type BroadcastSkip = "invalid" | "self" | "blocked" | "closed" | "paid" | "opted_out" | "stranger" | "encrypted";
export const LIST_MESSAGE_MAX = 1000;
export const LIST_PER_SEND = 250;
/** Furthest ahead a list message can wait. */
export const LIST_MAX_DAYS = 30;

export interface BroadcastPlan {
  id: string | null;
  allowed: string[];
  skipped: { address: string; reason: BroadcastSkip }[];
  /** Chats you encrypted: these want the words sealed. */
  encrypted: string[];
  sendAt: string;
  broadcastsLeft: number;
  recipientsLeft: number;
}

/** A list message of yours, waiting or sent in the last week. */
export interface SentBroadcast {
  _id: string;
  kind: BroadcastKind;
  text: string;
  people: number;
  sendAt: string;
  waiting: number;
  sent: number;
  failed: number;
}

export interface BroadcastDraft {
  kind: BroadcastKind;
  text: string;
  recipients: string[];
  sendAt?: Date | null;
}

export interface BroadcastMedia {
  kind: "voice" | "video";
  uri: string;
  name: string;
  mimeType: string;
  seconds?: number;
}

export class BroadcastRefused extends Error {
  constructor(message: string, readonly code: string) { super(message); }
}

/** One message line: a note above the link, like every other share in chat. */
export function broadcastText(kind: BroadcastKind, text: string, link?: string) {
  const note = text.trim().slice(0, LIST_MESSAGE_MAX);
  if (kind === "share" && link) return note ? `${note}\n${link}` : link;
  return note;
}

/** People counted once, lower case, the sender left out. */
export function uniqueRecipients(addresses: string[], me?: string | null) {
  const self = (me || "").toLowerCase();
  return [...new Set(addresses.map((a) => a.toLowerCase()))].filter((a) => /^0x[0-9a-f]{40}$/.test(a) && a !== self);
}

/** The server's "no" keeps its reason; anything else is a passing failure. */
async function asked<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error: any) {
    const status = error?.status ?? 0;
    if (status >= 400 && status < 500 && status !== 401) throw new BroadcastRefused(error.message, error.code ?? "refused");
    throw error;
  }
}

const post = (body: Record<string, unknown>) => asked(async () => {
  const res = await apiClient.post<{ result: BroadcastPlan }>("/dm/broadcast/send", body, { isAuthRequired: true });
  if (!Array.isArray(res?.result?.allowed)) throw new Error("Unexpected answer");
  return res.result;
});

const when = (sendAt?: Date | null) => (sendAt
  ? { sendAt: sendAt.toISOString(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }
  : {});

/** Who would get it and what is left that day. Sends nothing. */
export const planBroadcast = (draft: Omit<BroadcastDraft, "text">) =>
  post({ kind: draft.kind, recipients: draft.recipients, ...when(draft.sendAt), dryRun: true });

/** Hand it to the server, which sends it even if the app is closed. */
export async function sendBroadcast(draft: BroadcastDraft, plan: BroadcastPlan, media?: BroadcastMedia | null, onProgress?: (percent: number) => void) {
  let mediaId: string | undefined;
  if (media) {
    const form = new FormData();
    form.append("file", { uri: media.uri, name: media.name, type: media.mimeType } as unknown as Blob);
    if (media.seconds) form.append("voiceDuration", String(media.seconds));
    if (draft.sendAt) form.append("later", "true");
    mediaId = (await asked(() => xhrUploadFormData<{ mediaId: string }>({
      endpoint: "/dm/broadcast/media", formData: form, onProgress: (part) => onProgress?.(Math.round(part * 100)),
    }))).mediaId;
  }
  const sealed: Record<string, string> = {};
  for (const address of plan.encrypted ?? []) {
    const wire = await prepareOutgoing(address, draft.text);
    if (wire.encrypted) sealed[address] = wire.content;
  }
  return post({ kind: draft.kind, text: draft.text, recipients: draft.recipients, sealed, ...(mediaId ? { mediaId } : {}), ...when(draft.sendAt) });
}

export async function listBroadcasts(): Promise<SentBroadcast[]> {
  const res = await apiClient.get<{ result: SentBroadcast[] }>("/dm/broadcast/sent", { isAuthRequired: true });
  return res?.result ?? [];
}

/** Stop the ones that haven't gone out yet. */
export async function stopBroadcast(id: string): Promise<void> {
  await asked(() => apiClient.delete(`/dm/broadcast/sent/${encodeURIComponent(id)}`, { isAuthRequired: true }));
}
