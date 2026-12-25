/**
 * Which chats the phone may offer in the top row of its share menu.
 */
import type { ShareTarget } from "../modules/media-bridge";
import { getOtherParticipant, type DmConversation } from "../services/dm/dm.types";
import { getAvatarUrl } from "./misc";
import { personName } from "./person-name";
import { shareTargetId } from "./shared-in";

const MAX_CHATS = 8;

/** The phone draws the picture itself, so it needs a real web address or nothing. */
function picture(url?: string | null): { avatar?: string } {
  const full = url ? getAvatarUrl(url, 108) : "";
  return /^https:\/\//.test(full) ? { avatar: full } : {};
}

export function chatShareTarget(conv: DmConversation, account: string, userId?: string): ShareTarget | null {
  const other = getOtherParticipant(conv, userId, account);
  if (!other?.address) return null;
  return {
    id: shareTargetId({ account, kind: "dm", id: String(conv._id) }),
    title: personName(other as any),
    ...picture(other.avatarImageUrl),
    url: `https://riftn.com/app/messages/${encodeURIComponent(String(conv._id))}`,
  };
}

export function groupShareTarget(
  group: { slug: string; name: string; avatar_url?: string | null },
  account: string,
): ShareTarget {
  return {
    id: shareTargetId({ account, kind: "group", id: group.slug }),
    title: group.name,
    ...picture(group.avatar_url),
    group: true,
    url: `https://riftn.com/app/communities/${encodeURIComponent(group.slug)}`,
  };
}

/** Most recent first. Requests and blocked chats never leave the app. */
export function recentShareTargets(chats: DmConversation[], account: string, userId?: string): ShareTarget[] {
  return chats
    .filter((c) => !c.isRequest && !c.blockList?.length && !!c.messages?.length)
    .slice(0, MAX_CHATS)
    .map((c) => chatShareTarget(c, account, userId))
    .filter((target): target is ShareTarget => !!target);
}

/** The newest chat, when the last word in it is yours. */
export function justWrittenIn(chats: DmConversation[], account: string, userId?: string): { chat: DmConversation; messageId: string } | null {
  const chat = chats.find((c) => !c.isRequest && !c.blockList?.length && !!c.messages?.length);
  const last = chat?.messages?.[0];
  if (!chat || !last) return null;
  const sender = last.sender as { _id?: string; address?: string } | string | undefined;
  const id = typeof sender === "string" ? sender : sender?._id;
  const address = typeof sender === "string" ? sender : sender?.address;
  const mine = last.author === "me" || (!!userId && String(id) === String(userId)) || String(address ?? "").toLowerCase() === account;
  return mine ? { chat, messageId: String(last._id) } : null;
}
