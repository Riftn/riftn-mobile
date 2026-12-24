/**
 * Reads an EPUB, DOCX or Markdown manuscript into its chapters, in reading
 * order. Runs on the device with no libraries: a small ZIP reader and inflater
 * for EPUB and DOCX, and a few rules for Markdown. Markup is stripped to text;
 * nothing here is ever rendered as HTML.
 *
 * An EPUB's own table of contents says where chapters start; without one, and
 * for DOCX and Markdown, the headings do. Headings inside a chapter stay in its
 * text. Covers, title pages, contents lists and copyright pages are left out
 * and named in `skipped`; a short dedication or author note joins the chapter
 * next to it.
 *
 * The same file lives in riftn-web (src/lib) and riftn-mobile (libs); keep
 * them in step.
 */

export type ManuscriptKind = 'epub' | 'docx' | 'md' | 'txt';

export interface ManuscriptChapter { title: string; body: string; words: number }

export interface Manuscript {
  /** The book title found in the file, or ''. */
  title: string;
  /** The whole text in one piece, chapter headings included. */
  text: string;
  chapters: ManuscriptChapter[];
  /** Names of pages that aren't chapters and were left out ("Contents"). */
  skipped: string[];
}

/** A paragraph (h = 0) or a heading (h = 1 to 6). */
interface Block {
  h: number;
  text: string;
  /** DOCX: the whole paragraph is bold, so it may be a heading with no style. */
  bold?: boolean;
  /** EPUB: link targets sitting at this block. */
  ids?: string[];
}

/** An entry of the file's own table of contents, or a heading. */
interface Mark { at: number; title: string; level: number; page: boolean }

export function manuscriptKind(name: string): ManuscriptKind | null {
  const m = /\.(epub|docx|md|markdown|txt)$/i.exec(name.trim());
  if (!m) return null;
  const ext = m[1].toLowerCase();
  return ext === 'markdown' ? 'md' : (ext as ManuscriptKind);
}

/** EPUB or DOCX bytes to chapters. Throws when the file can't be read. */
export function manuscriptFromBytes(kind: 'epub' | 'docx', bytes: Uint8Array): Manuscript {
  const files = unzip(bytes);
  const out = kind === 'epub' ? epubText(files) : docxText(files);
  if (!out.chapters.length) throw new Error('manuscript: no text');
  return out;
}

/** Markdown source to chapters. */
export function manuscriptFromMarkdown(source: string): Manuscript {
  const out = markdownText(source);
  if (!out.chapters.length) throw new Error('manuscript: no text');
  return out;
}

/* ── What a heading says ──────────────────────────────────────────────── */

const wordsIn = (s: string) => s.match(/\S+/g)?.length || 0;
const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const ONES = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth'];
const byLength = (list: string[]) => [...list].sort((a, b) => b.length - a.length).join('|');
const SPELLED = `(?:(?:${TENS.join('|')})(?:[\\s-]+(?:${byLength(ONES.slice(0, 9))}))?|${byLength(ORDINALS)}|${byLength(ONES)})`;
const NUMBER = `(?:\\d{1,4}|[ivxlcdm]+|${SPELLED})`;
const END = '(?![\\p{L}\\p{N}])';

const CHAPTER = new RegExp(`^(?:chapter|chap\\.?|kapitel|chapitre|cap[ií]tulo|capitolo|hoofdstuk|bölüm|rozdział|глава|الفصل|فصل|letter|canto|episode)\\s*(${NUMBER})${END}`, 'iu');
const CHAPTER_AFTER = /^(?:第\s*([\d一二三四五六七八九十百零〇两]+)\s*[章回話话]|(\d{1,4})\s*\.\s*(?:bölüm|kapitel)(?![\p{L}\p{N}]))/iu;
const PART = new RegExp(`^(?:part|book|volume|vol\\.?|act|section|teil|partie|parte|deel|kısım|часть|том|الجزء)\\s*(?:the\\s+)?${NUMBER}${END}`, 'iu');
const NUMBERED = /^(?:(\d{1,3})|([ivxlc]+))(?:\s*[.:)\-–—]\s*|\s+(?=\p{Lu})|$)/iu;
const STORY = /^(?:prologue|epilogue|introduction|preface|foreword|afterword|interlude|conclusion|coda|appendix|author.?s note|postscript|prolog|epilog|önsöz|sonsöz|prólogo|epílogo|épilogue|vorwort|nachwort)(?![\p{L}\p{N}])/iu;
const SMALL = /^(?:dedications?|epigraph|acknowledge?ments?|about the authors?|also by|other books by|books by|praise for|newsletter|a note (?:on|from|about)|(?:foot|end)?notes?$)/i;
const LEFT_OUT = /^(?:(?:front |back )?cover(?: page| image)?|title ?page|half[- ]?title(?: page)?|(?:table of |list of )?contents|toc|copyright(?: page| notice| information)?|imprint|colophon|(?:list of )?illustrations|landmarks|start of content|içindekiler|sommaire|inhalt(?:sverzeichnis)?|[ií]ndice|(?:the )?full project gutenberg.{0,3} license|transcriber.?s notes?)[\s.:]*$/i;
const LEGAL = /©|\(c\)\s*\d{4}|copyright|all rights reserved|isbn|project gutenberg/i;

function numberOf(raw: string): number {
  const s = raw.toLowerCase().trim();
  if (/^\d+$/.test(s)) return Number(s);
  const ord = ORDINALS.indexOf(s);
  if (ord >= 0) return ord + 1;
  const one = ONES.indexOf(s);
  if (one >= 0) return one + 1;
  const [tens, rest] = s.split(/[\s-]+/);
  if (TENS.includes(tens)) return (TENS.indexOf(tens) + 2) * 10 + (rest ? ONES.indexOf(rest) + 1 : 0);
  if (/^[ivxlcdm]+$/.test(s)) {
    const v: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
    let total = 0;
    for (let i = 0; i < s.length; i++) total += v[s[i]] < (v[s[i + 1]] || 0) ? -v[s[i]] : v[s[i]];
    return total;
  }
  if (/^[一二三四五六七八九十百零〇两]+$/.test(s)) {
    let total = 0;
    let digit = 0;
    for (const c of s) {
      if (c === '十' || c === '百') { total += (digit || 1) * (c === '十' ? 10 : 100); digit = 0; } else digit = c === '两' ? 2 : Math.max(0, '零一二三四五六七八九'.indexOf(c));
    }
    return total + digit;
  }
  return 0;
}

