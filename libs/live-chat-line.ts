import { personName } from "./person-name";
import { StreamActivityType } from "../services/enums/livestream.enum";
import type { LiveChatMessageData } from "../services/livechat.service";

const made = new WeakMap<LiveChatMessageData, ReturnType<typeof build>>();

function build(m: LiveChatMessageData) {
  return {
    id: m._id,
    status: StreamActivityType.MESSAGE as const,
    address: (m.senderAddress || m.sender?.address || "").toLowerCase(),
    createdAt: m.createdAt ? Date.parse(m.createdAt) : Date.now(),
    user: m.sender
      ? {
          address: m.sender.address,
          username: m.sender.username,
          displayName: m.sender.displayName,
          avatarImageUrl: m.sender.avatarUrl,
          badgeBalance: m.sender.badgeBalance,
          badgeLock: m.sender.badgeLock,
          creatorBadges: m.sender.creatorBadges,
          followers: m.sender.followers,
          followings: m.sender.followings,
        }
      : undefined,
    meta: {
      username: m.sender?.displayName || m.sender?.username,
      content: m.content,
      gifUrl: m.messageType === "gif" ? (m.media?.[0]?.url || m.gif?.url || m.content) : undefined,
      avatarImageUrl: m.sender?.avatarUrl,
    },
    replyTo: m.replyTo || m.replyToContent
      ? {
          name: personName({ displayName: m.replyTo?.sender?.displayName, username: m.replyTo?.sender?.username || m.replyTo?.senderUsername }),
          content: m.replyTo?.content || m.replyToContent || "",
        }
      : undefined,
    reactions: m.reactions,
  };
}

/**
 * A chat room's message as a line of the live's chat. Each message keeps one
 * line for as long as it is unchanged: a fresh copy of every line on each
 * arrival redrew the whole chat mid-scroll.
 */
export function chatLineFor(m: LiveChatMessageData) {
  let line = made.get(m);
  if (!line) made.set(m, (line = build(m)));
  return line;
}
