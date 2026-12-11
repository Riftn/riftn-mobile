import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import i18n from "i18next";
import { useAuthState } from "../../context/AuthContext";
import { apiClient } from "../../libs/api.client";
import { toastInfo } from "../../libs/toast";
import { navigationRef } from "../../App";
import { ScreenNames } from "../../navigation/ScreenNames";

/**
 * Tells a creator when the community voted one of their posts off the Home
 * feed (dislikes outweighing likes). The server keeps one row per post
 * (riftn-backend src/decentralized-moderation/voted-off.service.ts); this shows
 * each once, worded by how many times it has happened, then marks it seen.
 * Same as web's components/app/VotedOffToast.tsx. Mounted in App.tsx.
 */
type Level = "first" | "second" | "third";
type Pending = { tokenId: number; nth: number; level: Level; at: string };

const BASE = "/decentralized-moderation/voted-off";
const FIRST_CHECK_MS = 6_000;
const CHECK_EVERY_MS = 5 * 60_000;

export function votedOffMessage(level: Level): string {
  if (level === "second") {
    return i18n.t("votedOff.second", {
      defaultValue:
        "This is the second time your post has been voted off the home feed. Users can auto-dislike your posts using their assistant and you might struggle getting back on the home feed",
    });
  }
  if (level === "third") {
    return i18n.t("votedOff.third", {
      defaultValue:
        "Not looking great out there but don't worry, as long as your content is legal and doesn't harm anyone or the integrity of the platform you can still use the app and reach your followers. Posts you mint onto the blockchain are also censorship resistant and can never be removed!",
    });
  }
  return i18n.t("votedOff.first", {
    defaultValue:
      "Your post is no longer showing on the home feed, the community don't like your content. Riftn operates decentralized moderation where every like and dislike counts. For tips on making better content, speak with your assistant!",
  });
}

function openAssistant() {
  if (!navigationRef.isReady()) return;
  const prompt = i18n.t("votedOff.assistantPrompt", { defaultValue: "My post was voted off the home feed. How can I make better content?" });
  (navigationRef as any).navigate(ScreenNames.Root, {
    screen: ScreenNames.AIChat,
    params: { initialPrompt: prompt, autoSend: true, askId: Date.now() },
  });
}

function openPost(tokenId: number) {
  if (!navigationRef.isReady()) return;
  (navigationRef as any).navigate(ScreenNames.PostResolver, { tokenId: String(tokenId) });
}

export function showVotedOffToast(item: Pending) {
  const askAssistant = item.level !== "third";
  toastInfo(i18n.t("votedOff.title", { defaultValue: "Your post was voted off Home" }), {
    description: votedOffMessage(item.level),
    duration: 20_000,
    actionLabel: askAssistant
      ? i18n.t("votedOff.askAssistant", { defaultValue: "Ask my assistant" })
      : i18n.t("votedOff.seePost", { defaultValue: "See post" }),
    onActionPress: () => (askAssistant ? openAssistant() : openPost(item.tokenId)),
  });
}

export default function VotedOffToastHost() {
  const { isSignedIn } = useAuthState();
  const busy = useRef(false);

  useEffect(() => {
    if (!isSignedIn) return;
    let stopped = false;
    const check = async () => {
      if (busy.current || stopped || AppState.currentState !== "active") return;
      busy.current = true;
      try {
        const res: any = await apiClient.get(BASE, { quiet: true });
        const pending: Pending[] = res?.result?.pending ?? res?.pending ?? [];
        if (!pending.length || stopped) return;
        // Several at once: the newest wording says it all, once.
        showVotedOffToast(pending[pending.length - 1]);
        await apiClient.post(`${BASE}/seen`, { tokenIds: pending.map((p) => p.tokenId) }, { quiet: true }).catch(() => {});
      } catch {
        // Quiet: it tries again on the next check.
      } finally {
        busy.current = false;
      }
    };
    const first = setTimeout(check, FIRST_CHECK_MS);
    const timer = setInterval(check, CHECK_EVERY_MS);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") void check(); });
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(timer);
      sub.remove();
    };
  }, [isSignedIn]);

  return null;
}
