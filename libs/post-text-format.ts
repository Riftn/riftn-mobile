export const POST_TEXT_STYLES = ['b', 'i', 'u'] as const;

export type PostTextStyle = typeof POST_TEXT_STYLES[number];
export type PostTextSelection = { start: number; end: number };

/** The post body stores only these fixed markers. Other text stays literal. */
export function postTextRuns(text: string): { text: string; styles: PostTextStyle[] }[] {
  if (!text.includes('[/')) return [{ text, styles: [] }];
  const markers = [...text.matchAll(/\[(\/?)([biu])\]/g)];
  const stack: typeof markers = [];
  const pairs = new Set<number>();
  for (const marker of markers) {
    if (!marker[1]) {
      stack.push(marker);
    } else if (stack[stack.length - 1]?.[2] === marker[2]) {
      pairs.add(stack.pop()!.index!);
      pairs.add(marker.index!);
    }
  }

  if (!pairs.size) return [{ text, styles: [] }];
  const runs: { text: string; styles: PostTextStyle[] }[] = [];
  const active: Record<PostTextStyle, number> = { b: 0, i: 0, u: 0 };
  const styles = () => POST_TEXT_STYLES.filter(style => active[style] > 0);
  let start = 0;
  for (const marker of markers) {
    const index = marker.index!;
    if (!pairs.has(index)) continue;
    if (index > start) runs.push({ text: text.slice(start, index), styles: styles() });
    active[marker[2] as PostTextStyle] += marker[1] ? -1 : 1;
    start = index + marker[0].length;
  }
  if (start < text.length) runs.push({ text: text.slice(start), styles: styles() });
  return runs;
}

/** Plain text: style markers dropped and `[label](url)` read as its label. */
export function stripPostTextStyles(text: string): string {
  return stripPostAcronyms(stripPostLinks(postTextRuns(text).map(run => run.text).join('')));
}

export function encodePostText(text: string, styles: readonly PostTextStyle[]): string {
  if (!text) return '';
  return styles.reduceRight((content, style) => '[' + style + ']' + content + '[/' + style + ']', text);
}

export function togglePostTextStyle(
  text: string, selection: PostTextSelection, style: PostTextStyle, limit: number,
): { text: string; selection: PostTextSelection } | null {
  const { start, end } = selection;
  if (start === end || start < 0 || end > text.length) return null;
  const opening = '[' + style + ']';
  const closing = '[/' + style + ']';
  const selected = text.slice(start, end);
  const before = text.slice(0, start);
  const after = text.slice(end);
  if (before.endsWith(opening) && after.startsWith(closing)) {
    return {
      text: before.slice(0, -opening.length) + selected + after.slice(closing.length),
      selection: { start: start - opening.length, end: end - opening.length },
    };
  }
  const inner = selected.slice(opening.length, -closing.length);
  if (selected.startsWith(opening) && selected.endsWith(closing) &&
      !inner.includes(opening) && !inner.includes(closing)) {
    return { text: before + inner + after, selection: { start, end: start + inner.length } };
  }
  // Expanding a selection over just one side of an existing style crosses its
  // markers. Leave the selection intact so the author can select the whole run.
  if (postTextRuns(selected).map(run => run.text).join('').match(/\[\/?[biu]\]/)) return null;
  const next = before + encodePostText(selected, [style]) + after;
  if (next.length > limit) return null;
  return { text: next, selection: { start: start + opening.length, end: end + opening.length } };
}

/**
 * Linked words: `[label](https://…)` shows as the label, underlined, opening
 * the address. Only http and https addresses count; anything else (a
 * `javascript:` address, a space, a bracket) is left as the literal text it
 * was typed as, so nothing here can make a link out of something unsafe.
 */
const POST_LINK_SOURCE = String.raw`\[([^\[\]\n]{1,200})\]\((https?:\/\/[^\s()<>\[\]"'\x60\\]{1,2000})\)`;

/** A fresh `[label](url)` matcher: group 1 is the label, group 2 the address. */
export function createPostLinkRegex(): RegExp {
  return new RegExp(POST_LINK_SOURCE, 'gi');
}

// Compiled once: captions strip links on every render, and Hermes compiles a
// `new RegExp` each time it runs. Safe to share because replace() starts a
// global pattern from the beginning of the text every call.
const STRIP_LINK_RE = new RegExp(POST_LINK_SOURCE, 'gi');

/**
 * The address a typed link points at, or null when it is not a web address.
 * A bare `riftn.com` gets https://. Characters that would end the link early
 * are percent-encoded.
 */
