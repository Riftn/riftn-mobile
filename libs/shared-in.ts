import { decodePart } from "./decode-part";

/**
 * What another app shared into Riftn (photos, videos, files, text or a link
 * from the phone's share menu), held from the moment it arrives until the chat
 * or the composer the person picked has taken it.
 *
 * It lives in memory only: the files sit in the app's own cache, and the
 * chosen screen gets the share's id as a route param and takes it once.
 */
export type SharedInKind = "image" | "video" | "audio" | "file";

export interface SharedInFile {
  uri: string;
  kind: SharedInKind;
  name: string;
  mimeType: string;
  size?: number;
}

export interface SharedIn {
  id: string;
  text?: string;
  files: SharedInFile[];
  /** The chat the person tapped in the phone's own share menu. */
  target?: ShareTargetRef;
}

export interface ShareTargetRef {
  /** The account that published it; another account must not post into it. */
  account: string;
  kind: "dm" | "group";
  /** Conversation id for a private chat, slug for a group. */
  id: string;
}

const EXTENSION_KINDS: Record<string, SharedInKind> = {
  jpg: "image", jpeg: "image", png: "image", gif: "image", webp: "image", heic: "image", heif: "image",
  mp4: "video", mov: "video", m4v: "video", webm: "video", mkv: "video", "3gp": "video",
  mp3: "audio", m4a: "audio", aac: "audio", wav: "audio", ogg: "audio", opus: "audio", flac: "audio",
};

export function sharedKind(mimeType: string | undefined, name: string): SharedInKind {
  const top = (mimeType || "").split("/")[0];
  if (top === "image" || top === "video" || top === "audio") return top;
  return EXTENSION_KINDS[name.split(".").pop()?.toLowerCase() ?? ""] ?? "file";
}

type RawFile = { uri?: string; name?: string; mimeType?: string; size?: number };
type RawShare = { id?: string; text?: string; subject?: string; files?: RawFile[]; target?: string };

const MAX_TEXT = 5000;

/** The native side's payload in the app's own shape, or null when it holds nothing. */
export function readSharedIn(raw: RawShare | null | undefined): SharedIn | null {
  if (!raw?.id) return null;
  const files = (raw.files ?? []).filter((f): f is RawFile & { uri: string } => !!f?.uri).map((f) => {
    const name = f.name || decodePart(f.uri.split("/").pop() || "file");
    return {
      uri: f.uri,
      name,
      kind: sharedKind(f.mimeType, name),
      mimeType: f.mimeType || "application/octet-stream",
      ...(f.size ? { size: f.size } : {}),
    };
  });
  const text = sharedText(raw.text, raw.subject);
  if (!files.length && !text) return null;
  const target = parseShareTarget(raw.target);
  return { id: raw.id, files, ...(text ? { text } : {}), ...(target ? { target } : {}) };
}

export function isBareShareUrl(text?: string): boolean {
  return /^https?:\/\/\S+$/i.test(text ?? "");
}

/** Browsers send the page title as the subject and the bare link as the text. */
export function sharedText(text?: string, subject?: string): string | undefined {
  const body = text?.trim() ?? "";
  const title = subject?.trim() ?? "";
  const joined = title && isBareShareUrl(body) ? `${title}\n${body}` : body || title;
  return joined ? joined.slice(0, MAX_TEXT) : undefined;
}

export const shareTargetId = (t: ShareTargetRef) => `${t.account.toLowerCase()}|${t.kind}|${t.id}`;

export function parseShareTarget(value?: string | null): ShareTargetRef | undefined {
  const [account, kind, id, extra] = (value ?? "").split("|");
  if (!account || !id || extra !== undefined || (kind !== "dm" && kind !== "group")) return undefined;
  return { account, kind, id };
}

/** Group chats take photos and text; anything else has to go to a private chat, Public Chat or a post. */
export const groupCanTake = (share: SharedIn) => share.files.every((f) => f.kind === "image");

/** A post holds photos, or one video, or one song, or just words. Documents alone make no post. */
export const postCanTake = (share: SharedIn) => !share.files.length || share.files.some((f) => f.kind !== "file");

/** The iPhone share menu opens the app with this; what was shared is already waiting. */
export const isSharedInLink = (url: string) => /^dehub:\/\/shared-in\/?$/i.test(url);

let held: SharedIn | null = null;

/** Leaves a share for the screen that is about to open. */
export function handOverShare(share: SharedIn): string {
  held = share;
  return share.id;
}

/** The share with this id, once. A second reader, or an older screen, gets nothing. */
export function takeShare(id: string | undefined): SharedIn | null {
  if (!id || held?.id !== id) return null;
  const share = held;
  held = null;
  return share;
}

const isWebAddress = (value: string) => {
  try {
    return /^https?:$/.test(new URL(value).protocol);
  } catch {
    return false;
  }
};

/** What a "Share to Riftn" link on a website carries (riftn.com/share?url=&text=&title=), or null. Same rules as web. */
export function readShareLink(query: string): SharedIn | null {
  const params = new URLSearchParams(query);
  const read = (key: string, max: number) => Array.from((params.get(key) ?? "").trim()).slice(0, max).join("");
  const given = params.get("url")?.trim() ?? "";
  const url = given.length <= 2000 && isWebAddress(given) ? given : "";
  const words = read("text", 500);
  if (!url && !words) return null;
  const body = !url || words.includes(url) ? words : [words, url].filter(Boolean).join("\n");
  return { id: `link-${Date.now()}`, files: [], text: sharedText(body, read("title", 200)) };
}

let linked: SharedIn | null = null;
const linkListeners = new Set<() => void>();

/** A share link that opened the app waits here until the picker takes it. */
export function leaveShareLink(share: SharedIn): void {
  linked = share;
  linkListeners.forEach((listener) => listener());
}

export function takeShareLink(): SharedIn | null {
  const share = linked;
  linked = null;
  return share;
}

export function addShareLinkListener(listener: () => void): { remove: () => void } {
  linkListeners.add(listener);
  return { remove: () => linkListeners.delete(listener) };
}
