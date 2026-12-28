/**
 * Splits plain manuscript text into chapters on the device, so pasting text
 * and finding chapters still works when the import service cannot be reached.
 * Headings are Markdown "#" lines, or lines such as "Chapter 3", "Part II",
 * "Prologue" and "Epilogue". With no headings, long text is cut at paragraph
 * breaks into parts of about CHUNK_WORDS words. Same rules as the web copy.
 */
export interface LocalChapter { title: string; body: string; words: number }
export interface LocalSplit { title: string; chapters: LocalChapter[]; words: number; images: number }

const CHUNK_WORDS = 4000;
const HEADING = /^(?:#{1,3}\s+(.+)|((?:(?:chapter|chap\.|part|book)\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b|(?:prologue|epilogue|interlude|afterword|foreword|introduction)(?=$|[\s:.\-–—]))[^\n]{0,80}))$/i;

const CHAPTER = /^(?:chapter|chap\.)\s+/i;

function heading(trimmed: string) {
  return trimmed.length <= 120 ? HEADING.exec(trimmed) : null;
}

function isInternalLine(title: string, currentTitle: string) {
  if (!CHAPTER.test(title)) return false;
  if (title.toLowerCase() === currentTitle.toLowerCase()) return true;
  // A decimal reference within its parent chapter stays in the body.
  const reference = /^(?:chapter|chap\.)\s+(\d+)\.\d/i.exec(title);
  return !!reference && reference[1] === /^(?:chapter|chap\.)\s+(\d+)\b/i.exec(currentTitle)?.[1];
}

// Only treat a leading list as contents when its first heading reappears.
function contentsEnd(lines: string[]) {
  const start = lines.findIndex(line => line.trim().length > 0);
  if (start < 0 || !/^(?:#{1,3}\s+)?(?:table of )?contents:?$/i.test(lines[start].trim())) return 0;
  let first = '';
  let entries = 0;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || /^\d+$/.test(line)) continue;
    const match = heading(line);
    if (!match) break;
    const title = (match[1] || match[2]).replace(/(?:\.{2,}|\t)\s*\d+$/, '').trim().toLowerCase();
    if (title === first) return entries >= 2 ? i : 0;
    if (!entries) first = title;
    entries++;
  }
  return 0;
}

const countWords = (text: string) => (text.match(/\S+/g) || []).length;

const shortTitle = (text: string) => {
  const line = text.trim().split(/\n/)[0].replace(/\s+/g, ' ');
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}...` : line;
};

export function splitManuscriptText(raw: string, fallbackTitle = ''): LocalSplit {
  const text = raw.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
  const lines = text.split('\n');
  const sections: { title: string; lines: string[] }[] = [];
  let current: { title: string; lines: string[] } | null = null;
  const start = contentsEnd(lines);
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const match = heading(trimmed);
    if (match) {
      const title = (match[1] || match[2] || '').trim();
      // Keep repeated plain running heads as text within the current chapter.
      if (current && match[2] && isInternalLine(title, current.title)) {
        current.lines.push(line);
        continue;
      }
      current = { title, lines: i === start ? lines.slice(0, start) : [] };
      sections.push(current);
      continue;
    }
    if (!current) {
      if (!trimmed && !sections.length) continue;
      current = { title: '', lines: [] };
      sections.push(current);
    }
    current.lines.push(line);
  }
  let chapters: LocalChapter[] = sections
    .map((s) => ({ title: s.title, body: s.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() }))
    .filter((s) => s.body)
    .map((s) => ({ title: s.title || shortTitle(s.body), body: s.body, words: countWords(s.body) }));

  if (chapters.length === 1 && !sections.some((s) => s.title) && chapters[0].words > CHUNK_WORDS * 1.5) {
    const paragraphs = chapters[0].body.split(/\n\s*\n/);
    const parts: LocalChapter[] = [];
    let buffer: string[] = [];
    let words = 0;
    const flush = () => {
      if (!buffer.length) return;
      const body = buffer.join('\n\n').trim();
      parts.push({ title: shortTitle(body), body, words });
      buffer = []; words = 0;
    };
    for (const paragraph of paragraphs) {
      buffer.push(paragraph);
      words += countWords(paragraph);
      if (words >= CHUNK_WORDS) flush();
    }
    flush();
    chapters = parts;
  }
  return { title: fallbackTitle, chapters, words: chapters.reduce((n, c) => n + c.words, 0), images: 0 };
}

/** Keep all extracted text together, including headings and contents pages. */
export function singleChapterManuscript(body: string, title = ''): LocalSplit {
  const words = countWords(body);
  const chapters = words ? [{ title: title || shortTitle(body), body, words }] : [];
  return { title, chapters, words, images: 0 };
}
