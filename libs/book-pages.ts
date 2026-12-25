/**
 * Cuts a chapter into real pages from the lines the phone itself laid out.
 *
 * The text is measured once, hidden, at the page's width. Every line keeps
 * the same height, so a page is simply the next so many lines, and drawing it
 * needs only those few lines instead of the whole chapter.
 */

/** Characters [start, end) of one paragraph that sit on one page. */
export interface PageSlice { para: number; start: number; end: number }
export interface MeasuredLine { para: number; start: number }

/** First-line indent, as real books set it. One wide space. */
export const PAGE_INDENT = "\u2003";
const CHUNK = 2600;

export interface TextChunk { paras: { para: number; from: number; text: string }[]; text: string }

/** Long chapters are measured in pieces, cut between paragraphs. */
export function chunksOf(paras: string[]): TextChunk[] {
  const out: TextChunk[] = [];
  let cur: TextChunk = { paras: [], text: "" };
  paras.forEach((p, para) => {
    if (cur.text.length + p.length > CHUNK && cur.paras.length) { out.push(cur); cur = { paras: [], text: "" }; }
    if (cur.paras.length) cur.text += "\n";
    const lead = para ? PAGE_INDENT : "";
    cur.paras.push({ para, from: cur.text.length + lead.length, text: p });
    cur.text += lead + p;
  });
  if (cur.paras.length) out.push(cur);
  return out;
}

/**
 * Where each measured line starts in the original text. Platforms differ on
 * whether a line reports its trailing space or line break, so lines are found
 * again in the text instead of adding up their lengths.
 */
export function linesOf(chunk: TextChunk, lines: string[]): MeasuredLine[] {
  const out: MeasuredLine[] = [];
  let cursor = 0;
  let k = 0;
  for (const line of lines) {
    const bare = line.trim();
    if (!bare) continue;
    let at = chunk.text.indexOf(bare, cursor);
    if (at < 0) at = cursor;
    cursor = at + bare.length;
    while (k + 1 < chunk.paras.length && at >= chunk.paras[k + 1].from) k += 1;
    out.push({ para: chunk.paras[k].para, start: Math.max(0, at - chunk.paras[k].from) });
  }
  return out;
}

/** Fill pages of `rows` lines; the first page keeps room for the heading. */
export function cutPages(paras: string[], lines: MeasuredLine[], rows: number, openerRows: number): PageSlice[][] {
  const pages: PageSlice[][] = [];
  let i = 0;
  while (i < lines.length) {
    const take = Math.max(1, pages.length ? rows : rows - openerRows);
    const next = lines[i + take];
    const page: PageSlice[] = [];
    const first = lines[i];
    const lastPara = next ? (next.start > 0 ? next.para : next.para - 1) : lines[lines.length - 1].para;
    for (let para = first.para; para <= lastPara; para += 1) {
      const start = para === first.para ? first.start : 0;
      const end = next && next.para === para ? next.start : (paras[para] || "").length;
      if (end > start) page.push({ para, start, end });
    }
    pages.push(page);
    i += take;
  }
  return pages.length ? pages : [[]];
}

/** The page holding a character, for keeping your place when the type changes. */
export function pageOfAnchor(pages: PageSlice[][], para: number, at: number): number {
  for (let i = pages.length - 1; i >= 0; i -= 1) {
    const first = pages[i][0];
    if (first && (first.para < para || (first.para === para && first.start <= at))) return i;
  }
  return 0;
}

export function isRtlBook(lang: string): boolean {
  return /^(ar|he|fa|ur|yi|ps|sd|ckb)\b/i.test(lang);
}