/** The number in "Chapter 3", "CHAPTER III. The Mail" or "第三章", else 0. */
function chapterNumber(title: string): number {
  const a = CHAPTER.exec(title);
  if (a) return numberOf(a[1]);
  const b = CHAPTER_AFTER.exec(title);
  return b ? numberOf(b[1] || b[2]) : 0;
}

/** "A caption. CHAPTER II." is chapter two with its picture's caption in front. */
function headingTitle(raw: string): string {
  const s = oneLine(raw);
  const m = new RegExp(`^.{3,}[\\s.”"’]((?:CHAPTER|Chapter)\\s*(?:\\d{1,4}|[IVXLC]+)\\.?)$`, 'u').exec(s);
  return m && !chapterNumber(s) ? m[1] : s;
}

/** Only the number, no name: "Chapter 3", "III", "3.". */
function isBare(title: string): boolean {
  const m = CHAPTER.exec(title) || CHAPTER_AFTER.exec(title);
  if (m) return !plain(title.slice(m[0].length));
  return new RegExp(`^(?:\\d{1,3}|[ivxlc]+)[.:)]?$`, 'i').test(title);
}

/* ── Chapters from blocks ─────────────────────────────────────────────── */

type Role = 'chapter' | 'section' | 'part' | 'out';

/**
 * Which marks start a chapter. Marks that name a chapter ("Chapter 3") decide
 * when there are at least two; otherwise the outline does, going below parts
 * that only group chapters.
 */
function chooseRoles(marks: Mark[], words: number[]): Role[] {
  const roles: Role[] = marks.map((m) => (LEFT_OUT.test(m.title) ? 'out' : PART.test(m.title) ? 'part' : 'section'));
  const open = (i: number) => roles[i] !== 'out' && roles[i] !== 'part';
  const nums = marks.map((m, i) => (open(i) ? chapterNumber(m.title) : 0));

  // A heading every chapter has ("Summary", or "Chapter 1 Exercises" beside the
  // real chapter headings) is a section, however big it is set.
  const repeated = new Set<number>();
  const same = new Map<string, number[]>();
  marks.forEach((m, i) => { if (open(i) && !nums[i] && !NUMBERED.test(m.title)) same.set(plain(m.title), [...(same.get(plain(m.title)) || []), i]); });
  for (const list of same.values()) if (list.length >= 3 && marks.length - list.length >= list.length) for (const i of list) repeated.add(i);
  const labels = new Map<string, number[]>();
  marks.forEach((m, i) => {
    const hit = nums[i] ? CHAPTER.exec(m.title) : null;
    const label = hit && /^\s+[\p{L}]/u.test(m.title.slice(hit[0].length)) ? plain(m.title.slice(hit[0].length)).split(' ').slice(0, 2).join(' ') : '';
    if (label) labels.set(label, [...(labels.get(label) || []), i]);
  });
  for (const list of labels.values()) {
    const level = Math.min(...list.map((i) => marks[i].level));
    const others = marks.filter((m, i) => open(i) && !nums[i] && m.level <= level && !STORY.test(m.title) && !SMALL.test(m.title));
    if (list.length >= 3 && others.length >= list.length) for (const i of list) { nums[i] = 0; repeated.add(i); }
  }

  const named = marks.map((_, i) => i).filter((i) => nums[i] > 0);
  if (new Set(named.map((i) => plain(marks[i].title))).size >= 2) {
    const tally = new Map<number, number>();
    for (const i of named) tally.set(marks[i].level, (tally.get(marks[i].level) || 0) + 1);
    const level = [...tally].sort((a, b) => b[1] - a[1])[0][0];
    let current = 0;
    for (let i = 0; i < marks.length; i++) {
      if (roles[i] === 'part') current = 0;
      if (!nums[i]) continue;
      // The number again is a running head or a section of the same chapter.
      if (nums[i] === current) continue;
      roles[i] = 'chapter';
      current = nums[i];
    }
    const chapters = marks.map((_, i) => i).filter((i) => roles[i] === 'chapter');
    const first = chapters[0];
    const last = chapters[chapters.length - 1];
    const pages = chapters.filter((i) => marks[i].page).length >= chapters.length * 0.8;
    const bare = (i: number) => i > 0 && roles[i - 1] === 'chapter' && words[i - 1] === 0;
    const between = marks.some((m, i) => open(i) && !repeated.has(i) && i > first && i < last && roles[i] === 'section' && !nums[i] && m.level === level && !bare(i) && !STORY.test(m.title) && !(pages && m.page));
    marks.forEach((m, i) => {
      if (!open(i) || roles[i] === 'chapter' || nums[i] || repeated.has(i)) return;
      // "Second Epilogue" straight above a new Chapter 1 opens a part.
      if (m.level <= level && words[i] < 30 && !bare(i) && i > first && nums[i + 1] === 1) { roles[i] = 'part'; return; }
      if (STORY.test(m.title) || SMALL.test(m.title)) { if (m.level <= level) roles[i] = 'chapter'; return; }
      if (m.level > level || bare(i)) return;
      if (i < first) roles[i] = 'chapter';
      else if (m.level < level) roles[i] = words[i] >= 30 ? 'chapter' : 'part';
      else if ((pages && m.page) || (i > last && !between)) roles[i] = 'chapter';
    });
    return roles;
  }

  // No chapter names: walk the outline from the top.
  const walk = (from: number, to: number, top: boolean) => {
    const idx: number[] = [];
    for (let i = from; i < to; i++) if (roles[i] !== 'out' && !repeated.has(i)) idx.push(i);
    if (!idx.length) return;
    const level = Math.min(...idx.map((i) => marks[i].level));
    const peers = idx.filter((i) => marks[i].level === level);
    const main = peers.filter((i) => !STORY.test(marks[i].title) && !SMALL.test(marks[i].title));
    peers.forEach((i, n) => {
      const end = peers[n + 1] ?? to;
      const inside = idx.filter((k) => k > i && k < end);
      const below = inside.length ? Math.min(...inside.map((k) => marks[k].level)) : 0;
      const kids = inside.filter((k) => marks[k].level === below);
      const groups = PART.test(marks[i].title)
        || (top && main.length === 1 && main[0] === i && kids.length >= 2)
        || (words[i] < 30 && kids.length >= 2 && kids.filter((k) => NUMBERED.test(marks[k].title)).length >= kids.length * 0.6);
      if (kids.length && groups) {
        roles[i] = words[i] >= 200 ? 'chapter' : 'part';
        walk(i + 1, end, false);
      } else {
        roles[i] = PART.test(marks[i].title) && words[i] < 30 && i + 1 < marks.length ? 'part' : 'chapter';
        for (const k of inside) roles[k] = 'section';
      }
    });
    // Peers sitting before the first one at this level (a deeper heading that
    // comes first) keep their own text as an opening section.
  };
  walk(0, marks.length, true);
  return roles;
}

