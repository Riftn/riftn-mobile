/**
 * Sends what is in the Share sheet to the people and groups picked there: a
 * Riftn link with a note, or photos, files and words from another app. Private
 * chats go through the normal send queue, so each one shows its own bubble.
 */
import * as VideoThumbnails from "expo-video-thumbnails";
import { validateAttachment } from "../../libs/attachments";
import { CHAT_LIMIT } from "../../libs/community-tools";
import { DM_PHOTO_BATCH_LIMIT } from "../../libs/dm-e2ee/media";
import { fileTooBigMessage, shrinkPickedPhoto } from "../../libs/photo-upload-prep";
import type { SharedInFile } from "../../libs/shared-in";
import { PaidChatError, shareToMany, type ShareOutcome } from "../../libs/share-to-many";
import { localFileSize } from "../../libs/upload-limits";
import { dmActions, dmState } from "../../store/dm.store";
import { apiClient } from "../../libs/api.client";
import { uploadLiveChatImage } from "../livechat.service";
import { sendCommunityLine, type BulkSender } from "./bulk-reply";
import { getDmUserStatus } from "./dm.api";
import { dmSendQueue } from "./dm.send";
import type { DmConversation, DmUser } from "./dm.types";

export type ShareTarget =
  | { kind: "group"; id: string; name: string }
  | { kind: "person"; address: string; name: string; conversationId?: string; person?: Partial<DmUser> };

type PersonTarget = Extract<ShareTarget, { kind: "person" }>;

export const shareTargetKey = (to: ShareTarget) =>
  to.kind === "group" ? `group:${to.id}` : `person:${to.address.toLowerCase() || to.conversationId}`;

/** Kept while the sheet is open, so sending again after a failure never repeats what already went. */
export class ShareProgress {
  done = new Map<string, number>();
  chatIds = new Map<string, string>();
  /** Bubbles that did not go out, by chat and part. */
  bubbles = new Map<string, { tempId: string; words: string }>();
}

/** A file this chat can't take, in words for the sender. */
export class ShareFileError extends Error {}

export type ReadyFile = SharedInFile & { size: number; thumbnailUri?: string };

const LIMITS = { image: 10 * 1024 * 1024, video: 50 * 1024 * 1024, audio: 20 * 1024 * 1024 } as const;

/** The files as a chat takes them: big photos made smaller, anything too big refused. */
export async function prepareShareFiles(files: SharedInFile[]): Promise<ReadyFile[]> {
  const ready: ReadyFile[] = [];
  for (const file of files) {
    let next: ReadyFile = { ...file, size: file.size ?? (await localFileSize(file.uri)) ?? 0 };
    if (file.kind === "file") {
      const check = validateAttachment({ uri: next.uri, name: next.name, mimeType: next.mimeType, size: next.size });
      if (!check.ok) throw new ShareFileError(check.error);
      ready.push(next);
      continue;
    }
    // A HEIC photo is redrawn whatever its size: most phones can't show one.
    if (file.kind === "image" && file.mimeType !== "image/gif" && (next.size > LIMITS.image || /hei[cf]/i.test(file.mimeType))) {
      const small = await shrinkPickedPhoto({ uri: file.uri, mimeType: file.mimeType, fileName: file.name, fileSize: next.size });
      if (small.uri !== file.uri) next = { ...next, uri: small.uri, mimeType: small.mimeType || "image/jpeg", size: small.fileSize ?? next.size };
    }
    if (next.size > LIMITS[file.kind]) throw new ShareFileError(fileTooBigMessage(LIMITS[file.kind]));
    if (file.kind === "video") {
      next.thumbnailUri = await VideoThumbnails.getThumbnailAsync(file.uri, { time: 500 }).then((shot) => shot.uri, () => undefined);
    }
    ready.push(next);
  }
  return ready;
}

type DmPart = { words: string; files: ReadyFile[] };

/** Photos go together, everything else one by one, and the words sit on the first. */
export function dmParts(words: string, files: ReadyFile[]): DmPart[] {
  const parts: DmPart[] = [];
  for (const file of files) {
    const last = parts[parts.length - 1];
    if (file.kind === "image" && last?.files[0].kind === "image" && last.files.length < DM_PHOTO_BATCH_LIMIT) last.files.push(file);
    else parts.push({ words: parts.length ? "" : words, files: [file] });
  }
  return parts.length ? parts : [{ words, files: [] }];
}

