/**
 * A song's own lyrics (riftn-backend src/post-lyrics) lined up with the music.
 *
 * The creator types words, not times. The times come from the transcript the
 * song already gets: each typed line starts where its words are heard, and the
 * lines in between share the gap. When too little matches there are no times,
 * and the words are shown without following the song. Lines pasted from a .lrc
 * file ("[01:23.4] words") bring their own times.
 *
 * Kept word for word with riftn-web src/lib/own-lyrics.ts.
 */
import type { LyricSegment } from './lyrics-lines';

/** The server refuses more. */
export const LYRICS_MAX = 10_000;

export interface OwnLine {
  text: string;
  /** Seconds, or null when the song's timing is not known. */
  start: number | null;
}

const STAMP = /^\s*((?:\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+)(.*)$/;
const TAG = /^\s*\[(?:ar|ti|al|by|offset|length|re|ve|au|la):.*\]\s*$/i;
/** Typed words times heard words; past this the matching is not worth the work. */
const MAX_CELLS = 4_000_000;
/** This share of the lines has to be heard before the words follow the song. */
const ENOUGH = 0.3;

const wordsOf = (text: string): string[] =>
  text.normalize('NFKD').replace(/[\u0300-\u036f'’`]/g, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const isSung = (text: string) => !!text && !/^[[(].*[\])]$/.test(text);

function stamped(lines: string[]): OwnLine[] | null {
  const out: OwnLine[] = [];
  let withTime = 0;
  for (const line of lines) {
    if (TAG.test(line)) continue;
    const match = STAMP.exec(line);
    if (!match) { out.push({ text: line, start: null }); continue; }
    withTime += 1;
    for (const [, minutes, seconds] of match[1].matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)) {
      out.push({ text: match[2].trim(), start: Number(minutes) * 60 + Number(seconds.replace(':', '.')) });
    }
  }
  if (!withTime) return null;
  const timed = out.filter((line) => line.start !== null && line.text) as { text: string; start: number }[];
  return timed.sort((a, b) => a.start - b.start);
}

export function ownLyricLines(text: string | null | undefined, segments?: readonly LyricSegment[] | null): OwnLine[] {
  const typed = String(text ?? '').split(/\r?\n/).map((line) => line.trim());
  const fromFile = stamped(typed);
  if (fromFile) return fromFile;
  const lines: OwnLine[] = typed.map((line) => ({ text: line, start: null }));

  const heard: { word: string; at: number }[] = [];
  for (const segment of segments ?? []) {
    const words = wordsOf(String(segment?.text ?? ''));
    const from = Number(segment.start) || 0;
    const step = Math.max(0, (Number(segment.end) || from) - from) / Math.max(1, words.length);
    words.forEach((word, i) => heard.push({ word, at: from + step * i }));
  }
  const said: { word: string; line: number; place: number }[] = [];
  lines.forEach((line, index) => { if (isSung(line.text)) wordsOf(line.text).forEach((word, place) => said.push({ word, line: index, place })); });
  const n = said.length;
  const m = heard.length;
  if (!n || !m || n * m > MAX_CELLS) return lines;

  // The longest run of words both have, in order.
  const width = m + 1;
  const best = new Uint16Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      best[i * width + j] = said[i].word === heard[j].word
        ? best[(i + 1) * width + j + 1] + 1
        : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
    }
  }
  const hits = new Map<number, { at: number; count: number }>();
  for (let i = 0, j = 0; i < n && j < m;) {
    if (said[i].word === heard[j].word) {
      const hit = hits.get(said[i].line);
      if (hit) hit.count += 1;
      else hits.set(said[i].line, { at: Math.max(0, heard[j].at - said[i].place * 0.3), count: 1 });
      i++; j++;
    } else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) i++;
    else j++;
  }

  const sung = lines.map((line, index) => ({ index, size: wordsOf(line.text).length })).filter(({ index, size }) => size && isSung(lines[index].text));
  const anchors: { spot: number; at: number }[] = [];
  sung.forEach(({ index, size }, spot) => {
    const hit = hits.get(index);
    if (hit && hit.count >= Math.min(2, size) && hit.count / size >= 0.4 && hit.at >= (anchors[anchors.length - 1]?.at ?? 0)) anchors.push({ spot, at: hit.at });
  });
  if (anchors.length < Math.max(1, sung.length * ENOUGH)) return lines;

  const end = heard[m - 1].at + 3;
  const share = (from: number, to: number, startAt: number, endAt: number) => {
    // The lines from `from` up to (not including) `to`, by how many words each has.
    let total = 0;
    for (let s = from; s < to; s++) total += sung[s].size;
    let at = startAt;
    for (let s = from; s < to; s++) {
      lines[sung[s].index].start = at;
      at += ((endAt - startAt) * sung[s].size) / (total || 1);
    }
  };
  const first = anchors[0];
  if (first.spot) share(0, first.spot, Math.max(0, first.at - first.spot * 4), first.at);
  anchors.forEach((anchor, i) => {
    const next = anchors[i + 1];
    share(anchor.spot, next?.spot ?? sung.length, anchor.at, next?.at ?? Math.max(anchor.at + 1, end));
  });
  return lines;
}

/** Which line is being sung, or -1 before the first and when the times are not known. */
export function ownLineAt(lines: readonly OwnLine[], time: number): number {
  let at = -1;
  for (let i = 0; i < lines.length; i++) {
    const start = lines[i].start;
    if (start === null) continue;
    if (start > time + 0.15) break;
    at = i;
  }
  return at;
}
