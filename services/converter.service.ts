/**
 * The converter — import a video from another platform as a Riftn post.
 * =====================================================================
 * Native side of dehub.io/converter. The endpoint is still called
 * `youtube_import` because that is what it was when it only took YouTube;
 * renaming it would break every queued job and the web client mid-deploy for
 * nothing a creator can see.
 *
 * The queue IS the record. There is no table behind this — the backend reads
 * Bull directly — so a job that is waiting out a rate limit, running, or
 * finished is all one list, and the screen polls it rather than each job.
 */
import { apiClient } from '../libs/api.client';
import env from '../config/env';
import { getAuthToken } from '../libs/auth.utils';
import * as FileSystem from 'expo-file-system/legacy';

export interface ConverterImportParams {
  url: string;
  /** Publish as a video post, an audio one, or a picture post. Omitted means
   * the source's own default, which is what every client sent before the
   * choice existed. */
  mediaKind?: 'video' | 'audio' | 'image';
  /** `editor` downloads the clip for the video editor instead of posting it. */
  destination?: 'post' | 'editor';
  /** No ownership check is possible from a URL, so this is the liability
   * gate. The API rejects the request without it. */
  ownershipConfirmed: boolean;
  /** Title and description from the review sheet. Empty means "use the
   * source's own title", which is what clearing the box asks for. */
  name?: string;
  description?: string;
  rotation?: 0 | 90 | 180 | 270;
  /** Publish the video without its sound. */
  removeAudio?: boolean;
  /** A JSON list, the way posts store it. */
  category?: string;
  chainId?: number;
}

export interface ConverterQueuedResponse {
  queued: true;
  jobId: string | number;
}

export interface ConverterImport {
  jobId: string | number;
  state: 'waiting' | 'active' | 'completed' | 'failed' | 'delayed' | 'paused' | 'cancelled';
  canCancel?: boolean;
  /** The link that was pasted. */
  url?: string;
  /** Which supported source it came from — `youtube`, `tiktok`, … */
  sourceId?: string;
  /** What this job publishes as. */
  mediaKind?: 'video' | 'audio' | 'image';
  /** How that source names itself. The server owns the list, so the tile
   * renders what it is told rather than looking the id up locally. */
  sourceLabel?: string;
  /** What was chosen before posting, so Try again keeps it. */
  rotation?: 0 | 90 | 180 | 270;
  removeAudio?: boolean;
  isMusic?: boolean;
  /** YouTube only, and null everywhere else — enough on its own to draw a
   * thumbnail, since `i.ytimg.com/vi/<id>/mqdefault.jpg` needs no API call. */
  youtubeVideoId?: string | null;
  /** The source's own still. Arrives with the metadata part-way through, so
   * a non-YouTube tile has no art until the download starts. */
  thumbnailUrl?: string;
  /** Arrives once yt-dlp has read the metadata. */
  title?: string;
  phase?: 'queued' | 'downloading' | 'processing' | 'publishing';
  /** 0–100 across the whole import, not just the download. */
  percent?: number;
  /** Waiting on the source rather than waiting its turn. */
  rateLimited?: boolean;
  attemptsMade?: number;
  attempts?: number;
  /** The backend's own answer to "is this over?" — a rate-limited job sits in
   * `delayed` and runs again, a discarded one sits in `failed` and never
   * will, and no client should have to know Bull's rules to tell them apart. */
  willRetry?: boolean;
  queuedAt?: number;
  result?: {
    createdTokenId?: string;
    duplicate?: boolean;
    /** Editor imports: the private download, fetched once with downloadEditorImport. */
    editorFile?: { mimeType?: string; fileName?: string; title?: string; durationSeconds?: number; bytes?: number };
    [key: string]: unknown;
  };
  /** Where the published post stands: `signed` until it is minted. */
  postStatus?: string;
  failedReason?: string;
}

/** What files a video under Music, next to the songs. */
export const MUSIC_CATEGORY = '["Music"]';

