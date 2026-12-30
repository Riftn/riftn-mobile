import { t } from "i18next";
import { spanText } from "./short-span";

/** What the chat server sends back when it refuses a message. */
export interface ChatRefusalPayload {
  message?: string;
  code?: string;
  rule?: string;
  retryAfterSeconds?: number;
  isBanned?: boolean;
}

/** "3 min" / "40s": the wait in a slow-down message. */
export function formatChatWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds));
  return s >= 60 ? spanText({ minute: Math.ceil(s / 60) }, { roomy: true }) : spanText({ second: s });
}

/**
 * The line to show for a refused chat message. The main chat's anti-flood
 * ("slow down") is said in the viewer's own words with the wait; everything
 * else is the server's own reason.
 */
export function chatRefusalText(data: ChatRefusalPayload | null | undefined): string {
  if (data?.code === "SLOW_DOWN" && typeof data.retryAfterSeconds === "number") {
    const wait = formatChatWait(data.retryAfterSeconds);
    return (
      t("copy.chatSlowDown", {
        defaultValue: "Slow down. Too many messages in a row. Try again in {{wait}}, or wait for someone else to reply.",
        wait,
      }) || `Slow down! Too many messages in a row. Try again in ${wait}, or wait for someone else to reply.`
    );
  }
  if (data?.code === "COMMUNITY_MUTED" && typeof data.retryAfterSeconds === "number") {
    return communityMuteText({ until: Date.now() + data.retryAfterSeconds * 1000 });
  }
  // Public Chat: outside links are for moderators (Requests edae9336).
  if (data?.code === "AUTOMOD" && data.rule === "links") {
    return t("publicChat.linksForMods", { defaultValue: "Links in Public Chat are for moderators. Remove the link to send." });
  }
  return data?.message || "";
}

/** "7 days" / "5 hours": how long a community mute has left. */
export function formatMuteWait(until: number, now = Date.now()): string {
  const ms = Math.max(0, until - now);
  const hours = Math.ceil(ms / 3_600_000);
  if (hours <= 24) {
    return hours <= 1
      ? t("publicChat.muteHour", { defaultValue: "1 hour" })
      : t("publicChat.muteHours", { defaultValue: "{{count}} hours", count: hours });
  }
  const days = Math.ceil(ms / 86_400_000);
  return days === 1
    ? t("publicChat.muteDay", { defaultValue: "1 day" })
    : t("publicChat.muteDays", { defaultValue: "{{count}} days", count: days });
}

/**
 * What someone the community voted out of Public Chat is told: muted by
 * decentralized moderation, and how long is left.
 */
export function communityMuteText(mute: { until: number }): string {
  const wait = formatMuteWait(mute.until);
  return (
    t("publicChat.communityMuted", {
      defaultValue: "Muted by decentralized moderation. The community didn't like your input! Try again in {{wait}}.",
      wait,
    }) || `Muted by decentralized moderation. The community didn't like your input! Try again in ${wait}.`
  );
}

/**
 * The server took the connection as signed out. Not the person's doing: the
 * connection came back with an expired token. Callers sign in again and retry
 * instead of showing it. Older servers send only the message, no code.
 */
export const isAuthRefusal = (data: ChatRefusalPayload | null | undefined): boolean =>
  data?.code === "AUTH_REQUIRED" || /^authentication required\.?$/i.test(String(data?.message || "").trim());

/** Public Chat refused an offer to sell tokens: the words go away instead of coming back to the box. */
export const isSaleRefusal = (data: ChatRefusalPayload | null | undefined): boolean =>
  data?.code === "AUTOMOD" && data.rule === "selling";
