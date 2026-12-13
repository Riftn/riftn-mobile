/**
 * Moments state shared by the shelf, the viewer and the creator: which
 * moments are open, whether the creator is up, and the moment being shared in
 * the background (its tile on the shelf fills as it uploads).
 */
import { proxy, ref } from "valtio";
import { visualActivity } from "../libs/visualActivity";
import type { ShelfEntry } from "../services/stories.service";
import type { MadeFilter } from "../services/made-filters.service";

export interface PendingMoment {
  key: string;
  preview: string;
  /** 0..1 */
  progress: number;
  state: "uploading" | "processing" | "failed";
  error?: string;
  retry?: () => void;
}

export interface StoryRemixSource {
  id: string;
  name: string;
}

interface StoriesState {
  viewer: { entries: ShelfEntry[]; index: number; resumeItem?: number; standalone: boolean; openComments: boolean } | null;
  creator: { remixSource?: StoryRemixSource; postTokenId?: number; filter?: MadeFilter } | null;
  pending: PendingMoment | null;
}

export const storiesState = proxy<StoriesState>({ viewer: null, creator: null, pending: null });

export function openStoryViewer(entries: ShelfEntry[], index: number, standalone = false, { openComments = false } = {}) {
  postReturn = null;
  visualActivity.setStoryViewerOpen(true);
  storiesState.viewer = ref({ entries, index, standalone, openComments });
}

export function closeStoryViewer() {
  storiesState.viewer = null;
  visualActivity.setStoryViewerOpen(false);
}

export function openStoryCreator(remixSource?: StoryRemixSource) {
  postReturn = null;
  storiesState.creator = { remixSource };
}

/** "Use this filter": the creator opens with someone's filter already picked. */
export function openFilterInCreator(filter: MadeFilter) {
  closeStoryViewer();
  postReturn = null;
  storiesState.creator = { filter: ref(filter) };
}

/** "Share to Moment": the creator opens on one of your own posts. */
export function openPostMoment(postTokenId: number) {
  closeStoryViewer();
  postReturn = null;
  storiesState.creator = { postTokenId };
}

export function closeStoryCreator() {
  storiesState.creator = null;
}

export function setPendingMoment(next: PendingMoment | null | ((p: PendingMoment | null) => PendingMoment | null)) {
  const value = typeof next === "function" ? next(storiesState.pending ? { ...storiesState.pending } : null) : next;
  storiesState.pending = value ? { ...value, retry: value.retry ? ref(value.retry) as any : undefined } : null;
}

let postReturn: { origin: string; wallet: string; entries: ShelfEntry[]; index: number; resumeItem: number; standalone: boolean } | null = null;

export function rememberStoryPost(origin: string | undefined, wallet: string, entries: ShelfEntry[], index: number, resumeItem: number) {
  postReturn = origin ? { origin, wallet, entries, index, resumeItem, standalone: storiesState.viewer?.standalone ?? false } : null;
}

export function handleStoryPostRoute(key: string | undefined, isPost: boolean, wallet: string) {
  const saved = postReturn;
  if (!saved) return;
  if (saved.wallet === wallet && key !== saved.origin && isPost) return;
  postReturn = null;
  if (saved.wallet !== wallet || key !== saved.origin || storiesState.creator) return;
  const { entries, index, resumeItem, standalone } = saved;
  const moment = entries[index]?.items[resumeItem];
  if (!moment || !(Date.parse(moment.expiresAt) > Date.now())) return;
  visualActivity.setStoryViewerOpen(true);
  storiesState.viewer = ref({ entries, index, resumeItem, standalone, openComments: false });
}

export function cancelStoryPostReturn() {
  postReturn = null;
}
