/**
 * Turns an EPUB, DOCX or Markdown manuscript into the plain text the Books
 * importer splits into chapters: a "# Title" line starts each chapter and a
 * blank line separates paragraphs. Runs on the device with no libraries: a
 * small ZIP reader and inflater for EPUB and DOCX, and a few rules for
 * Markdown. Markup is stripped to text; nothing here is ever rendered as HTML.
 *
 * The same file lives in riftn-web (src/lib) and riftn-mobile (libs); keep
 * them in step.
 */

export type ManuscriptKind = 'epub' | 'docx' | 'md' | 'txt';

export interface Manuscript {
  /** The book title found in the file, or ''. */
  title: string;
  text: string;
}

/** A paragraph (h = 0) or a heading (h = 1 to 6). */
interface Block { h: number; text: string }

export function manuscriptKind(name: string): ManuscriptKind | null {
  const m = /\.(epub|docx|md|markdown|txt)$/i.exec(name.trim());
  if (!m) return null;
  const ext = m[1].toLowerCase();
  return ext === 'markdown' ? 'md' : (ext as ManuscriptKind);
}

/** EPUB or DOCX bytes to chapter text. Throws when the file can't be read. */
export function manuscriptFromBytes(kind: 'epub' | 'docx', bytes: Uint8Array): Manuscript {
  const files = unzip(bytes);
  const out = kind === 'epub' ? epubText(files) : docxText(files);
  if (!out.text.trim()) throw new Error('manuscript: no text');
  return out;
}

/** Markdown source to chapter text. */
export function manuscriptFromMarkdown(source: string): Manuscript {
  const out = markdownText(source);
  if (!out.text.trim()) throw new Error('manuscript: no text');
  return out;
}

/** A .txt name for the converted text: the book title, or the original name. */
export function manuscriptTextName(title: string, original: string): string {
  const base = (title || original.replace(/\.[^.]+$/, '')).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return `${base || 'book'}.txt`;
}

/* ── Chapters from blocks ─────────────────────────────────────────────── */

const wordCount = (blocks: Block[]) => blocks.reduce((n, b) => n + (b.text.match(/\S+/g)?.length || 0), 0);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s);
const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();

/**
 * The most common repeated heading level becomes "# " chapter lines. With no
 * repeated heading, each part of the file long enough to be a chapter (an
 * EPUB is usually one chapter per part) starts one. A lone top heading above
 * the chapters is the book title.
 */
function toManuscript(docs: Block[][], knownTitle: string): Manuscript {
  const all = docs.flat().filter((b) => b.text);
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const b of all) if (b.h) counts[b.h]++;
  let level = 0;
  for (let l = 1; l <= 6; l++) if (counts[l] >= 2) { level = l; break; }
  const out: string[] = [];
  let title = knownTitle;
  if (level) {
    let start = 0;
    const lead = all[0];
    if (lead && lead.h && lead.h < level && (!knownTitle || lead.text.toLowerCase() === knownTitle.toLowerCase())) {
      title = title || oneLine(lead.text);
      start = 1;
    }
    for (let i = start; i < all.length; i++) {
      const b = all[i];
      out.push(b.h === level ? `# ${oneLine(b.text)}` : b.text);
    }
  } else {
    const parts = docs.map((d) => d.filter((b) => b.text)).filter((d) => d.length);
    const long = parts.filter((d) => wordCount(d) >= 100);
    for (const d of parts) {
      if (long.length >= 2 && long.includes(d)) {
        const head = d.find((b) => b.h > 0) ?? (d[0].text.length <= 80 ? d[0] : null);
        out.push(`# ${oneLine(head ? head.text : clip(d[0].text, 60))}`);
        for (const b of d) if (b !== head) out.push(b.text);
      } else {
        for (const b of d) out.push(b.text);
      }
    }
  }
  return { title: oneLine(title), text: out.filter(Boolean).join('\n\n') };
}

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

function htmlBlocks(html: string): Block[] {
  let s = html
    .replace(/<head[\s>][\s\S]*?<\/head>/i, ' ')
    .replace(/<(script|style|svg|math|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\s+/g, ' ');
  s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, (_m, l: string, inner: string) => {
    const t = stripTags(inner.replace(/<br\b[^>]*>/gi, ' ')).replace(/\s+/g, ' ').trim();
    return t ? `\n\n\u0001${l}${t}\n\n` : '\n\n';
  });
  s = decodeEntities(stripTags(s.replace(/<br\b[^>]*>/gi, '\n').replace(BLOCK_TAGS, '\n\n')));
  const blocks: Block[] = [];
  for (const chunk of s.split(/\n[ \t\u00a0]*\n/)) {
    const t = squash(chunk);
    if (!t) continue;
    if (t.charCodeAt(0) === 1) blocks.push({ h: Number(t[1]), text: oneLine(t.slice(2)) });
    else blocks.push({ h: 0, text: t });
  }
  return blocks;
}

