import { useMemo } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { usePollTranslation } from "../../hooks/usePollTranslation";

/** The names the studio"s starter rewards are saved under, and our own words for them. */
const STARTERS: Record<string, string> = {
  "say hi to me on stream": "livePoints.starter.hi",
  "hydrate!": "livePoints.starter.hydrate",
  "pick the next song": "livePoints.starter.song",
};

/** A starter reward"s name in the reader"s language; any other name as the creator wrote it. */
export function starterRewardName(title: string, t: TFunction): string {
  const key = STARTERS[title.trim().toLowerCase()];
  return key ? t(key) : title;
}

/**
 * Reward names in the reader"s language. Starter rewards use our own words.
 * Names the creator typed go through the same auto-translate as posts, all in
 * one request, so the reader"s auto-translate switch applies to them too.
 */
export function useRewardNames(rewards: readonly { title: string }[]): (title: string) => string {
  const { t } = useTranslation();
  const typed = [...new Set(rewards.map(r => r.title))].filter(title => !STARTERS[title.trim().toLowerCase()]).join("\n");
  const own = useMemo(() => (typed ? typed.split("\n").map((text, index) => ({ index, text })) : []), [typed]);
  const translated = usePollTranslation(0, undefined, own, own.length > 0);
  return useMemo(() => {
    const byTitle = new Map(own.map(o => [o.text, translated?.option(o.index, o.text) ?? o.text]));
    return (title: string) => byTitle.get(title) ?? starterRewardName(title, t);
  }, [own, translated, t]);
}
