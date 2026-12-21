import type { TFunction } from "i18next";

export const RIFTN_ACCOUNT = "0x06da979225262715ed57449d0573329a1e685140";
export type ActivityKind = "moment" | "stage" | "stream" | "lobby" | "scheduledStage" | "scheduledLive" | "replay" | "mint" | "event" | "post";
export const colors = {
  moment: ["#ca9aff", "#7738ac"], stage: ["#66e3ce", "#006e61"], stream: ["#ff8282", "#b62c36"],
  lobby: ["#ace480", "#407315"], scheduledStage: ["#92cdff", "#18649b"], scheduledLive: ["#92cdff", "#18649b"],
  replay: ["#c59bff", "#7441ae"], mint: ["#f4c368", "#855600"], event: ["#ffad7e", "#964010"], post: ["#81ebbc", "#116744"],
};

export function activityLabel(kind: ActivityKind, t: TFunction) {
  switch (kind) {
    case "moment": return t("stories.spot.oneMoment", { defaultValue: "1 Story" });
    case "stage": case "scheduledStage": return t("profile.gridCard.stage", { defaultValue: "Stage" });
    case "stream": case "scheduledLive": return t("stages.tabLive", { defaultValue: "Live" });
    case "lobby": return t("arcade.lobbyLabel", { defaultValue: "Lobby" });
    case "replay": return t("stories.activity.replay", { defaultValue: "Replay" });
    case "mint": return t("nftPro.kindMint", { defaultValue: "Mint" });
    case "event": return t("profile.gridCard.event", { defaultValue: "Event" });
    case "post": return t("sidebar.post", { defaultValue: "Post" });
  }
}

export function elapsed(at?: string | null) {
  const age = Math.floor((Date.now() - Date.parse(at || "")) / 60000);
  if (!Number.isFinite(age) || age < 0) return "";
  if (typeof Intl.RelativeTimeFormat !== "function") {
    return age < 60 ? age + "m" : age < 1440 ? Math.floor(age / 60) + "h" : Math.floor(age / 1440) + "d";
  }
  return new Intl.RelativeTimeFormat(undefined, { style: "narrow", numeric: "auto" }).format(
    age < 60 ? -age : age < 1440 ? -Math.floor(age / 60) : -Math.floor(age / 1440),
    age < 60 ? "minute" : age < 1440 ? "hour" : "day",
  );
}

export interface Extra {
  kind: Exclude<ActivityKind, "moment" | "stage" | "stream" | "lobby">;
  id: string;
  wallet: string;
  name: string;
  avatar?: string | null;
  at: string;
  detail?: string;
  open: () => void;
  /** Picture and title for its page in the Moments viewer. */
  cover?: string | null;
  title?: string | null;
  /** Post behind it, for the heart and "Go to post". */
  tokenId?: string | null;
  openPost?: () => void;
  /** What its page plays or shows (concept 12-21). */
  replayUrl?: string | null;
  price?: string | null;
  place?: string | null;
  going?: number;
  /** Paid events can't be joined with one tap. */
  rsvpOpen?: boolean;
  text?: string | null;
  video?: string | null;
}

const order = ["scheduledStage", "scheduledLive", "replay", "mint", "event", "post"];
export function rankActivity(rows: Extra[], now: number) {
  const seen = new Set<string>();
  const upcoming = (row: Extra) => row.kind === "event" || row.kind.startsWith("scheduled");
  return rows.filter(row => {
    const at = Date.parse(row.at);
    return row.wallet && row.id && (upcoming(row) ? at > now : at <= now);
  }).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)
    || (upcoming(a) ? 1 : -1) * (Date.parse(a.at) - Date.parse(b.at)))
    .filter(row => {
      const key = row.kind + ":" + row.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function detailOf(row: Extra) {
  if (row.detail) return row.detail;
  if (row.kind !== "event" && !row.kind.startsWith("scheduled")) return elapsed(row.at);
  const date = new Date(row.at);
  return date.toLocaleString(undefined, {
    ...(date.toDateString() === new Date().toDateString() ? {} : { weekday: "short" as const }),
    hour: "numeric", minute: "2-digit",
  });
}
