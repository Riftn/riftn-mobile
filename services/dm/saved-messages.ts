import { apiClient } from "../../libs/api.client";
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { DmMessage } from './dm.types';

export interface SavedMessage {
  self?: boolean;
  conversationId: string;
  messageId: string;
  /** The line as the chat shows it; null when it was deleted or you can no longer see it. */
  message?: DmMessage | null;
  /** The other person in a 1:1 chat, for opening encrypted lines. */
  peer?: string | null;
}
/** `pinned`: this folder's pinned messages, first page only, left out of `items`. */
interface SavedPage { items: SavedMessage[]; next: string | null; pinned?: SavedMessage[] }

export async function sendToSaved(content: string) {
  const result = await apiClient.post<{ messageId: string }>('/dm/saved-messages', { content }, { isAuthRequired: true });
  if (!result?.messageId) throw new Error('Missing saved message');
}

/** A Saved messages folder. One level: `parent` is always null. */
/** `pinned` folders show in their own row above the rest. */
export interface SavedFolder { id: string; name: string; parent: string | null; pinned?: boolean }
export interface SavedFolders { folders: SavedFolder[]; placements: Record<string, string>; pins?: string[] }

/** Folders sit at the top of Saved messages, never inside each other. */
export const MAX_SAVED_FOLDER_DEPTH = 1;
export const MAX_SAVED_FOLDER_NAME = 40;

/** One level of Saved messages: `folder` null = the top level (nothing filed). */
export function useSavedMessages(address: string, open: boolean, folder: string | null = null) {
  return useInfiniteQuery({
    queryKey: ['saved-dm-messages', address.toLowerCase(), folder ?? 'root'],
    enabled: open && !!address,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const before = pageParam ? `&before=${encodeURIComponent(pageParam)}` : '';
      return apiClient.get<SavedPage>(`/dm/saved-messages?full=1&pins=1&folder=${encodeURIComponent(folder ?? 'root')}${before}`, { isAuthRequired: true });
    },
    getNextPageParam: page => page.next ?? undefined,
    staleTime: 0,
  });
}

export function savedFoldersKey(address: string) {
  return ['saved-dm-folders', address.toLowerCase()];
}

export function useSavedFolders(address: string, open: boolean) {
  return useQuery({
    queryKey: savedFoldersKey(address),
    enabled: open && !!address,
    queryFn: () => apiClient.get<SavedFolders>('/dm/saved-folders', { isAuthRequired: true }),
    // One level: anything still nested from before reads as a top-level folder.
    select: (data: SavedFolders) => ({ ...data, folders: data.folders.map(f => ({ ...f, parent: null })), pins: data.pins ?? [] }),
    staleTime: 0,
  });
}

/** Pin or unpin a saved message: pinned ones sit at the top of their folder. */
export function pinSavedMessage(messageId: string, pinned: boolean) {
  return apiClient.post<SavedFolders>('/dm/saved-folders/pin', { messageId, pinned }, { isAuthRequired: true });
}

export function putSavedFolders(folders: SavedFolder[]) {
  return apiClient.put<SavedFolders>('/dm/saved-folders', { folders }, { isAuthRequired: true });
}

/** File saved messages into a folder (null = back to the top level). */
export async function moveSavedMessages(messageIds: string[], folderId: string | null) {
  let result: SavedFolders | null = null;
  for (let i = 0; i < messageIds.length; i += 100) {
    result = await apiClient.post<SavedFolders>('/dm/saved-folders/move', { messageIds: messageIds.slice(i, i + 100), folderId }, { isAuthRequired: true });
  }
  return result;
}

export function newSavedFolderId() {
  return `f_${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
}

/** How deep a folder sits (top level = 1). */
export function savedFolderDepth(folders: SavedFolder[], id: string | null): number {
  let depth = 0;
  for (let at = id; at && depth <= MAX_SAVED_FOLDER_DEPTH; depth += 1) at = folders.find(f => f.id === at)?.parent ?? null;
  return depth;
}

/** Folders from the top down to `id`, for the breadcrumb. */
export function savedFolderPath(folders: SavedFolder[], id: string | null): SavedFolder[] {
  const path: SavedFolder[] = [];
  for (let at = id; at && path.length <= MAX_SAVED_FOLDER_DEPTH;) {
    const folder = folders.find(f => f.id === at);
    if (!folder) break;
    path.unshift(folder);
    at = folder.parent;
  }
  return path;
}

/** Every folder in tree order with its depth, for the "Move to folder" list. */
export function savedFolderTree(folders: SavedFolder[]): { folder: SavedFolder; depth: number }[] {
  const out: { folder: SavedFolder; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const folder of folders.filter(f => f.parent === parent).sort((a, b) => a.name.localeCompare(b.name))) {
      out.push({ folder, depth });
      if (depth < MAX_SAVED_FOLDER_DEPTH) walk(folder.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Save (into `folderId` when given, else the top level) or unsave a message. */
export async function setSavedMessage(conversationId: string, messageId: string, saved: boolean, folderId?: string | null) {
  const path = `/dm/saved-messages/${encodeURIComponent(conversationId)}/${encodeURIComponent(messageId)}`;
  await apiClient.post(path, saved && folderId ? { saved, folderId } : { saved }, { isAuthRequired: true });
}
