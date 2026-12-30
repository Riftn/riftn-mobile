/**
 * The file on a post (/api/post-files), the app half of the website's
 * src/lib/api/dehub/post-files.ts. The feed only carries its name, size and
 * price; the server decides who may have the file itself and answers with a
 * link that stops working after 15 minutes.
 */
import { apiClient } from '../libs/api.client';
import { getAuthToken } from '../libs/auth.utils';
import type { DriveKind } from './drive.service';
import type { FileCheck } from './safety.service';

export interface PostFile {
  name: string;
  size: number;
  mime: string;
  kind: DriveKind | string;
  /** Whole tokens; 0 is free. */
  price: number;
}

/** What the composer holds until the post goes out. */
export interface PostFileDraft extends Omit<PostFile, 'price'> {
  fileId: string;
  /** As typed: digits only, empty is free. */
  price: string;
}

export interface PostFileState {
  price: number;
  mine: boolean;
  owned: boolean;
  available: boolean;
  /** Only for the creator. */
  sold?: number;
  /** What the virus check said. Missing while the server hasn't looked yet. */
  safety?: FileCheck | null;
}

export const MAX_FILE_PRICE = 1_000_000;

async function call<T>(path: string, method: 'GET' | 'POST', signedIn: boolean): Promise<T> {
  const payload = await apiClient.fetch(`/post-files/${path}`, { method, isAuthRequired: signedIn, quiet: true });
  return (payload && typeof payload === 'object' && 'result' in payload ? payload.result : payload) as T;
}

export const postFilesApi = {
  state: async (tokenId: string) => call<PostFileState>(tokenId, 'GET', !!(await getAuthToken())),
  /** Safe to repeat: the server charges once per person and post. */
  buy: (tokenId: string) => call<{ owned: true; already?: boolean; balance: string }>(`${tokenId}/buy`, 'POST', true),
  download: (tokenId: string) => call<{ url: string; name: string; size: number; mime: string }>(`${tokenId}/download`, 'POST', true),
};

export const postFileKey = (tokenId: string, viewer?: string | null) => ['post-file', tokenId, viewer?.toLowerCase() ?? 'guest'] as const;

/** Digits only, no leading zeros, never over the ceiling. */
export function cleanFilePrice(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '').slice(0, 7);
  return digits && Number(digits) > MAX_FILE_PRICE ? String(MAX_FILE_PRICE) : digits;
}

/** What goes to the server with the post, or nothing when the post can't carry a file. */
export function filePart(file: PostFileDraft | null | undefined, postType: string): string | undefined {
  if (!file || (postType !== 'feed-simple' && postType !== 'feed-images')) return undefined;
  return JSON.stringify({ fileId: file.fileId, price: Number(file.price) || 0 });
}

const SHOWN: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", heif: "image/heif", avif: "image/avif",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm",
};

/** The type of a picture or video a post can show by itself, or null when it can only be handed out as a file. */
export function shownAs(name: string, mime?: string): string | null {
  const known = Object.values(SHOWN);
  if (mime && known.includes(mime)) return mime;
  // Some phones and folders hand over a file without saying what it is.
  if (mime && mime !== "application/octet-stream") return null;
  return SHOWN[name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}
