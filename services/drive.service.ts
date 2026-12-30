/**
 * My Files (drive) REST endpoints, shared with the website's
 * src/lib/api/dehub/drive.ts: same routes, same shapes, same error codes.
 * The uploader lives in libs/driveUploads.ts.
 */
import { apiClient } from '../libs/api.client';

export type DriveKind = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'archive' | 'program' | 'other';

export interface DriveFile {
  id: string;
  name: string;
  folderId: string | null;
  size: number;
  mime: string;
  kind: DriveKind;
  fileId: string | null;
  starred: boolean;
  trashedAt: string | null;
  status: string;
  downloads: number;
  createdAt: string;
  updatedAt: string;
  shared?: boolean;
}

export interface DriveFolder {
  id: string;
  name: string;
  parentId: string | null;
  trashedAt: string | null;
  createdAt: string;
  shared?: boolean;
}

export interface DriveQuota {
  limitBytes: number;
  usedBytes: number;
  freeBytes: number;
  baseBytes: number;
  badgeBytes: number;
  paidBytes: number;
}

export interface DriveSummary {
  quota: DriveQuota;
  files: number;
  trash: { files: number; bytes: number };
  copies: { copies: number; lastChecked: string | null; making: boolean };
  paidTiers: boolean;
  maxFileBytes: number;
}

export interface DriveListing {
  path: { id: string; name: string }[];
  folders: DriveFolder[];
  files: DriveFile[];
  trashDays?: number;
}

export type DriveShareMode = 'link' | 'people' | 'public';
export type DriveShareRole = 'view' | 'download' | 'add';

export interface DriveShare {
  id: string;
  slug: string;
  fileId: string | null;
  folderId: string | null;
  mode: DriveShareMode;
  role: DriveShareRole;
  people: string[];
  expiresAt: string | null;
  hasPassword: boolean;
  paused: boolean;
  pausedReason: string | null;
  views: number;
  createdAt: string;
}

export interface DriveCopy {
  where: 'cloud' | 'node';
  label: string;
  status: 'ok' | 'making';
  lastChecked: string | null;
}

export interface DriveFileInfo {
  file: DriveFile;
  copies: DriveCopy[];
  shares: DriveShare[];
  path: { id: string; name: string }[];
}

export interface SharedWithMe {
  slug: string;
  role: DriveShareRole;
  file: DriveFile | null;
  folder: DriveFolder | null;
  owner: { username: string | null; displayName?: string; avatar?: string };
  sharedAt: string;
}