/** Headings the writer typed without a heading style. */
function typedHeadings(blocks: Block[], known: Mark[]): Mark[] {
  const have = new Set(known.map((m) => m.at));
  const numbers = new Set(known.map((m) => chapterNumber(m.title)).filter(Boolean));
  const short = (b: Block) => b.text.length <= 100 && !b.text.includes('\n');
  const ends = (s: string) => /[.!?;,…]["”’]?$/.test(s) && !/^\S+\s+\S+\.$/.test(s);
  let found: number[] = [];
  blocks.forEach((b, i) => {
    if (have.has(i) || b.h || !short(b) || ends(b.text)) return;
    const n = chapterNumber(b.text);
    const rest = n ? b.text.slice((CHAPTER.exec(b.text) || CHAPTER_AFTER.exec(b.text))![0].length) : '';
    // "Chapter 3 was hard" is a sentence; "Chapter 3: Hard" and "Chapter 3 Hard" are headings.
    if (n && !/^\s+\p{Ll}/u.test(rest) && !/^\.\d/.test(rest)) found.push(i);
    else if (!n && (PART.test(b.text) && isPartLine(b.text) || (STORY.test(b.text) && wordsIn(b.text) <= 6 && (b.bold || wordsIn(b.text) <= 2)))) found.push(i);
  });
  // A contents list typed into the text: headings in a row with nothing between.
  const seenLater = (i: number) => {
    const n = chapterNumber(blocks[i].text);
    return n
      ? found.some((k) => k > i + 1 && chapterNumber(blocks[k].text) === n) || known.some((m) => m.at > i && chapterNumber(m.title) === n)
      : blocks.some((b, k) => k > i && plain(b.text) === plain(blocks[i].text.replace(/[\s.]*\d+$/, '')));
  };
  const all = new Set(found);
  const listed: number[] = [];
  found = found.filter((i) => {
    let from = i;
    let to = i;
    while (all.has(from - 1)) from--;
    while (all.has(to + 1)) to++;
    if (to - from < 2 || !seenLater(i)) return true;
    listed.push(i);
    return false;
  });
  for (const i of listed) {
    if (blocks[i - 1] && LEFT_OUT.test(blocks[i - 1].text)) blocks[i - 1] = { h: 0, text: '' };
    blocks[i] = { h: 0, text: '' };
  }
  if (numbers.size) found = found.filter((i) => !numbers.has(chapterNumber(blocks[i].text)));
  const named = found.filter((i) => chapterNumber(blocks[i].text));
  if (numbers.size || named.length >= 2) return found.map((at) => ({ at, title: oneLine(blocks[at].text), level: PART.test(blocks[at].text) ? 1 : 2, page: false }));
  if (known.length) return [];

  const gapsOk = (list: number[], min: number) => list.length >= 2 && list.every((at, n) => {
    let words = 0;
    for (let k = at + 1; k < (list[n + 1] ?? blocks.length); k++) words += wordsIn(blocks[k].text);
    return words >= min;
  });
  // "1", "2", "3" alone on a line, counting up from one.
  const counted: number[] = [];
  blocks.forEach((b, i) => {
    const m = /^(\d{1,3}|[IVXLC]+)\.?$/.exec(b.text);
    if (m && numberOf(m[1]) === counted.length + 1) counted.push(i);
  });
  if (counted.length >= 2 && gapsOk(counted, 30)) return counted.map((at) => ({ at, title: blocks[at].text, level: 1, page: false }));
  const bold = blocks.map((_, i) => i).filter((i) => blocks[i].bold && short(blocks[i]) && !ends(blocks[i].text) && i + 1 < blocks.length && !blocks[i + 1].bold);
  if (gapsOk(bold, 150)) return bold.map((at) => ({ at, title: blocks[at].text, level: 1, page: false }));
  return [];
}

function isPartLine(s: string): boolean {
  const rest = s.replace(PART, '');
  return !rest.trim() || /^\s*[:.\-–—]/.test(rest) || /^\s+\p{Lu}/u.test(rest);
}

/**
 * Cut the blocks at the chapters. `contents` is the file's own table of
 * contents placed on the blocks; `pageStarts` are the blocks that open a new
 * page file of an EPUB.
 */
function toManuscript(docs: Block[][], knownTitle: string, contents: Mark[] = []): Manuscript {
  const blocks: Block[] = [];
  const pageStarts = new Set<number>();
  for (const d of docs) { pageStarts.add(blocks.length); blocks.push(...d); }
  let bookTitle = /^(?:unknown(?: title)?|untitled(?: document)?|title|document\d*)$/i.test(knownTitle.trim()) ? '' : oneLine(knownTitle);

  const headings: Mark[] = blocks.flatMap((b, at) => (b.h ? [{ at, title: b.text, level: b.h, page: pageStarts.has(at) }] : []));
  // A lone top heading that opens the file is the book's name.
  if (headings.length && headings[0].at === 0 && headings.filter((m) => m.level <= headings[0].level).length === 1 && headings.length > 2 && !chapterNumber(headings[0].title)) {
    if (!bookTitle || plain(bookTitle) === plain(headings[0].title)) {
      bookTitle = bookTitle || headings[0].title;
      headings.shift();
      blocks[0] = { h: 0, text: '' };
    }
  }
  const count = (list: Mark[]) => new Set(list.map((m) => chapterNumber(m.title)).filter(Boolean)).size;
  for (const m of [...contents, ...headings]) m.title = headingTitle(m.title);
  const real = (list: Mark[]) => list.filter((m) => !LEFT_OUT.test(m.title) && plain(m.title) !== plain(bookTitle));
  let marks = real(contents).length >= 2 && count(headings) < count(contents) + 2 ? contents : headings;
  if (marks === contents) {
    // A flat contents list says nothing about depth, but the headings it points at may.
    const levels = marks.map((m) => blocks[m.at]?.h || blocks[m.at + 1]?.h || 0);
    if (new Set(marks.map((m) => m.level)).size === 1 && levels.every(Boolean)) marks = marks.map((m, i) => ({ ...m, level: levels[i] }));
  }
  const typed = typedHeadings(blocks, marks);
  if (typed.length) {
    const levels = marks.filter((m) => chapterNumber(m.title)).map((m) => m.level);
    marks = [...marks, ...typed.map((m) => (levels.length ? { ...m, level: levels[0] } : m))].sort((a, b) => a.at - b.at);
  }
  if (real(marks).length < 2 && docs.length > 1) {
    // Nothing says where chapters are: an EPUB usually keeps one per page file.
    const long = docs.filter((d) => d.reduce((n, b) => n + wordsIn(b.text), 0) >= 100);
    if (long.length >= 2) {
      let at = 0;
      marks = [];
      for (const d of docs) {
        const head = d.find((b) => b.h > 0) ?? (d[0]?.text.length <= 80 ? d[0] : undefined);
        if (long.includes(d)) marks.push({ at, title: head ? oneLine(head.text) : clip(oneLine(d[0].text), 60), level: 1, page: true });
        at += d.length;
      }
    }
  }

  // Text of a mark: from its heading to the next mark, without the heading itself.
  const spans = marks.map((m, i) => {
    const end = marks[i + 1]?.at ?? blocks.length;
    let from = m.at;
    let title = oneLine(m.title);
    // The heading may be spread over lines: "CHAPTER III." then "The Mail".
    let said = '';
    while (from < end) {
      const next = plain(`${said} ${blocks[from].text}`);
      if (blocks[from].text && !(next && (plain(title) === next || plain(title).startsWith(`${next} `)))) break;
      said = next;
      from++;
    }
    if (from < end && from === m.at && blocks[from].h && plain(blocks[from].text).endsWith(plain(title))) from++;
    if (from < end && blocks[from].h && isBare(title) && !chapterNumber(blocks[from].text) && !STORY.test(blocks[from].text)) {
      title = `${title.replace(/[\s.:]+$/, '')}: ${oneLine(blocks[from].text)}`;
      from++;
    }
    return { title, from, end, words: blocks.slice(from, end).reduce((n, b) => n + wordsIn(b.text), 0) };
  });
  const roles = chooseRoles(marks, spans.map((s) => s.words));
  // A part needs a chapter after it.
  for (let i = roles.length - 1; i >= 0 && roles[i] !== 'chapter'; i--) if (roles[i] === 'part') roles[i] = 'section';

  interface Piece { title: string; bare: string; part: string; body: string[]; kind: 'chapter' | 'story' | 'small' }
  const pieces: Piece[] = [];
  const skipped: string[] = [];
  const text = (from: number, to: number) => blocks.slice(from, to).map((b) => b.text).filter(Boolean);
  let waiting: string[] = [];
  let part = '';
  const lead = text(0, marks[0]?.at ?? blocks.length);
  let gone = false;
  marks.forEach((m, i) => {
    const s = spans[i];
    if (roles[i] === 'out') { skipped.push(oneLine(m.title)); gone = true; return; }
    if (roles[i] === 'part') { gone = false; part = s.title; waiting.push(s.title, ...text(s.from, s.end)); return; }
    if (roles[i] === 'chapter') {
      gone = false;
      let title = s.title;
      // A name on the next line, held by a heading of its own.
      if (isBare(title) && s.words === 0 && marks[i + 1] && roles[i + 1] === 'section') {
        title = `${title.replace(/[\s.:]+$/, '')}: ${spans[i + 1].title}`;
        spans[i + 1] = { ...spans[i + 1], title: '' };
      }
      pieces.push({ title, bare: title, part, body: [...waiting, ...text(s.from, s.end)], kind: STORY.test(m.title) ? 'story' : SMALL.test(m.title) ? 'small' : 'chapter' });
      waiting = [];
      return;
    }
    if (gone) return;
    const own = [s.title, ...text(s.from, s.end)].filter(Boolean);
    if (pieces.length && !waiting.length) pieces[pieces.length - 1].body.push(...own);
    else waiting.push(...own);
  });
  if (waiting.length && pieces.length) pieces[pieces.length - 1].body.push(...waiting);

  const size = (p: string[]) => p.reduce((n, x) => n + wordsIn(x), 0);
  if (!pieces.length) pieces.push({ title: '', bare: '', part: '', body: [...lead, ...waiting], kind: 'chapter' });
  else if (lead.length) {
    const n = size(lead);
    if (n < 40 || (n < 350 && LEGAL.test(lead.join('\n')))) { if (n >= 40) skipped.unshift(clip(oneLine(lead[0]), 40)); } else if (n < 200) pieces[0].body.unshift(...lead);
    else pieces.unshift({ title: lead[0].length <= 80 ? oneLine(lead[0]) : bookTitle || clip(oneLine(lead[0]), 60), bare: '', part: '', body: lead[0].length <= 80 ? lead.slice(1) : lead, kind: 'story' });
  }

  // Pages around the story: the title page goes, short notes join a neighbour.
  const main = pieces.filter((p) => p.kind === 'chapter' && size(p.body) >= 40).length;
  const kept: Piece[] = [];
  let carry: string[] = [];
  pieces.forEach((p, i) => {
    const n = size(p.body);
    const early = !kept.some((k) => k.kind === 'chapter') && pieces.slice(i + 1).some((x) => x.kind === 'chapter' && size(x.body) >= 40);
    if (main >= 2 && p.kind === 'chapter' && early && !chapterNumber(p.title)) {
      const own = plain(p.title) === plain(bookTitle);
      const legal = LEGAL.test(p.body.join('\n'));
      if ((own && n < (legal ? 350 : 40)) || (legal && n < 120)) { skipped.push(p.title); return; }
      if (n < 40) { carry.push(p.title, ...p.body.filter((x) => plain(x) !== plain(p.title))); return; }
    }
    if (!n) { if (p.title) skipped.push(p.title); return; }
    if (main >= 2 && p.kind === 'small' && n < 200) {
      if (early || !kept.length) carry.push(p.title, ...p.body);
      else kept[kept.length - 1].body.push(p.title, ...p.body);
      return;
    }
    kept.push({ ...p, body: [...carry, ...p.body] });
    carry = [];
  });
  if (carry.length && kept.length) kept[kept.length - 1].body.push(...carry);

  // "I" reads as "Chapter 1"; numbers that start again carry their part's name.
  for (const p of kept) if (/^(?:\d{1,3}|[ivxlc]+)[.:)]?$/i.test(p.title)) p.title = `Chapter ${numberOf(p.title.replace(/[.:)]$/, ''))}`;
  const uses = new Map<string, number>();
  for (const p of kept) uses.set(plain(p.title), (uses.get(plain(p.title)) || 0) + 1);
  const chapters = kept.map((p) => {
    const body = p.body.join('\n\n');
    const title = p.part && (uses.get(plain(p.title)) || 0) > 1 ? `${p.part.replace(/[\s.:]+$/, '')}: ${p.title}` : p.title;
    return { title: clip(title || bookTitle || oneLine(p.body[0] || ''), 150), body, words: wordsIn(body) };
  });
  return {
    title: bookTitle,
    text: chapters.map((c) => (chapters.length > 1 ? `${c.title}\n\n${c.body}` : c.body)).join('\n\n'),
    chapters,
    skipped: [...new Set(skipped.filter(Boolean))],
  };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s);

