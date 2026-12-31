import { apiClient } from "../libs/api.client";

export const STORY_KINDS = ["adventure", "mystery", "scifi", "funny", "romance", "bedtime"] as const;
export const STORY_MINUTES = [3, 6, 10] as const;
export const STORY_TELLERS = ["character", "narrator"] as const;

export interface StoryAsk {
  idea: string;
  kind: (typeof STORY_KINDS)[number];
  minutes: (typeof STORY_MINUTES)[number];
  teller: (typeof STORY_TELLERS)[number];
}

export const NEW_STORY: StoryAsk = { idea: "", kind: "adventure", minutes: 3, teller: "narrator" };

type StoryPart = { title: string; text: string; part: number; parts: number };

/** How many parts a length is written in (the server splits it the same way). */
export const storyParts = (minutes: number) => (minutes >= 10 ? 4 : minutes >= 6 ? 2 : 1);

/**
 * Write a short story from an idea, part by part. `whole` is false when the
 * story started but a later part would not come: what is written is kept.
 */
export async function writeStory(
  ask: StoryAsk,
  onPart?: (part: number, parts: number) => void,
  send: (body: Record<string, unknown>) => Promise<StoryPart> = (body) => apiClient.post("/short-story/draft", body, { isAuthRequired: true, timeoutMs: 60_000 }),
): Promise<{ title: string; text: string; whole: boolean }> {
  const parts = storyParts(ask.minutes);
  let title = "";
  let text = "";
  for (let part = 1; part <= parts; part += 1) {
    onPart?.(part, parts);
    const body = { ...ask, idea: ask.idea.trim(), part, title, soFar: text };
    let got: StoryPart;
    try {
      got = await send(body).catch((err) => { if (part === 1) throw err; return send(body); });
    } catch (err) {
      if (part === 1) throw err;
      return { title, text, whole: false };
    }
    title = title || got.title;
    text = text ? `${text}\n\n${got.text}` : got.text;
  }
  return { title, text, whole: true };
}
