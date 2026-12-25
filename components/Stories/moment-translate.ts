/**
 * "Translate" in a Moment's menu: its caption and the words drawn on the
 * picture, read in the viewer's language in one sheet. Text drawn on a Moment
 * is flattened into its overlay (or the photo itself), so that part goes
 * through the same picture reader posts use for "Translate image".
 *
 * Kept in step with riftn-web/src/components/app/stories/moment-translate.ts.
 */
import {
  getUserLanguage,
  translateImage,
  translateText,
  type ImageTranslateResponse,
} from "../../services/translation.service";
import type { StoryItem } from "../../services/stories.service";

/** The picture holding a Moment's drawn words: its text layer, else the photo or video cover. */
export function momentPicture(item: Pick<StoryItem, "type" | "overlayUrl" | "mediaUrl" | "posterUrl">): string | null {
  return item.overlayUrl || (item.type === "photo" ? item.mediaUrl : item.posterUrl) || null;
}

const cache = new Map<string, ImageTranslateResponse>();

export async function translateMoment(
  item: Pick<StoryItem, "id" | "type" | "overlayUrl" | "mediaUrl" | "posterUrl" | "caption" | "shareable">,
): Promise<ImageTranslateResponse> {
  const lang = getUserLanguage();
  const key = `${item.id}::${lang}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const caption = item.caption?.trim() || "";
  const picture = momentPicture(item);
  const [said, drawn] = await Promise.all([
    caption
      ? translateText(caption, lang, "auto", { isPublic: item.shareable === true }).catch(() => null)
      : Promise.resolve(null),
    picture ? translateImage(picture, lang).catch(() => null) : Promise.resolve(null),
  ]);
  if (caption && !said && picture && !drawn) throw new Error("translate failed");
  if (!caption && !drawn) throw new Error("translate failed");
  const original = [caption, drawn?.hasText ? drawn.extractedText.trim() : ""].filter(Boolean);
  const translated = [
    caption ? (said?.translatedText?.trim() || caption) : "",
    drawn?.hasText ? (drawn.translatedText.trim() || drawn.extractedText.trim()) : "",
  ].filter(Boolean);
  const result: ImageTranslateResponse = {
    extractedText: original.join("\n\n"),
    translatedText: translated.join("\n\n"),
    sourceLang: (drawn?.hasText && drawn.sourceLang) || said?.sourceLang || "",
    hasText: original.length > 0,
  };
  cache.set(key, result);
  return result;
}
