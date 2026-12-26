/**
 * Popular abbreviations a reader may not know, explained in place on posts
 * (dotted underline, hover on desktop, tap on phones).
 *
 * Only written in capitals and as a whole word, so ordinary words are never
 * caught ("imo" in a sentence is left alone, "IMO" is explained). Very short
 * greetings that fill the feed every morning (GM, GN) are left out on
 * purpose: underlining every one of them would be noise.
 */
export const ACRONYMS: Record<string, string> = {
  ICYMI: "In case you missed it",
  IMO: "In my opinion",
  IMHO: "In my humble opinion",
  TBH: "To be honest",
  FWIW: "For what it’s worth",
  AFAIK: "As far as I know",
  IIRC: "If I remember correctly",
  NGL: "Not gonna lie",
  IRL: "In real life",
  TLDR: "Too long; didn’t read (the short version)",
  "TL;DR": "Too long; didn’t read (the short version)",
  ELI5: "Explain like I’m 5 (explain it simply)",
  AMA: "Ask me anything",
  FYI: "For your information",
  BTW: "By the way",
  IDK: "I don’t know",
  SMH: "Shaking my head",
  TIL: "Today I learned",
  IYKYK: "If you know, you know",
  FOMO: "Fear of missing out",
  FUD: "Fear, uncertainty and doubt",
  DYOR: "Do your own research",
  NFA: "Not financial advice",
  HODL: "Hold on (don’t sell)",
  WAGMI: "We’re all gonna make it",
  NGMI: "Not gonna make it",
  LFG: "Let’s f***ing go (hyped)",
  ATH: "All-time high",
  ROI: "Return on investment",
  WYD: "What you doing?",
  HMU: "Hit me up (message me)",
  OOTD: "Outfit of the day",
  GOAT: "Greatest of all time",
};

const escaped = Object.keys(ACRONYMS)
  .sort((a, b) => b.length - a.length)
  .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

// Same rule as riftn.com (src/lib/acronyms.ts), checked by hand rather than
// with a look-behind so it runs on every JS engine the app ships with.
const BEFORE_BLOCK = /[A-Za-z0-9_@#$/:À-￿]/;
const AFTER_BLOCK = /[A-Za-z0-9_À-￿]/;

// Compiled once: this runs for every run of text in every caption on screen.
const ACRONYM_RE = new RegExp(`(?:${escaped.join("|")})`, "g");

export type AcronymPiece = string | { acronym: string; meaning: string };

/** Splits plain text into text and acronym pieces. */
export function splitAcronyms(text: string): AcronymPiece[] {
  if (!text || !/[A-Z]{2}/.test(text)) return [text];
  const re = ACRONYM_RE;
  // A shared global regex keeps its place between calls; start from the top.
  re.lastIndex = 0;
  const out: AcronymPiece[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    const before = start > 0 ? text[start - 1] : "";
    const after = end < text.length ? text[end] : "";
    if ((before && BEFORE_BLOCK.test(before)) || (after && AFTER_BLOCK.test(after))) continue;
    if (start > last) out.push(text.slice(last, start));
    out.push({ acronym: m[0], meaning: ACRONYMS[m[0]] });
    last = end;
  }
  if (!out.length) return [text];
  if (last < text.length) out.push(text.slice(last));
  return out;
}