/* ── Text helpers ─────────────────────────────────────────────────────── */

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', mdash: '—', ndash: '–', hellip: '…',
  lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', copy: '©',
  reg: '®', trade: '™', middot: '·', bull: '•', deg: '°', times: '×', thinsp: ' ', ensp: ' ', emsp: ' ', zwnj: '', zwj: '',
};

function decodeEntities(s: string): string {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m;
  });
}

const stripTags = (s: string) => s.replace(/<[^>]*>/g, '');
const squash = (s: string) => s.replace(/[ \t\r\f\v\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? '');
  return out;
}

function utf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    try { return new TextDecoder('utf-8').decode(bytes); } catch { /* decode by hand below */ }
  }
  let out = '';
  const chunk: number[] = [];
  let i = 0;
  while (i < bytes.length) {
    const c = bytes[i++];
    let cp: number;
    if (c < 0x80) cp = c;
    else if (c >= 0xc0 && c < 0xe0) { cp = ((c & 0x1f) << 6) | (bytes[i] & 0x3f); i += 1; }
    else if (c >= 0xe0 && c < 0xf0) { cp = ((c & 0x0f) << 12) | ((bytes[i] & 0x3f) << 6) | (bytes[i + 1] & 0x3f); i += 2; }
    else if (c >= 0xf0 && c < 0xf8) { cp = ((c & 0x07) << 18) | ((bytes[i] & 0x3f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f); i += 3; }
    else cp = 0xfffd;
    if (cp > 0xffff) { cp -= 0x10000; chunk.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)); } else chunk.push(cp);
    if (chunk.length >= 8192) { out += String.fromCharCode(...chunk); chunk.length = 0; }
  }
  if (chunk.length) out += String.fromCharCode(...chunk);
  return out.charCodeAt(0) === 0xfeff ? out.slice(1) : out;
}

