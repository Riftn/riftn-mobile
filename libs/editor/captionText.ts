import { subtitleClips } from "./subtitles";
import type { Clip, Track } from "./types";

export type CaptionTextProject = { clips: Clip[]; tracks: Track[] };
export interface CaptionTextPlan { sourceKey: string; updates: { id: string; text: string }[] }
export const editableCaptionText = (project: CaptionTextProject) => subtitleClips(project.clips, project.tracks).filter(clip => !clip.locked).sort((a, b) => a.start - b.start);
export const captionTextKey = (project: CaptionTextProject) => JSON.stringify(editableCaptionText(project));
// The find box asks about every caption on every keystroke, so the last pattern is kept instead of compiling one per caption.
let lastLiteral: { query: string; matchCase: boolean; pattern: RegExp } | null = null;
const literal = (query: string, matchCase: boolean) => {
  if (!lastLiteral || lastLiteral.query !== query || lastLiteral.matchCase !== matchCase) lastLiteral = { query, matchCase, pattern: new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), matchCase ? "gu" : "giu") };
  // A global pattern remembers where it stopped; every use starts from the beginning, as a new one would.
  lastLiteral.pattern.lastIndex = 0;
  return lastLiteral.pattern;
};
export const captionTextContains = (text: string, query: string, matchCase: boolean) => !query || literal(query, matchCase).test(text);

export function captionReplacement(project: CaptionTextProject, query: string, replacement: string, matchCase = false): CaptionTextPlan {
  if (query.length > 20_000 || replacement.length > 20_000) throw new Error("Caption text is too long");
  // One caption list serves the search, the key and the check below: this runs on every keystroke of the find and replace boxes.
  const captions = editableCaptionText(project);
  const updates = query ? captions.flatMap(clip => {
    const text = clip.text.replace(literal(query, matchCase), () => replacement);
    return text === clip.text ? [] : [{ id: clip.id, text }];
  }) : [];
  const plan = { sourceKey: JSON.stringify(captions), updates };
  applyCheckedCaptionText(project, plan, captions);
  return plan;
}

/** Validate every requested correction before changing any layer. */
export function applyCaptionText<T extends CaptionTextProject>(project: T, plan: CaptionTextPlan): T {
  if (captionTextKey(project) !== plan.sourceKey) throw new Error("Captions changed while editing");
  return applyCheckedCaptionText(project, plan, editableCaptionText(project));
}

function applyCheckedCaptionText<T extends CaptionTextProject>(project: T, plan: CaptionTextPlan, captions: ReturnType<typeof editableCaptionText>): T {
  const allowed = new Set(captions.map(clip => clip.id));
  const texts = new Map(plan.updates.map(update => [update.id, update.text]));
  if (new Set(project.clips.map(clip => clip.id)).size !== project.clips.length || allowed.size !== captions.length || texts.size !== plan.updates.length || plan.updates.some(update => !allowed.has(update.id) || typeof update.text !== "string" || update.text.length > 20_000)) {
    throw new Error("The captions couldn't be corrected. Try again.");
  }
  let changed = false;
  const clips = project.clips.map(clip => {
    const text = texts.get(clip.id);
    if (clip.kind !== "text" || text === undefined || text === clip.text) return clip;
    changed = true;
    return { ...clip, text };
  });
  return changed ? { ...project, clips } : project;
}

export function captionTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 1000));
  return `${Math.floor(total / 60_000)}:${String(Math.floor(total / 1000) % 60).padStart(2, "0")}.${String(total % 1000).padStart(3, "0")}`;
}
