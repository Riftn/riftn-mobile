import { manuscriptFromBytes, manuscriptFromMarkdown } from '../../libs/manuscript-text';

/** A plain, uncompressed zip, enough to stand in for an EPUB or DOCX. */
function zip(files: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  let parts: number[] = [];
  const dir: number[] = [];
  const n = (v: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (v >>> (8 * i)) & 255);
  for (const [name, text] of Object.entries(files)) {
    const nm = [...enc.encode(name)];
    const data = [...enc.encode(text)];
    const meta = [...n(20, 2), ...n(0x800, 2), ...n(0, 2), ...n(0, 4), ...n(0, 4), ...n(data.length, 4), ...n(data.length, 4), ...n(nm.length, 2), ...n(0, 2)];
    dir.push(0x50, 0x4b, 1, 2, ...n(20, 2), ...meta, ...n(0, 2), ...n(0, 2), ...n(0, 2), ...n(0, 4), ...n(parts.length, 4), ...nm);
    parts = parts.concat([0x50, 0x4b, 3, 4], meta, nm, data);
  }
  const total = Object.keys(files).length;
  return new Uint8Array([...parts, ...dir, 0x50, 0x4b, 5, 6, ...n(0, 4), ...n(total, 2), ...n(total, 2), ...n(dir.length, 4), ...n(parts.length, 4), ...n(0, 2)]);
}

const prose = (who: string) => `<p>${who} ${'walked on through the quiet snow and said nothing at all. '.repeat(30)}</p>`;

/** pages: [file, html]. toc: [label, href]. Pages are read in the order given. */
function epub(pages: [string, string][], toc: [string, string][]): Uint8Array {
  return zip({
    'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>',
    'OEBPS/book.opf': `<package><metadata><dc:title>The Test Book</dc:title></metadata><manifest>${
      [...pages].reverse().map(([f]) => `<item id="${f}" href="${f}.xhtml" media-type="application/xhtml+xml"/>`).join('')
    }<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/></manifest><spine toc="ncx">${pages.map(([f]) => `<itemref idref="${f}"/>`).join('')}</spine></package>`,
    'OEBPS/toc.ncx': `<ncx><navMap>${toc.map(([l, h]) => `<navPoint><navLabel><text>${l}</text></navLabel><content src="${h}"/></navPoint>`).join('')}</navMap></ncx>`,
    ...Object.fromEntries(pages.map(([f, html]) => [`OEBPS/${f}.xhtml`, `<html><head><title>x</title></head><body>${html}</body></html>`])),
  });
}

it('reads seven chapters as seven when every chapter has its own headed sections', () => {
  const pages: [string, string][] = [['cover', '<h1>The Test Book</h1><p>By A Writer</p>'], ['rights', '<p>Copyright 2026. All rights reserved.</p>']];
  const toc: [string, string][] = [];
  for (let i = 1; i <= 7; i++) {
    pages.push([`c${i}`, `<h1>Chapter ${i}: Name ${i}</h1>${prose(`Person${i}`)}<h1>Chapter ${i} Daily Protocol</h1>${prose('Later')}<h2>Part 2</h2>${prose('Then')}`]);
    toc.push([`Chapter ${i}: Name ${i}`, `c${i}.xhtml`]);
  }
  const m = manuscriptFromBytes('epub', epub(pages, toc));

  expect(m.title).toBe('The Test Book');
  expect(m.chapters.map((c) => c.title)).toEqual(Array.from({ length: 7 }, (_, i) => `Chapter ${i + 1}: Name ${i + 1}`));
  m.chapters.forEach((c, i) => {
    expect(c.body).toContain(`Person${i + 1} walked`);
    expect(c.body).toContain('Daily Protocol');
  });
  expect(m.chapters.some((c) => c.body.includes('All rights reserved'))).toBe(false);
});

it('keeps the reading order of the book when the files and contents list are out of order', () => {
  const pages = [3, 1, 2].map((i): [string, string] => [`f${i}`, `<h1>Tale ${'ABC'[[3, 1, 2].indexOf(i)]}</h1>${prose(`Tale${i}`)}`]);
  const m = manuscriptFromBytes('epub', epub(pages, [['Tale B', 'f1.xhtml'], ['Tale C', 'f2.xhtml'], ['Tale A', 'f3.xhtml']]));

  expect(m.chapters.map((c) => c.title)).toEqual(['Tale A', 'Tale B', 'Tale C']);
  expect(m.chapters.map((c) => /^\w+/.exec(c.body)?.[0])).toEqual(['Tale3', 'Tale1', 'Tale2']);
});

it('splits one long page at the places its contents list points to', () => {
  const page = [1, 2, 3].map((i) => `<h2 id="c${i}">Chapter ${i}</h2>${prose(`Person${i}`)}`).join('');
  const m = manuscriptFromBytes('epub', epub([['all', page]], [1, 2, 3].map((i): [string, string] => [`Chapter ${i}`, `all.xhtml#c${i}`])));

  expect(m.chapters.map((c) => c.title)).toEqual(['Chapter 1', 'Chapter 2', 'Chapter 3']);
  expect(m.chapters[1].body).toMatch(/^Person2/);
});

it('reads Word chapters from heading styles and keeps a chapter past 120,000 letters whole', () => {
  const p = (text: string, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`;
  const long = 'A very long chapter that must not be cut. '.repeat(4000).trim();
  const m = manuscriptFromBytes('docx', zip({
    'word/styles.xml': '<w:styles><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="MyChapter"><w:name w:val="My Chapter"/><w:basedOn w:val="Heading1"/></w:style></w:styles>',
    'word/document.xml': `<w:document><w:body>${p('Chapter 1', 'MyChapter')}${p(long)}${p('Chapter 2', 'Heading1')}${p('Short end. '.repeat(40))}</w:body></w:document>`,
  }));

  expect(m.chapters.map((c) => c.title)).toEqual(['Chapter 1', 'Chapter 2']);
  expect(m.chapters[0].body).toBe(long);
});

it('reads Markdown headings, not every short line, as chapters', () => {
  const body = 'Someone walked home in the rain. '.repeat(20);
  const m = manuscriptFromMarkdown(`# One\n\n${body}\n\nPart 2\n\n${body}\n\n# Two\n\n${body}`);
  expect(m.chapters.map((c) => c.title)).toEqual(['One', 'Two']);
});