async function costsTokens(address: string, me: string): Promise<boolean> {
  const raw: any = await getDmUserStatus(address);
  const status = raw?.data ?? raw?.result ?? raw;
  if (!(Number(status?.perMessageFee) > 0)) return false;
  return !status.freeAccessUsers?.some((free: string) => free.toLowerCase() === me.toLowerCase());
}

/** A first chat with someone, put in the store with both people so its messages can be encrypted. */
async function openChat(to: PersonTarget, me: BulkSender): Promise<string> {
  const created: any = await apiClient.post("/dm/create", { recipientAddress: to.address }, { isAuthRequired: true });
  const id = created?.data?._id ?? created?.result?.data?._id ?? created?._id;
  if (typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id)) throw new Error("Conversation unavailable");
  if (!dmState.contactsById[id]) {
    const now = new Date().toISOString();
    dmActions.upsertContacts([{
      _id: id,
      conversationType: "dm",
      participants: [
        { participant: { ...to.person, address: to.address } },
        { participant: { _id: me.userId, address: me.address, username: me.username, displayName: me.displayName } },
      ],
      createdAt: now,
      updatedAt: now,
    } as DmConversation]);
  }
  return id;
}

const GROUP_PHOTO_TYPES = /^image\/(jpeg|png|gif|webp)$/;

export async function sendShare({ words, files, targets, me, progress }: {
  words: string;
  /** Already through `prepareShareFiles`. */
  files: ReadyFile[];
  targets: ShareTarget[];
  me: BulkSender;
  progress: ShareProgress;
}): Promise<Map<string, ShareOutcome>> {
  const { chatIds, bubbles } = progress;
  const checked = new Set<string>();

  const toPerson = async (to: PersonTarget, part: DmPart, index: number) => {
    const key = shareTargetKey(to);
    if (!checked.has(key)) {
      if (await costsTokens(to.address, me.address)) throw new PaidChatError();
      checked.add(key);
    }
    const conversationId = chatIds.get(key) ?? to.conversationId ?? (await openChat(to, me));
    chatIds.set(key, conversationId);

    const slot = `${key}#${index}`;
    const before = bubbles.get(slot);
    let tempId: string;
    if (before && before.words === part.words && dmSendQueue.retry(before.tempId)) {
      tempId = before.tempId;
    } else {
      if (before) dmSendQueue.discard(conversationId, before.tempId);
      const line = { conversationId, userId: me.userId, address: me.address };
      const [file] = part.files;
      if (!file) tempId = dmSendQueue.sendText({ ...line, content: part.words });
      else if (part.files.length > 1) {
        tempId = dmSendQueue.sendPhotos({ ...line, caption: part.words, files: part.files.map(({ uri, mimeType }) => ({ uri, mimeType })) });
      } else {
        tempId = dmSendQueue.sendMedia({
          ...line,
          uri: file.uri,
          thumbnailUri: file.thumbnailUri,
          mediaType: file.kind,
          mimeType: file.mimeType,
          caption: part.words,
          fileName: file.name,
          fileSize: file.size,
        });
      }
      bubbles.set(slot, { tempId, words: part.words });
    }
    if (!(await dmSendQueue.waitForDelivery(tempId))) throw new Error("not sent");
    bubbles.delete(slot);
  };

  // One upload serves every group.
  const uploads = new Map<string, Promise<string>>();
  const photoUrl = (file: ReadyFile) => {
    const type = GROUP_PHOTO_TYPES.test(file.mimeType) ? file.mimeType : "image/jpeg";
    const known = uploads.get(file.uri) ?? uploadLiveChatImage(file.uri, type, file.name, me.address).then((up) => up.url);
    uploads.set(file.uri, known);
    return known;
  };
  const groupParts: { words: string; file?: ReadyFile }[] = files.length
    ? files.map((file, i) => ({ words: i ? "" : words, file }))
    : [{ words }];
  const toGroup = async (to: ShareTarget, part: { words: string; file?: ReadyFile }) =>
    sendCommunityLine((to as { id: string }).id, me, part.words.slice(0, CHAT_LIMIT), part.file ? await photoUrl(part.file) : undefined);

  const listed = <T extends ShareTarget>(list: T[]) => list.map((to) => ({ key: shareTargetKey(to), to }));
  const [people, groups] = await Promise.all([
    shareToMany(listed(targets.filter((to): to is PersonTarget => to.kind === "person")), dmParts(words, files), progress.done, toPerson),
    shareToMany(listed(targets.filter((to) => to.kind === "group")), groupParts, progress.done, toGroup),
  ]);
  return new Map([...people, ...groups]);
}
