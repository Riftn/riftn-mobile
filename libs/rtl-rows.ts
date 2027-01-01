/* Rows that read right to left in Arabic, Persian, Urdu and Hebrew.
   The app keeps the left-to-right layout everywhere (i18n
   applyLayoutDirection): navigation, feeds, names and chats stay where they
   are in English. A few list rows read wrong that way, because their words
   line up on the right while their icon sits far away on the left and their
   control sits between: settings rows, the wallet rows, Explore's section
   headings. In a right-to-left language those rows flip on their own, so the
   icon sits beside its words and the switch, picker or arrow ends the row on
   the left, the way a native Arabic settings list reads. */
import { useTranslation } from "react-i18next";

/* Same list as i18n/index.ts RTL_LANGUAGES, kept here so a row component does
   not pull the whole i18n setup (and its native modules) in with it. */
const RTL_LANGUAGES = new Set([
  "ar", "acm", "acw", "aec", "ajp", "apd", "ary", "arz", "ayn",
  "dcc", "fa", "he", "pbt", "ps", "sd", "skr", "ug", "ur",
]);

/** True while the app language is written right to left. */
export function useRtlRows(): boolean {
  const { i18n } = useTranslation();
  const lang = String(i18n.resolvedLanguage || i18n.language || "en").split("-")[0].toLowerCase();
  return RTL_LANGUAGES.has(lang);
}

/** Every line of a flipped row lines up on the right, names and numbers too. */
export const RTL_ALIGN = Object.freeze({ textAlign: "right" as const });

/** The arrow that points onward: left in a right-to-left row. */
export const onwardChevron = (rtl: boolean) => (rtl ? "ChevronLeft" : "ChevronRight") as "ChevronLeft" | "ChevronRight";

/** A settings heading. Small grey Arabic letters read like the line under them, so there it is a real title. */
export const headingClass = (rtl: boolean) =>
  rtl ? "text-white text-base font-bold" : "text-theme-neutrals-400 text-sm font-medium";
