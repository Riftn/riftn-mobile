import { apiClient } from "../libs";
import type { StoryAuthor, StoryItem } from "./stories.service";

/** A named circle on a profile: stories its owner chose from their archive. */
export interface StoryHighlight {
  id: string;
  title: string;
  /** How many of its stories you can see. */
  count: number;
  cover: StoryItem;
  /** Yours only. */
  storyIds?: string[];
}

export const HIGHLIGHT_NAME_MAX = 30;
export const HIGHLIGHT_STORIES_MAX = 100;

const base = "/stories/highlights";

export function getHighlights(address: string, signedIn = false): Promise<{ highlights: StoryHighlight[] }> {
  return apiClient.get(`${base}/of/${encodeURIComponent(address.toLowerCase())}`, { isAuthRequired: signedIn, quiet: true });
}

export function openHighlight(id: string, signedIn = false): Promise<{ id: string; title: string; author: StoryAuthor; items: StoryItem[] }> {
  return apiClient.get(`${base}/${encodeURIComponent(id)}`, { isAuthRequired: signedIn });
}

/** Creates one, or changes the one named by `id`. Each story keeps the audience it was shared with. */
export function saveHighlight(id: string | null, body: { title: string; storyIds: string[] }): Promise<{ id: string }> {
  return id ? apiClient.patch(`${base}/${encodeURIComponent(id)}`, body) : apiClient.post(base, body);
}

export function deleteHighlight(id: string): Promise<{ ok: boolean }> {
  return apiClient.delete(`${base}/${encodeURIComponent(id)}`);
}
