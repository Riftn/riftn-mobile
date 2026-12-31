import { queryClient } from '../config/queryClient';
import { apiClient } from '../libs/api.client';
import { setAuthorMuted } from '../libs/muted-authors';

/** What you and one person see of each other. `true` is visible. They are never told. */
export interface PersonView {
  /** Their stories, on your story row. */
  theirStories: boolean;
  /** Their posts, in your feeds. Off is a mute. */
  theirPosts: boolean;
  myStories: boolean;
  myPosts: boolean;
}

export interface HiddenPerson extends PersonView {
  address: string;
  username?: string | null;
  displayName?: string | null;
  avatarImageUrl?: string | null;
}

export const HIDDEN_PEOPLE_KEY = 'hidden-people';

const path = (address: string) => `/person-view/${encodeURIComponent(address.toLowerCase())}`;

export const getPersonView = (address: string): Promise<PersonView> => apiClient.get<PersonView>(path(address));

/** Everyone you hide something of, or something from, muted people included. */
export const getHiddenPeople = async (): Promise<HiddenPerson[]> =>
  (await apiClient.get<{ items: HiddenPerson[] }>('/person-view'))?.items ?? [];

/** Saves the switches sent. Their posts leave or return to the feeds on screen at once. */
export async function setPersonView(address: string, change: Partial<PersonView>): Promise<PersonView> {
  const view = await apiClient.put<PersonView>(path(address), change);
  if (change.theirPosts !== undefined) setAuthorMuted(address, !view.theirPosts);
  for (const group of ['mute-list', HIDDEN_PEOPLE_KEY, 'story-shelf']) void queryClient.invalidateQueries({ queryKey: [group] });
  return view;
}