/* ── ZIP ──────────────────────────────────────────────────────────────── */

type ZipFiles = Map<string, () => Uint8Array>;

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

function unzip(buf: Uint8Array): ZipFiles {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) { end = i; break; }
  }
  if (end < 0) throw new Error('manuscript: not a zip file');
  const count = u16(buf, end + 10);
  let p = u32(buf, end + 16);
  const files: ZipFiles = new Map();
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (u32(buf, p) !== 0x02014b50) break;
    const method = u16(buf, p + 10);
    const compSize = u32(buf, p + 20);
    const size = u32(buf, p + 24);
    const nameLen = u16(buf, p + 28);
    const local = u32(buf, p + 42);
    const name = utf8(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + u16(buf, p + 30) + u16(buf, p + 32);
    files.set(name, () => {
      if (u32(buf, local) !== 0x04034b50) throw new Error('manuscript: bad zip entry');
      const start = local + 30 + u16(buf, local + 26) + u16(buf, local + 28);
      const data = buf.subarray(start, start + compSize);
      if (method === 0) return data;
      if (method === 8) return inflateRaw(data, Math.min(size, 256 * 1024 * 1024));
      throw new Error('manuscript: unsupported zip method');
    });
  }
  return files;
}

function zipEntry(files: ZipFiles, path: string): (() => Uint8Array) | null {
  const hit = files.get(path);
  if (hit) return hit;
  const low = path.toLowerCase();
  for (const [k, v] of files) if (k.toLowerCase() === low) return v;
  return null;
}

function zipText(files: ZipFiles, path: string): string | null {
  const e = zipEntry(files, path);
  return e ? utf8(e()) : null;
}

/* ── Inflate (RFC 1951) ───────────────────────────────────────────────── */

interface Huff { counts: Uint16Array; symbols: Uint16Array }

