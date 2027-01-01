/**
 * Moments state shared by the shelf, the viewer and the creator: which
 * moments are open, whether the creator is up, and the moment being shared in
 * the background (its tile on the shelf fills as it uploads).
 */
import { proxy, ref } from "valtio";
import { visualActivity } from "../libs/visualActivity";
import { galleryIndex } from "../libs/media-presentation";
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

/** A picture made in the app (a page of the wrap up), ready to go out as a story. */
/** A picture or a video made in the app. */
export interface StoryPhoto {
  uri: string;
  mimeType: string;
  width: number;
  height: number;
  /** How long a video runs. */
  seconds?: number;
}

interface StoriesState {
  viewer: { entries: ShelfEntry[]; index: number; resumeItem?: number; standalone: boolean; openComments: boolean } | null;
  creator: { remixSource?: StoryRemixSource; postTokenId?: number; postImageIndex?: number; post?: Record<string, any>; filter?: MadeFilter; photo?: StoryPhoto; live?: boolean } | null;
  pending: PendingMoment | null;
  /** Town Hall Square is open, entered from the activity row. */
  square: boolean;
}

export const storiesState = proxy<StoriesState>({ viewer: null, creator: null, pending: null, square: false });

export function openStoryViewer(entries: ShelfEntry[], index: number, standalone = false, { openComments = false } = {}) {
  visualActivity.setStoryViewerOpen(true);
  storiesState.viewer = ref({ entries, index, standalone, openComments });
}

export function closeStoryViewer() {
  storiesState.viewer = null;
  visualActivity.setStoryViewerOpen(false);
}

export function openSquare() {
  closeStoryViewer();
  storiesState.square = true;
}

export function closeSquare() {
  storiesState.square = false;
}

export function openStoryCreator(remixSource?: StoryRemixSource) {
  storiesState.creator = { remixSource };
}

/** The Home camera swipe: the same camera, with Go live on it too. */
export function openSwipeCamera() {
  storiesState.creator = { live: true };
}

/** "Use this filter": the creator opens with someone's filter already picked. */
export function openFilterInCreator(filter: MadeFilter) {
  closeStoryViewer();
  storiesState.creator = { filter: ref(filter) };
}

/**
 * "Share to Moment": the creator opens on one of your own posts. A photo post
 * with several pictures uses the one its card or pager is swiped to. `post` is
 * what the card already holds: it is drawn while the post's file is fetched.
 */
export function openPostMoment(postTokenId: number, post?: Record<string, any> | null, postImageIndex = galleryIndex(String(postTokenId))) {
  closeStoryViewer();
  storiesState.creator = { postTokenId, postImageIndex, post: post ? ref({ ...post }) : undefined };
}

/** The creator opens with this picture already in it. */
export function openPhotoMoment(photo: StoryPhoto) {
  closeStoryViewer();
  storiesState.creator = { photo };
}

export function closeStoryCreator() {
  storiesState.creator = null;
}

let creatorBackGuard: (() => void) | null = null;
/** The creator can take the system back (close a panel, or go one step back). */
export function setCreatorBackGuard(guard: (() => void) | null) {
  creatorBackGuard = guard;
}

/** System back on the creator: the guard when one is set, else close. */
export function requestCloseStoryCreator() {
  if (creatorBackGuard) creatorBackGuard();
  else closeStoryCreator();
}

export function setPendingMoment(next: PendingMoment | null | ((p: PendingMoment | null) => PendingMoment | null)) {
  const value = typeof next === "function" ? next(storiesState.pending ? { ...storiesState.pending } : null) : next;
  storiesState.pending = value ? { ...value, retry: value.retry ? ref(value.retry) as any : undefined } : null;
}
