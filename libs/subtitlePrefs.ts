import { storage } from './storage';

/**
 * Subtitle preferences, kept the way the muted state is: read synchronously
 * from MMKV so the first frame of a video already knows whether captions are
 * on, rather than flashing them in a tick later.
 */

const ENABLED_KEY = 'video-subs-enabled';
const LANG_KEY = 'video-subs-lang';
const SIZE_KEY = 'video-subs-size';

export type SubtitleSize = 'sm' | 'md' | 'lg';

// Captions have to read at a glance over any picture: 18 is the everyday size.
export const SUBTITLE_SIZES: Record<SubtitleSize, number> = { sm: 15, md: 18, lg: 22 };

/** The picker. Deliberately the same codes dehubweb offers, so a translation
 *  cached by a web viewer is a row read on mobile and not a second bill. */
export const SUBTITLE_LANGUAGES: Array<{ code: string; name: string }> = [
  { code: 'original', name: 'Original' },
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'pt', name: 'Português' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
  { code: 'it', name: 'Italiano' },
  { code: 'nl', name: 'Nederlands' },
  { code: 'pl', name: 'Polski' },
  { code: 'ru', name: 'Русский' },
  { code: 'uk', name: 'Українська' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'ar', name: 'العربية' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'id', name: 'Bahasa Indonesia' },
  { code: 'th', name: 'ไทย' },
  { code: 'vi', name: 'Tiếng Việt' },
  { code: 'zh', name: '中文' },
  { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' },
];

export function getSubtitlesEnabled(): boolean {
  try { return storage.getString(ENABLED_KEY) === 'true'; } catch { return false; }
}

export function setSubtitlesEnabled(on: boolean): void {
  try { storage.set(ENABLED_KEY, String(on)); } catch {}
}

export function getSubtitleLang(): string {
  try { return storage.getString(LANG_KEY) || 'original'; } catch { return 'original'; }
}

export function setSubtitleLang(code: string): void {
  try { storage.set(LANG_KEY, code); } catch {}
}

export function getSubtitleSize(): SubtitleSize {
  try {
    const v = storage.getString(SIZE_KEY) as SubtitleSize | undefined;
    return v && v in SUBTITLE_SIZES ? v : 'md';
  } catch {
    return 'md';
  }
}

/** Han, kana, Hangul and full-width forms. */
const WIDE_SCRIPT = /[\u1100-\u11ff\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uff00-\uffef]/;

/** Break a long cue into short lines and split its duration by length, so a
 *  forty-word segment does not land on screen as a wall of text. */
export function splitIntoLines<T extends { start: number; end: number; text: string }>(
  segments: T[],
  maxChars = 42,
): T[] {
  const out: T[] = [];
  for (const seg of segments) {
    const clean = (seg.text ?? '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    // Chinese, Japanese and Korean set about twice as wide per character and
    // a translation into them often has no spaces at all, so the whole line
    // stayed one block and wrapped up the picture. Count them double, and cut
    // any word longer than a line by characters.
    const wide = WIDE_SCRIPT.test(clean);
    const limit = wide ? Math.max(8, Math.floor(maxChars / 2)) : maxChars;
    if (clean.length <= limit) {
      out.push({ ...seg, text: clean });
      continue;
    }
    const spaced = clean.includes(' ');
    const words = clean.split(' ').flatMap((w) => {
      if (w.length <= limit || !wide) return [w];
      const parts: string[] = [];
      for (let i = 0; i < w.length; i += limit) parts.push(w.slice(i, i + limit));
      return parts;
    });
    const chunks: string[] = [];
    let cur = '';
    for (const w of words) {
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= limit) cur += ' ' + w;
      else { chunks.push(cur); cur = w; }
    }
    if (cur) chunks.push(cur);
    // A one-word orphan reads as a mistake; fold it back.
    if (chunks.length >= 2) {
      const last = chunks[chunks.length - 1];
      if (wide ? last.length <= 4 : !last.includes(' ') || last.length <= 8) {
        chunks[chunks.length - 2] += (spaced ? ' ' : '') + last;
        chunks.pop();
      }
    }
    const total = Math.max(0, seg.end - seg.start);
    const chars = chunks.reduce((a, c) => a + c.length, 0) || 1;
    let cursor = seg.start;
    chunks.forEach((c, i) => {
      const end = i === chunks.length - 1 ? seg.end : cursor + (c.length / chars) * total;
      out.push({ ...seg, start: cursor, end, text: c });
      cursor = end;
    });
  }
  return out;
}
