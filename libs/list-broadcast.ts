/**
 * Private broadcasts from a Friends list (same as riftn-web lib/list-broadcast):
 * one message sent as separate 1:1 chats, so nobody sees who else got it and
 * replies stay private. The server holds the limits (50 people a send, 3 sends
 * and 150 people a day, the same message once a day) and skips blocked people,
 * closed DMs, paid DMs and anyone who opted out. This file asks it, then sends
 * one at a time.
 */
import * as Crypto from "expo-crypto";
import { apiClient } from "./api.client";
import { prepareOutgoing } from "./dm-e2ee/keys";
import { confirmDmSend } from "./dm-send-confirmation";
import type { WebSocketApi } from "../context/WebSocketContext";

export type BroadcastKind = "message" | "share";
export type BroadcastSkip = "invalid" | "self" | "blocked" | "closed" | "paid" | "opted_out";
export const LIST_MESSAGE_MAX = 1000;
export const LIST_PER_SEND = 50;

export interface BroadcastPlan {
  id: string | null;
  allowed: string[];
  skipped: { address: string; reason: BroadcastSkip }[];
  perBroadcast: number;
  perDay: number;
  recipientsPerDay: number;
  broadcastsLeft: number;
  recipientsLeft: number;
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

/** The same text in any case or spacing counts as the same message. */
export function normaliseForHash(kind: BroadcastKind, message: string) {
  return `${kind}:${message.replace(/\s+/g, " ").trim().toLowerCase()}`;
}

export const broadcastHash = (kind: BroadcastKind, message: string) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, normaliseForHash(kind, message));

/** People counted once, lower case, the sender left out. */
export function uniqueRecipients(addresses: string[], me?: string | null) {
  const self = (me || "").toLowerCase();
  return [...new Set(addresses.map((a) => a.toLowerCase()))].filter((a) => /^0x[0-9a-f]{40}$/.test(a) && a !== self);
}

async function reserve(kind: BroadcastKind, message: string, recipients: string[], dryRun: boolean): Promise<BroadcastPlan> {
  try {
    const res: any = await apiClient.post(
      "/dm/broadcast/reserve",
      { kind, contentHash: await broadcastHash(kind, message), recipients, dryRun },
      { isAuthRequired: true },
    );
    const plan = res?.result ?? res?.data?.result ?? res?.data ?? res;
    if (!plan || !Array.isArray(plan.allowed)) throw new Error("Unexpected answer");
    return plan as BroadcastPlan;
  } catch (error: any) {
    if (error?.status === 429 || error?.status === 400) throw new BroadcastRefused(error.message, error.code || "refused");
    throw error;
  }
}

/** Who would get it and what is left today. Records nothing. */
export const previewBroadcast = (kind: BroadcastKind, message: string, recipients: string[]) =>
  reserve(kind, message, recipients, true);

export type SendOutcome = "sent" | "failed";

/** Reserve, then send each private message in turn. Stops when `shouldContinue` says so. */
export async function sendBroadcast(
  kind: BroadcastKind,
  message: string,
  recipients: string[],
  ws: WebSocketApi,
  shouldContinue: () => boolean,
  onProgress?: (address: string, outcome: SendOutcome) => void,
) {
  const plan = await reserve(kind, message, recipients, false);
  const results: Record<string, SendOutcome> = {};
  for (const address of plan.allowed) {
    if (!shouldContinue()) break;
    try {
      const created: any = await apiClient.post("/dm/create", { recipientAddress: address }, { isAuthRequired: true });
      const id = created?.data?._id ?? created?.result?.data?._id ?? created?._id;
      if (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)) throw new Error("Conversation unavailable");
      const wire = await prepareOutgoing(address, message);
      const payload = { dmId: id, content: wire.content, type: "msg" };
      await ws.whenDmReady("");
      await confirmDmSend({
        on: (event: string, handler: any) => (event === "disconnected" ? () => {} : ws.on(event as any, handler)),
        emit: () => ws.emitAuthed("sendMessage" as any, payload),
      } as any, payload as any);
      results[address] = "sent";
    } catch {
      results[address] = "failed";
    }
    onProgress?.(address, results[address]);
  }
  return { plan, results };
}
