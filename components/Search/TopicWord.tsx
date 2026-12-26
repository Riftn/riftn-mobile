/**
 * A category or topic name in the reader's language: the known topics use the
 * app's own strings, anything else is machine-translated once and cached.
 * Shared by the Explore topic tabs and the feed filter's category chips.
 */
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useTranslation as useContentTranslation } from "../../hooks/useTranslation";

export const topicLabels: Record<string, string> = {
  general: "settings.general", funny: "liveStudio.bot.personalities.funny",
  humor: "exploreTopics.humor", humour: "exploreTopics.humor", life: "exploreTopics.life",
  meme: "editor.templates.meme.title", music: "explorePage.music", gaming: "explorePage.gaming",
  art: "explorePage.art", entertainment: "explorePage.entertainment", finance: "miniApps.category.finance",
  sport: "welcome.topic.sports", sports: "welcome.topic.sports", travel: "welcome.topic.travel",
  comedy: "welcome.topic.comedy", tech: "welcome.topic.tech", food: "welcome.topic.food", news: "welcome.topic.news",
};

export function TopicWord({ name }: { name: string }) {
  const { i18n } = useTranslation();
  const language = i18n.language || "en";
  const key = topicLabels[name.toLowerCase()];
  const localized = key && (i18n.getResource(language, "translation", key)
    ?? i18n.getResource(language.split("-")[0], "translation", key));
  if (typeof localized === "string" && localized) return <>{localized}</>;
  if (/^(riftn|dehub)$/i.test(name)) return <>{name.toLowerCase() === "riftn" ? "Riftn" : "DeHub"}</>;
  return <TranslatedTopic name={name} language={language} />;
}

function TranslatedTopic({ name, language }: { name: string; language: string }) {
  const texts = useMemo(() => ({ name }), [name]);
  const { translatedTexts, isTranslated } = useContentTranslation(texts, null, "topic", true, language + ":" + name);
  const shown = (isTranslated && translatedTexts.name) || name;
  return <>{shown.charAt(0).toUpperCase() + shown.slice(1)}</>;
}