function epubText(files: ZipFiles): Manuscript {
  const container = zipText(files, 'META-INF/container.xml') || '';
  let opfPath = /full-path\s*=\s*["']([^"']+)["']/i.exec(container)?.[1] || '';
  if (!opfPath) for (const k of files.keys()) if (/\.opf$/i.test(k)) { opfPath = k; break; }
  const opf = opfPath ? zipText(files, opfPath) : null;
  if (!opf) throw new Error('manuscript: no epub package');
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const title = squash(decodeEntities(stripTags(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opf)?.[1] || '')));
  const items = new Map<string, { href: string; type: string; props: string }>();
  for (const tag of opf.match(/<item\b[^>]*>/gi) || []) {
    const a = attrs(tag);
    if (a.id && a.href) items.set(a.id, { href: a.href, type: (a['media-type'] || '').toLowerCase(), props: a.properties || '' });
  }
  const docs: Block[][] = [];
  for (const tag of opf.match(/<itemref\b[^>]*>/gi) || []) {
    const a = attrs(tag);
    if (a.linear === 'no') continue;
    const item = items.get(a.idref || '');
    if (!item || /\bnav\b/.test(item.props) || !/html/.test(item.type)) continue;
    const html = zipText(files, resolvePath(base, item.href));
    if (!html) continue;
    const blocks = htmlBlocks(html);
    if (blocks.length) docs.push(blocks);
  }
  return toManuscript(docs, title);
}

/* ── DOCX ─────────────────────────────────────────────────────────────── */

function docxText(files: ZipFiles): Manuscript {
  const doc = zipText(files, 'word/document.xml');
  if (!doc) throw new Error('manuscript: no docx body');
  /** styleId to heading level; 0 is the Title style. */
  const levels = new Map<string, number>();
  const styles = zipText(files, 'word/styles.xml') || '';
  for (const s of styles.match(/<w:style\b[\s\S]*?<\/w:style>/g) || []) {
    const id = /w:styleId="([^"]*)"/.exec(s)?.[1];
    if (!id) continue;
    const name = (/<w:name\s+w:val="([^"]*)"/.exec(s)?.[1] || '').toLowerCase();
    const outline = /<w:outlineLvl\s+w:val="(\d)"/.exec(s)?.[1];
    const named = /^heading\s*([1-6])$/.exec(name);
    if (name === 'title') levels.set(id, 0);
    else if (outline !== undefined && Number(outline) < 6) levels.set(id, Number(outline) + 1);
    else if (named) levels.set(id, Number(named[1]));
  }
  let title = squash(decodeEntities(stripTags(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i.exec(zipText(files, 'docProps/core.xml') || '')?.[1] || '')));
  const body = doc
    .replace(/<w:del\b[\s\S]*?<\/w:del>/g, '')
    .replace(/<w:instrText\b[\s\S]*?<\/w:instrText>/g, '')
    .replace(/<w:p\b[^>]*\/>/g, '');
  const blocks: Block[] = [];
  for (const p of body.match(/<w:p\b[\s\S]*?<\/w:p>/g) || []) {
    const style = /<w:pStyle\s+w:val="([^"]*)"/.exec(p)?.[1];
    const outline = /<w:pPr\b[\s\S]*?<w:outlineLvl\s+w:val="(\d)"[\s\S]*?<\/w:pPr>/.exec(p)?.[1];
    let level = style !== undefined && levels.has(style) ? (levels.get(style) as number) : -1;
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
    if (level === 0) { if (!title) title = oneLine(text); continue; }
    blocks.push(level > 0 ? { h: level, text: oneLine(text) } : { h: 0, text });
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
  let fence = '';
  const flush = () => {
    const t = squash(para.join('\n'));
    if (t) blocks.push({ h: 0, text: t });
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
    para.push(inline(line.replace(/^(\s*)[-*+]\s+(?:\[[ xX]\]\s+)?/, '$1• ')));
  }
  flush();
  return toManuscript([blocks], inline(title).trim());
}