function huff(lengths: ArrayLike<number>): Huff {
  const n = lengths.length;
  const counts = new Uint16Array(16);
  const offs = new Uint16Array(16);
  const symbols = new Uint16Array(n);
  for (let i = 0; i < n; i++) counts[lengths[i]]++;
  counts[0] = 0;
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
  for (let i = 0; i < n; i++) if (lengths[i]) symbols[offs[lengths[i]]++] = i;
  return { counts, symbols };
}

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const FIXED_LIT = huff(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
const FIXED_DIST = huff(Array.from({ length: 30 }, () => 5));

function inflateRaw(src: Uint8Array, sizeHint: number): Uint8Array {
  let out = new Uint8Array(Math.max(1024, sizeHint || src.length * 4));
  let op = 0;
  let pos = 0;
  let bitBuf = 0;
  let bitCnt = 0;
  const grow = (need: number) => {
    if (op + need <= out.length) return;
    let len = out.length * 2;
    while (len < op + need) len *= 2;
    const next = new Uint8Array(len);
    next.set(out.subarray(0, op));
    out = next;
  };
  const bits = (n: number): number => {
    while (bitCnt < n) {
      if (pos >= src.length) throw new Error('inflate: unexpected end');
      bitBuf |= src[pos++] << bitCnt;
      bitCnt += 8;
    }
    const v = bitBuf & ((1 << n) - 1);
    bitBuf >>>= n;
    bitCnt -= n;
    return v;
  };
  const decode = (h: Huff): number => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= bits(1);
      const count = h.counts[len];
      if (code - first < count) return h.symbols[index + code - first];
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new Error('inflate: bad code');
  };

  let last = 0;
  while (!last) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0;
      bitCnt = 0;
      if (pos + 4 > src.length) throw new Error('inflate: unexpected end');
      const len = u16(src, pos);
      pos += 4;
      if (pos + len > src.length) throw new Error('inflate: unexpected end');
      grow(len);
      out.set(src.subarray(pos, pos + len), op);
      op += len;
      pos += len;
      continue;
    }
    let lit = FIXED_LIT;
    let dist = FIXED_DIST;
    if (type === 2) {
      const nLit = bits(5) + 257;
      const nDist = bits(5) + 1;
      const nCode = bits(4) + 4;
      const codeLens = new Uint8Array(19);
      for (let i = 0; i < nCode; i++) codeLens[CODE_ORDER[i]] = bits(3);
      const codeHuff = huff(codeLens);
      const lens = new Uint8Array(nLit + nDist);
      for (let i = 0; i < nLit + nDist;) {
        const sym = decode(codeHuff);
        if (sym < 16) { lens[i++] = sym; continue; }
        let rep: number;
        let val = 0;
        if (sym === 16) {
          if (!i) throw new Error('inflate: bad lengths');
          val = lens[i - 1];
          rep = 3 + bits(2);
        } else if (sym === 17) rep = 3 + bits(3);
        else rep = 11 + bits(7);
        if (i + rep > nLit + nDist) throw new Error('inflate: bad lengths');
        while (rep--) lens[i++] = val;
      }
      lit = huff(lens.subarray(0, nLit));
      dist = huff(lens.subarray(nLit));
    } else if (type !== 1) {
      throw new Error('inflate: bad block');
    }
    for (;;) {
      const sym = decode(lit);
      if (sym < 256) {
        grow(1);
        out[op++] = sym;
      } else if (sym === 256) {
        break;
      } else {
        const s = sym - 257;
        if (s >= 29) throw new Error('inflate: bad length');
        const len = LEN_BASE[s] + bits(LEN_EXTRA[s]);
        const ds = decode(dist);
        if (ds >= 30) throw new Error('inflate: bad distance');
        const d = DIST_BASE[ds] + bits(DIST_EXTRA[ds]);
        if (d > op) throw new Error('inflate: bad distance');
        grow(len);
        for (let i = 0; i < len; i++, op++) out[op] = out[op - d];
      }
    }
  }
  return out.subarray(0, op);
}

/* ── EPUB ─────────────────────────────────────────────────────────────── */

function resolvePath(base: string, href: string): string {
  let h = href.split('#')[0];
  try { h = decodeURIComponent(h); } catch { /* keep as written */ }
  const parts = (h.startsWith('/') ? h.slice(1) : base + h).split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

const BLOCK_TAGS = /<\/?(?:p|div|section|article|aside|header|footer|nav|main|blockquote|li|ul|ol|dl|dt|dd|tr|table|thead|tbody|tfoot|figure|figcaption|pre|hr|body|center|address)\b[^>]*>/gi;

function htmlBlocks(html: string, targets?: Set<string>): Block[] {
  let s = html
    .replace(/<head[\s>][\s\S]*?<\/head>/i, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|svg|math|template)\b[^>]*\/>/gi, ' ')
    .replace(/<(script|style|svg|math|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/\s+/g, ' ');
  // Keep the places a contents list points at.
  if (targets?.size) {
    s = s.replace(/<[a-z][^>]*?\s(?:id|name)\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi, (tag, a?: string, b?: string) => {
      const id = decodeEntities(a ?? b ?? '');
      return targets.has(id) ? `\uE002${encodeURIComponent(id)}\uE003${tag}` : tag;
    });
  }
  s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, (_m, l: string, inner: string) => {
    const read = (x: string) => stripTags(x.replace(/<br\b[^>]*>/gi, ' ')).replace(/\s+/g, ' ').trim();
    const ids = inner.match(/\uE002[^\uE003]*\uE003/g)?.join('') || '';
    const t = read(inner.replace(/\uE002[^\uE003]*\uE003/g, '')) || decodeEntities(/<img\b[^>]*\salt\s*=\s*["']([^"']+)["']/i.exec(inner)?.[1] || '');
    return t ? `${ids}\n\n\uE001${l}${t}\n\n` : `${ids}\n\n`;
  });
  s = s.replace(/(<p\b[^>]*>\s*)(<(b|strong)\b[^>]*>(?:(?!<\/\3>).){1,200}<\/\3>\s*<\/p>)/gi, '$1\uE004$2');
  s = decodeEntities(stripTags(s.replace(/<br\b[^>]*>/gi, '\n').replace(BLOCK_TAGS, '\n\n')));
  const blocks: Block[] = [];
  let ids: string[] = [];
  const strong = /\uE004/g;
  for (const chunk of s.split(/\n[ \t\u00a0]*\n/)) {
    const t = squash(chunk.replace(/\uE002([^\uE003]*)\uE003/g, (_m, id: string) => { ids.push(decodeURIComponent(id)); return ''; }));
    if (!t) continue;
    const b: Block = t.charCodeAt(0) === 0xE001 ? { h: Number(t[1]), text: oneLine(t.slice(2).replace(strong, '')) } : { h: 0, text: t.replace(strong, '') };
    if (!b.h && t.charCodeAt(0) === 0xE004) b.bold = true;
    if (ids.length) { b.ids = ids; ids = []; }
    blocks.push(b);
  }
  return blocks;
}

interface Entry { title: string; depth: number; path: string; id: string }