/** What a link is, read without downloading it. */
export interface ConverterPreview {
  title: string;
  description: string;
  durationSeconds: number;
  thumbnailUrl?: string;
  sourceId: string;
  sourceLabel: string;
  /** Which kinds this link offers, best-first. Served by the API so a source
   * whose capabilities change does not need an app release to match. */
  media: ('video' | 'audio' | 'image')[];
  isLive: boolean;
  /** The preview could not read the link. The fields are empty and importing
   * still works — the queue retries on its own schedule and the server falls
   * back to the source's own title. */
  unavailable?: boolean;
}

/**
 * Metadata for a link, so the review sheet can open already filled in.
 *
 * No download, no queue, no charge. A rejection means "open the sheet empty",
 * not "the import failed" — a slow metadata fetch must not read as a broken
 * importer.
 */
export async function previewConverterImport(url: string): Promise<ConverterPreview> {
  return apiClient.post<ConverterPreview>('/youtube_import/preview', { url });
}

export async function queueConverterImport(
  params: ConverterImportParams,
): Promise<ConverterQueuedResponse> {
  return apiClient.post<ConverterQueuedResponse>('/youtube_import', params);
}

export async function cancelConverterImport(jobId: string | number): Promise<void> {
  await apiClient.post<void>(`/youtube_import/${encodeURIComponent(String(jobId))}/cancel`, undefined);
}

/**
 * Everything this creator has imported lately, newest first.
 *
 * One call for the whole queue rather than a poll per job: an import waiting
 * out a rate limit can sit there for the best part of an hour, and a creator
 * is invited to queue more while it does.
 */
export async function listConverterImports(): Promise<ConverterImport[]> {
  const res = await apiClient.get<{ imports: ConverterImport[] }>('/youtube_import');
  return res?.imports ?? [];
}

/* ─── Podcast import ───────────────────────────────────────────────────────
 * Same importer, different intake: an RSS/Atom feed instead of a link. Each
 * picked episode lands as a `feed-audio` post through the same pipeline. */

export interface PodcastEpisode {
  guid: string;
  title: string;
  description: string;
  publishedAt: string | null;
  durationSec: number | null;
  audioUrl: string;
  mimeType: string | null;
  sizeBytes: number | null;
  image: string | null;
  alreadyImported: boolean;
}

export interface PodcastPreview {
  show: {
    title: string;
    description: string;
    author: string;
    image: string | null;
    episodeCount: number;
  };
  episodes: PodcastEpisode[];
}

export interface PodcastImportParams {
  feedUrl: string;
  guids: string[];
  ownershipConfirmed: boolean;
  chainId?: number;
}

export interface PodcastImportQueuedResponse {
  queued: true;
  jobs: { guid: string; jobId: string | number | null }[];
}

/** Reads a feed without importing anything. */
export async function previewPodcastFeed(feedUrl: string): Promise<PodcastPreview> {
  return apiClient.post<PodcastPreview>('/podcast_import/preview', { feedUrl });
}

/** Queues the picked episodes. A null `jobId` means that episode was skipped. */
export async function importFromPodcast(
  params: PodcastImportParams,
): Promise<PodcastImportQueuedResponse> {
  return apiClient.post<PodcastImportQueuedResponse>('/podcast_import', params);
}

export async function getConverterImport(jobId: string | number): Promise<ConverterImport> {
  return apiClient.get<ConverterImport>(`/youtube_import/${jobId}`);
}

/** Save a finished editor import to the cache. The server deletes its copy once sent. */
export async function downloadEditorImport(jobId: string | number, fileName: string): Promise<string> {
  const root = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (!root) throw new Error('Editor storage unavailable');
  const token = await getAuthToken();
  const target = `${root}editor-link-${Date.now()}-${fileName.replace(/[^\w.-]+/g, '_')}`;
  const base = (env.API_URL || 'https://api.dehub.io/api').replace(/\/$/, '');
  const result = await FileSystem.downloadAsync(`${base}/youtube_import/${jobId}/file`, target, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {});
    throw new Error(`Import download failed (${result.status})`);
  }
  return target;
}
