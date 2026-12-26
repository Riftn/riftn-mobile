/**
 * Private lives: ask to come in, and the streamer's answers.
 * The server decides who is let in; nothing here opens a live by itself.
 */
import { apiClient } from "../libs/api.client";
import type { LiveAudienceAccount } from "./live.service";

export type PrivateLiveStatus = "host" | "none" | "waiting" | "accepted" | "declined" | "removed" | "left";

/** What a live's row says about its door, for the person looking. */
export interface PrivateLiveView {
  status: PrivateLiveStatus;
  askNote?: boolean;
}

export interface MyPrivateLive {
  status: PrivateLiveStatus;
  note: string;
  askNote: boolean;
  waiting: number;
  faces: LiveAudienceAccount[];
}

export interface PrivateLivePerson extends LiveAudienceAccount {
  note: string;
  askedAt: string;
}

export interface PrivateLiveRequests {
  waiting: PrivateLivePerson[];
  watching: PrivateLivePerson[];
  declined: PrivateLivePerson[];
  waitingCount: number;
  watchingCount: number;
}

export type PrivateLiveAnswer = "accept" | "decline" | "remove";

export const PRIVATE_LIVE_NOTE_MAX = 140;

/** Private to this viewer until they are the host or were let in. */
export const isPrivateLiveShut = (view?: PrivateLiveView | null): boolean =>
  !!view && view.status !== "host" && view.status !== "accepted";

const path = (streamId: string) => {
  if (!/^[a-f\d]{24}$/i.test(streamId)) throw new Error("Invalid stream id");
  return `/live/${streamId}/join`;
};
const signedIn = { isAuthRequired: true };
const unwrap = <T>(res: any): T => (res?.result ?? res) as T;

export const getMyPrivateLive = async (streamId: string) =>
  unwrap<MyPrivateLive>(await apiClient.get(path(streamId), signedIn));

export const askToJoinLive = async (streamId: string, note?: string) =>
  unwrap<MyPrivateLive>(await apiClient.post(path(streamId), { note: note?.trim() || undefined }, signedIn));

export const leaveWaitingRoom = async (streamId: string) =>
  unwrap<MyPrivateLive>(await apiClient.delete(path(streamId), signedIn));

export const getPrivateLiveRequests = async (streamId: string) =>
  unwrap<PrivateLiveRequests>(await apiClient.get(`${path(streamId)}/requests`, signedIn));

export const answerPrivateLive = async (streamId: string, answer: PrivateLiveAnswer, address: string) =>
  unwrap<PrivateLiveRequests>(await apiClient.post(`${path(streamId)}/${answer}`, { address }, signedIn));

export const acceptAllPrivateLive = async (streamId: string) =>
  unwrap<PrivateLiveRequests>(await apiClient.post(`${path(streamId)}/accept`, { all: true }, signedIn));