export function safePostLinkUrl(raw: string): string | null {
  let value = (raw || '').trim();
  if (!value || /\s/.test(value)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = 'https://' + value.replace(/^\/+/, '');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
  const href = parsed.href.replace(/[()<>[\]"'\x60\\]/g, ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
  return href.length <= 2000 ? href : null;
}

/** Link words as stored: brackets and line breaks in the words are dropped. */
export function cleanPostLinkLabel(label: string): string {
  return label.replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function encodePostLink(label: string, url: string): string {
  return '[' + cleanPostLinkLabel(label) + '](' + url + ')';
}

/** `[label](url)` → `label`, for titles, previews and share text. */
export function stripPostLinks(text: string): string {
  if (!text || !text.includes('](')) return text;
  return text.replace(STRIP_LINK_RE, (_, label: string) => label);
}

/** Turn the selected words of a plain text field into a link. */
export function applyPostLink(
  text: string, selection: PostTextSelection, rawUrl: string, limit: number,
): { text: string; selection: PostTextSelection } | null {
  const { start, end } = selection;
  if (start === end || start < 0 || end > text.length) return null;
  const url = safePostLinkUrl(rawUrl);
  if (!url) return null;
  const selected = text.slice(start, end);
  // Keep the spaces around the words outside the link.
  const lead = selected.length - selected.trimStart().length;
  const trail = selected.length - selected.trimEnd().length;
  const label = cleanPostLinkLabel(stripPostTextStyles(stripPostLinks(selected)));
  if (!label) return null;
  const link = encodePostLink(label, url);
  const next = text.slice(0, start + lead) + link + text.slice(end - trail);
  if (next.length > limit) return null;
  const caret = start + lead + link.length;
  return { text: next, selection: { start: caret, end: caret } };
}

/**
 * Your own acronym: `[GM]{Good morning}` shows GM with a dotted underline and
 * the meaning on hover or tap, the same as the built-in ones (ICYMI, DYOR...).
 * Text only: the meaning is never a link and never markup.
 */
const POST_ACRONYM_SOURCE = String.raw`\[([^\[\]{}\n]{1,60})\]\{([^{}\n]{1,200})\}`;

/** A fresh `[term]{meaning}` matcher: group 1 is the term, group 2 the meaning. */
export function createPostAcronymRegex(): RegExp {
  return new RegExp(POST_ACRONYM_SOURCE, 'g');
}

// Compiled once, for the same reason as STRIP_LINK_RE.
const STRIP_ACRONYM_RE = new RegExp(POST_ACRONYM_SOURCE, 'g');

export function cleanAcronymMeaning(meaning: string): string {
  return meaning.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function encodePostAcronym(term: string, meaning: string): string {
  return '[' + term.replace(/[[\]{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) + ']{' + cleanAcronymMeaning(meaning) + '}';
}

/** `[term]{meaning}` → `term`, for titles, previews and share text. */
export function stripPostAcronyms(text: string): string {
  if (!text || !text.includes(']{')) return text;
  return text.replace(STRIP_ACRONYM_RE, (_, term: string) => term);
}

/** Turn the selected words of a plain text field into an acronym with a meaning. */
export function applyPostAcronym(
  text: string, selection: PostTextSelection, meaning: string, limit: number,
): { text: string; selection: PostTextSelection } | null {
  const { start, end } = selection;
  if (start === end || start < 0 || end > text.length) return null;
  const clean = cleanAcronymMeaning(meaning);
  if (!clean) return null;
  const selected = text.slice(start, end);
  const lead = selected.length - selected.trimStart().length;
  const trail = selected.length - selected.trimEnd().length;
  const term = stripPostTextStyles(selected).replace(/[[\]{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!term) return null;
  const piece = encodePostAcronym(term, clean);
  const next = text.slice(0, start + lead) + piece + text.slice(end - trail);
  if (next.length > limit) return null;
  const caret = start + lead + piece.length;
  return { text: next, selection: { start: caret, end: caret } };
}

/**
 * The post text with the first acronym `term` reading `oldMeaning` given a new meaning; null
 * when it is not there. Used by the author editing it from the post.
 */
export function replaceAcronymMeaning(text: string, term: string, oldMeaning: string, meaning: string): string | null {
  const clean = cleanAcronymMeaning(meaning);
  if (!clean) return null;
  let done = false;
  const next = text.replace(createPostAcronymRegex(), (whole, t: string, m: string) => {
    if (done || t !== term || m !== oldMeaning) return whole;
    done = true;
    return encodePostAcronym(t, clean);
  });
  return done ? next : null;
}
