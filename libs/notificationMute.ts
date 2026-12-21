import { apiClient } from "./api.client";
import { updateNotificationPreferences, type NotificationPreferenceKey } from "../services/push/push.service";

/**
 * Muting from a notification: its kind (the Settings switch it belongs to) or
 * the person who sent it. Mirrors riftn-web lib/notification-mute and the
 * server's checkTypePreference. Account alerts, announcements and messages
 * can't be muted from a row.
 */
const TYPE_KEY: Record<string, NotificationPreferenceKey> = {
  like: "likes",
  repost: "likes",
  quote: "likes",
  story_like: "likes",
  comment: "comments",
  comment_like: "comments",
  story_comment: "comments",
  comment_reply: "commentReplies",
  creator_comment_reply: "commentReplies",
  mention: "mentions",
  story_mention: "mentions",
  coauthor_invite: "mentions",
  coauthor_accepted: "mentions",
  following: "newFollowers",
  follow_request: "newFollowers",
  follow_request_accepted: "newFollowers",
  tip: "tips",
  subscription: "subscriptions",
  ppv_purchase: "ppvPurchases",
  video_milestone: "milestones",
  livestream_start: "livestreamStart",
  signal_flare: "livestreamStart",
  creator_post: "livestreamStart",
};

export function notificationMuteKey(type?: string | null): NotificationPreferenceKey | null {
  return (type && TYPE_KEY[type]) || null;
}

export interface NotificationMutedAccount {
  address: string;
  username: string | null;
  displayName: string | null;
  avatarImageUrl: string | null;
}

export const mutedAccountsKey = (address?: string | null) => ["notification-muted-accounts", address?.toLowerCase() ?? null];

export async function listNotificationMutedAccounts(): Promise<NotificationMutedAccount[]> {
  const res = await apiClient.get<{ items: NotificationMutedAccount[] }>("/notification/muted-accounts", { isAuthRequired: true });
  return res?.items ?? [];
}

export async function setNotificationMutedAccount(address: string, muted: boolean): Promise<boolean> {
  const res = await apiClient.patch<{ muted: boolean }>(
    `/notification/muted-accounts/${address.toLowerCase()}`,
    { muted },
    { isAuthRequired: true },
  );
  return !!res?.muted;
}

/** Turn one kind fully off (in-app and push) or fully back on. */
export async function setNotificationTypeEnabled(key: NotificationPreferenceKey, enabled: boolean): Promise<boolean> {
  return updateNotificationPreferences({ inApp: { [key]: enabled }, push: { [key]: enabled } } as never);
}