/** The table of contents: the EPUB 3 nav page, or the older toc.ncx. */
function epubContents(files: ZipFiles, items: Iterable<{ path: string; type: string; props: string }>): Entry[] {
  const list = [...items];
  const read = (path: string, source: string, open: RegExp, close: RegExp, step: RegExp, entry: (chunk: string) => { title: string; href: string } | null) => {
    const base = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
    const out: Entry[] = [];
    let depth = 0;
    for (const chunk of source.match(step) || []) {
      if (open.test(chunk)) depth++;
      else if (close.test(chunk)) depth--;
      const e = entry(chunk);
      if (!e?.title) continue;
      let id = e.href.split('#')[1] || '';
      try { id = decodeURIComponent(id); } catch { /* keep as written */ }
      out.push({ title: e.title, depth: Math.max(1, depth), path: e.href ? resolvePath(base, e.href) : '', id });
    }
    return out;
  };
  const clean = (x: string) => oneLine(squash(decodeEntities(stripTags(x.replace(/<br\b[^>]*>/gi, ' ')))));
  const nav = list.find((i) => /\bnav\b/.test(i.props));
  const navHtml = nav && zipText(files, nav.path);
  if (nav && navHtml) {
    const navs = navHtml.replace(/\s+/g, ' ').match(/<nav\b[\s\S]*?<\/nav>/gi) || [];
    const toc = navs.find((n) => /^<nav\b[^>]*(?:epub:type|role)\s*=\s*["'][^"']*toc/i.test(n)) || navs[0] || '';
    // Parts can be plain text with no link of their own.
    const found = read(nav.path, toc, /^<ol/i, /^<\/ol/i, /<ol\b[^>]*>|<\/ol>|<a\b[\s\S]*?<\/a>|<span\b[\s\S]*?<\/span>/gi, (c) =>
      /^<(?:a|span)/i.test(c) ? { title: clean(c), href: /^<a/i.test(c) ? attrs(c.slice(0, c.indexOf('>') + 1)).href || '' : '' } : null);
    if (found.length) return found;
  }
  const ncx = list.find((i) => /ncx/.test(i.type) || /\.ncx$/i.test(i.path));
  const ncxText = ncx && zipText(files, ncx.path);
  if (!ncx || !ncxText) return [];
  const map = /<(?:\w+:)?navMap\b[\s\S]*?<\/(?:\w+:)?navMap>/i.exec(ncxText.replace(/\s+/g, ' '))?.[0].replace(/<(\/?)\w+:/g, '<$1') || '';
  let label = '';
  return read(ncx.path, map, /^<navPoint/i, /^<\/navPoint/i, /<navPoint\b[^>]*>|<\/navPoint>|<navLabel\b[\s\S]*?<\/navLabel>|<content\b[^>]*>/gi, (c) => {
    if (/^<navLabel/i.test(c)) label = clean(c);
    return /^<content/i.test(c) ? { title: label, href: attrs(c).src || '' } : null;
  });
}

/** A page that is little more than links is a contents list. */
function isLinkPage(html: string): boolean {
  const body = html.replace(/<head[\s>][\s\S]*?<\/head>/i, ' ');
  const links: string[] = body.match(/<a\b[^>]*\shref\s*=[\s\S]*?<\/a>/gi) || [];
  const size = (x: string) => stripTags(x).replace(/\s+/g, '').length;
  return links.length >= 4 && links.reduce((n, a) => n + size(a), 0) >= size(body) * 0.7;
}

function epubText(files: ZipFiles): Manuscript {
  const container = zipText(files, 'META-INF/container.xml') || '';
  let opfPath = /full-path\s*=\s*["']([^"']+)["']/i.exec(container)?.[1] || '';
  if (!opfPath) for (const k of files.keys()) if (/\.opf$/i.test(k)) { opfPath = k; break; }
  const opf = opfPath ? zipText(files, opfPath) : null;
  if (!opf) throw new Error('manuscript: no epub package');
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const title = squash(decodeEntities(stripTags(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opf)?.[1] || '')));
  const items = new Map<string, { path: string; type: string; props: string }>();
  for (const tag of opf.match(/<(?:\w+:)?item\b[^>]*>/gi) || []) {
    const a = attrs(tag);
    if (a.id && a.href) items.set(a.id, { path: resolvePath(base, a.href), type: (a['media-type'] || '').toLowerCase(), props: a.properties || '' });
  }
  const entries = epubContents(files, items.values());
  const targets = new Map<string, Set<string>>();
  for (const e of entries) if (e.id) targets.set(e.path, (targets.get(e.path) || new Set()).add(e.id));

  const docs: Block[][] = [];
  const starts = new Map<string, number>();
  const spots = new Map<string, number>();
  let at = 0;
  for (const tag of opf.match(/<(?:\w+:)?itemref\b[^>]*>/gi) || []) {
    const a = attrs(tag);
    if (a.linear === 'no') continue;
    const item = items.get(a.idref || '');
    if (!item || starts.has(item.path) || /\bnav\b/.test(item.props) || !/html/.test(item.type)) continue;
    const html = zipText(files, item.path);
    if (!html) continue;
    starts.set(item.path, at);
    if (isLinkPage(html)) continue;
    const blocks = htmlBlocks(html, targets.get(item.path));
    blocks.forEach((b, i) => b.ids?.forEach((id) => spots.set(`${item.path}#${id}`, at + i)));
    if (blocks.length) docs.push(blocks);
    at += blocks.length;
  }
  // Reading order decides, whatever order the contents list has.
  const marks: Mark[] = [];
  let missing = 0;
  entries.forEach((e, i) => {
    const next = entries[i + 1];
    // A part with no page of its own sits where its first chapter starts.
    const link = e.path ? e : next && next.depth > e.depth ? next : null;
    const start = link ? starts.get(link.path) : undefined;
    if (!link || start === undefined) { missing++; return; }
    const spot = link.id ? spots.get(`${link.path}#${link.id}`) : undefined;
    marks.push({ at: spot ?? start, title: e.title, level: e.depth, page: spot === undefined || spot === start });
  });
  const inOrder = marks.map((m, i) => ({ m, i })).sort((x, y) => x.m.at - y.m.at || x.i - y.i).map((x) => x.m).filter((m) => m.at < at);
  return toManuscript(docs, title, missing > entries.length / 2 ? [] : inOrder);
}

/* ── DOCX ─────────────────────────────────────────────────────────────── */

function docxText(files: ZipFiles): Manuscript {
  const doc = zipText(files, 'word/document.xml');
  if (!doc) throw new Error('manuscript: no docx body');
  /** styleId to heading level; 0 is the Title style, -2 a contents line. */
  const levels = new Map<string, number>();
  const parents = new Map<string, string>();
  const styles = zipText(files, 'word/styles.xml') || '';
  for (const s of styles.match(/<w:style\b[\s\S]*?<\/w:style>/g) || []) {
    const id = /w:styleId="([^"]*)"/.exec(s)?.[1];
    if (!id) continue;
    const name = (/<w:name\s+w:val="([^"]*)"/.exec(s)?.[1] || '').toLowerCase();
    const outline = /<w:outlineLvl\s+w:val="(\d)"/.exec(s)?.[1];
    const named = /^heading\s*([1-6])$/.exec(name);
    const parent = /<w:basedOn\s+w:val="([^"]*)"/.exec(s)?.[1];
    if (parent) parents.set(id, parent);
    if (name === 'title') levels.set(id, 0);
    else if (/^(?:toc|contents) ?(?:\d|heading)/.test(name)) levels.set(id, -2);
    else if (outline !== undefined && Number(outline) < 6) levels.set(id, Number(outline) + 1);
    else if (named) levels.set(id, Number(named[1]));
  }
  // "Chapter title" made from Heading 1 is a heading too.
  const levelOf = (id: string): number | undefined => {
    let at: string | undefined = id;
    for (let hops = 0; at && hops < 10; hops++) {
      const l = levels.get(at);
      if (l !== undefined) return l;
      at = parents.get(at);
    }
    return undefined;
  };
  let title = squash(decodeEntities(stripTags(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i.exec(zipText(files, 'docProps/core.xml') || '')?.[1] || '')));
  const body = doc
    .replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/g, '')
    .replace(/<w:del\b[\s\S]*?<\/w:del>/g, '')
    .replace(/<w:instrText\b[\s\S]*?<\/w:instrText>/g, '')
    .replace(/<w:p\b[^>]*\/>/g, '');
  const blocks: Block[] = [];
  const titles: number[] = [];
  for (const p of body.match(/<w:p\b[\s\S]*?<\/w:p>/g) || []) {
    const style = /<w:pStyle\s+w:val="([^"]*)"/.exec(p)?.[1];
    const outline = /<w:pPr\b[\s\S]*?<w:outlineLvl\s+w:val="(\d)"[\s\S]*?<\/w:pPr>/.exec(p)?.[1];
    let level = style !== undefined ? levelOf(style) ?? -1 : -1;
    if (level === -2) continue;
    if (level < 0 && outline !== undefined && Number(outline) < 6) level = Number(outline) + 1;
    let text = '';
    const run = p.replace(/<w:pPr\b[\s\S]*?<\/w:pPr>/, '');
    const re = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr|noBreakHyphen)\b[^>]*\/>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(run))) {
      if (m[1] !== undefined) text += m[1];
      else text += m[2] === 'tab' ? ' ' : m[2] === 'noBreakHyphen' ? '-' : '\n';
    }
    text = squash(decodeEntities(text));
    if (!text) continue;
    const runs = (run.match(/<w:r\b[\s\S]*?<\/w:r>/g) || []).filter((r) => /<w:t(?:\s[^>]*)?>[^<]*\S/.test(r));
    const bold = runs.length > 0 && runs.every((r) => /<w:b(?:\s+w:val="(?:1|true|on)")?\s*\/>/.test(r));
    if (level === 0) titles.push(blocks.length);
    blocks.push(level > 0 ? { h: level, text: oneLine(text) } : { h: 0, text, ...(bold ? { bold } : {}) });
  }
  // The Title style names the book, unless the writer used it for every chapter.
  if (titles.length >= 3) for (const i of titles) blocks[i] = { h: 1, text: oneLine(blocks[i].text) };
  else if (titles.length) {
    title = title || oneLine(blocks[titles[0]].text);
    return toManuscript([blocks.filter((_, i) => !titles.includes(i))], title);
  }
  return toManuscript([blocks], title);
}