/** Throws the server's error code (storage_full, program_file_no_link, ...) when the envelope says it failed. */
export function unwrapDrive<T>(payload: unknown): T {
  const env = payload as { status?: unknown; result?: T; error?: string; code?: string; message?: string } | null;
  if (env && typeof env === 'object' && env.status === false) {
    throw Object.assign(new Error(env.code || env.error || env.message || 'drive_failed'), { code: env.code || env.error });
  }
  return env && typeof env === 'object' && 'result' in env ? (env.result as T) : (payload as T);
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export async function driveCall<T>(endpoint: string, options: { method?: Method; body?: unknown; params?: Record<string, unknown> } = {}): Promise<T> {
  const payload = await apiClient.fetch(`/drive${endpoint}`, {
    method: options.method ?? 'GET',
    body: options.body,
    params: options.params,
    isAuthRequired: true,
    quiet: true,
  });
  return unwrapDrive<T>(payload);
}

export const driveApi = {
  summary: () => driveCall<DriveSummary>('/me'),
  list: (params: { folderId?: string | null; filter?: string; q?: string; sort?: string }) =>
    driveCall<DriveListing>('/list', { params: { folderId: params.folderId || undefined, filter: params.filter, q: params.q || undefined, sort: params.sort } }),
  biggest: () => driveCall<DriveFile[]>('/biggest'),
  sharedWithMe: () => driveCall<SharedWithMe[]>('/shared-with-me'),
  createFolder: (name: string, parentId?: string | null) => driveCall<DriveFolder>('/folders', { method: 'POST', body: { name, parentId: parentId || undefined } }),
  renameFolder: (id: string, name: string) => driveCall<DriveFolder>(`/folders/${id}`, { method: 'PATCH', body: { name } }),
  trashFolder: (id: string) => driveCall<{ ok: boolean }>(`/folders/${id}`, { method: 'DELETE' }),
  restoreFolder: (id: string) => driveCall<DriveFolder>(`/folders/${id}/restore`, { method: 'POST' }),
  info: (id: string) => driveCall<DriveFileInfo>(`/files/${id}`),
  updateFile: (id: string, body: { name?: string; folderId?: string | null; starred?: boolean }) => driveCall<DriveFile>(`/files/${id}`, { method: 'PATCH', body }),
  download: (id: string, inline = false) =>
    driveCall<{ url: string; name: string; size: number; mime: string }>(`/files/${id}/download`, { params: { inline: inline ? '1' : undefined } }),
  bulk: (body: { ids?: string[]; folderIds?: string[]; action: 'trash' | 'restore' | 'star' | 'unstar' | 'move' | 'erase'; folderId?: string | null }) =>
    driveCall<{ ok: boolean }>('/bulk', { method: 'POST', body }),
  emptyTrash: () => driveCall<{ erased: number }>('/trash/empty', { method: 'POST' }),
  createShare: (body: { fileId?: string; folderId?: string; mode: DriveShareMode; role: DriveShareRole; people?: string[]; expires?: string; password?: string }) =>
    driveCall<DriveShare>('/shares', { method: 'POST', body }),
  updateShare: (id: string, body: { role?: DriveShareRole; expires?: string; paused?: boolean; people?: string[] }) =>
    driveCall<DriveShare>(`/shares/${id}`, { method: 'PATCH', body }),
  deleteShare: (id: string) => driveCall<{ ok: boolean }>(`/shares/${id}`, { method: 'DELETE' }),
};

export const shareUrl = (slug: string) => `https://riftn.com/f/${slug}`;

/** A stable error code from a failed call (storage_full, program_file_no_link, ...). */
export function driveErrorCode(err: unknown): string {
  const e = err as { code?: unknown; message?: unknown; status?: unknown } | null;
  if (e && typeof e.code === 'string' && /^[a-z_]+$/.test(e.code)) return e.code;
  const message = e && typeof e.message === 'string' ? e.message : String(err ?? '');
  if (/^[a-z_]+$/.test(message)) return message;
  // A 409 with a sentence instead of a code is still the space check.
  if (e?.status === 409 && /full|space|storage/i.test(message)) return 'storage_full';
  if (e?.status === 404) return 'file_not_found';
  return 'drive_failed';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const v = bytes / 1024 ** i;
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')} ${units[i]}`;
}

/** Short badge for a file row: PDF, ZIP, WAV, ... */
export function fileBadge(name: string): string {
  const ext = name.includes('.') ? (name.split('.').pop() || '').toUpperCase() : '';
  return ext && ext.length <= 4 ? ext : 'FILE';
}

/** Kind guessed from a name, for rows that have no server record yet (uploads). */
export function kindFromName(name: string): DriveKind {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (/^(jpe?g|png|gif|webp|heic)$/.test(ext)) return 'image';
  if (/^(mp4|mov|webm|mkv)$/.test(ext)) return 'video';
  if (/^(mp3|wav|flac|m4a|ogg)$/.test(ext)) return 'audio';
  if (ext === 'pdf') return 'pdf';
  return 'other';
}

const PROGRAM_EXTENSIONS = ['exe', 'apk', 'msi', 'dmg', 'bat', 'sh', 'scr', 'cmd', 'com', 'jar', 'ps1', 'vbs', 'appimage', 'deb', 'rpm', 'pkg', 'ipa'];
export const isProgramFile = (name: string) => PROGRAM_EXTENSIONS.includes((name.split('.').pop() || '').toLowerCase());
