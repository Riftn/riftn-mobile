/** Invite links to your Friends lists (same as web lib/api/dehub/list-invites). */
import { apiClient } from "../libs/api.client";
import type { ListLook } from "../libs/follow-group-looks";

export interface ListInviteLink { token: string; listId: string; title: string }
/** Someone who said yes, or took it back, since the lists were last brought up to date. */
export interface ListInviteChange { id: string; listId: string; address: string; joined: boolean; at: number }

export interface ListInvitePage extends ListLook {
  title: string;
  owner: { address: string; username?: string; displayName?: string; avatarImageUrl?: string };
  mine: boolean;
  joined: boolean;
  closed: boolean;
}

const signedIn = { isAuthRequired: true };

export const getListInvites = async () =>
  (await apiClient.get<{ result: { links: ListInviteLink[]; changes: ListInviteChange[] } }>("/lists/invites", signedIn)).result;

export const saveListInvite = async (listId: string, title: string, look: ListLook = {}) =>
  (await apiClient.post<{ result: { token: string } }>("/lists/invites", { listId, title, ...look }, signedIn)).result;

export const closeListInvite = (listId: string) => apiClient.delete(`/lists/invites/${encodeURIComponent(listId)}`, signedIn);

export const listChangesDone = (changes: ListInviteChange[]) =>
  apiClient.post("/lists/invites/done", { changes: changes.map(({ id, at }) => ({ id, at })) }, signedIn);

/** Works signed out too; signed in it also says whether you are on the list. */
export const getListInvite = async (token: string) =>
  (await apiClient.get<{ result: ListInvitePage }>(`/lists/invite/${encodeURIComponent(token)}`)).result;

export const answerListInvite = async (token: string, yes: boolean) =>
  (await apiClient.post<{ result: { joined: boolean } }>(`/lists/invite/${encodeURIComponent(token)}/${yes ? "join" : "leave"}`, {}, signedIn)).result;