/* ── Markdown ─────────────────────────────────────────────────────────── */

function inline(s: string): string {
  return decodeEntities(
    s
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/!\[[^\]]*\]\[[^\]]*\]/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
      .replace(/<(https?:[^>\s]+)>/g, '$1')
      .replace(/<\/?[a-zA-Z][^>]*>/g, '')
      .replace(/`+([^`]+)`+/g, '$1')
      .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '$2')
      .replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?![\w*])/g, '$1$2')
      .replace(/(^|[^\w_])_(?=\S)([^_\n]*?\S)_(?![\w_])/g, '$1$2')
      .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '$1')
      .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, '$1'),
  );
}

function markdownText(source: string): Manuscript {
  let s = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let title = '';
  const front = /^---\n([\s\S]*?)\n(?:---|\.\.\.)\n/.exec(s);
  if (front) {
    title = /^title:\s*["']?(.*?)["']?\s*$/m.exec(front[1])?.[1] || '';
    s = s.slice(front[0].length);
  }
  const blocks: Block[] = [];
  let para: string[] = [];
  let bold = false;
  let fence = '';
  const flush = () => {
    const t = squash(para.join('\n'));
    if (t) blocks.push({ h: 0, text: t, ...(bold && para.length === 1 ? { bold } : {}) });
    para = [];
  };
  for (const raw of s.split('\n')) {
    if (fence) {
      if (raw.trim().startsWith(fence)) { fence = ''; flush(); } else para.push(raw);
      continue;
    }
    const fenceOpen = /^\s{0,3}(```|~~~)/.exec(raw);
    if (fenceOpen) { flush(); fence = fenceOpen[1]; continue; }
    const line = raw.replace(/^(\s{0,3}>\s?)+/, '');
    if (!line.trim()) { flush(); continue; }
    const atx = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(line);
    if (atx) {
      flush();
      const t = oneLine(inline(atx[2]));
      if (t) blocks.push({ h: atx[1].length, text: t });
      continue;
    }
    const setext = /^\s{0,3}(=+|-+)\s*$/.exec(line);
    if (setext && para.length) {
      const t = oneLine(para.join(' '));
      para = [];
      if (t) blocks.push({ h: setext[1][0] === '=' ? 1 : 2, text: t });
      continue;
    }
    if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) { flush(); continue; }
    if (/^\s{0,3}\[[^\]]+\]:\s*\S+/.test(line)) continue;
    if (/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line)) continue;
    bold = /^\s*(\*\*|__)(?:(?!\1).)+\1\s*$/.test(line);
    para.push(inline(line.replace(/^(\s*)[-*+]\s+(?:\[[ xX]\]\s+)?/, '$1• ')));
  }
  flush();
  return toManuscript([blocks], inline(title).trim());
}
