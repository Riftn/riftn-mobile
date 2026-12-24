import { singleChapterManuscript, splitManuscriptText } from '../../libs/manuscript-split';

it('keeps chapters with spelled-out numbers after twelve separate', () => {
  const titles = ['Chapter Twelve', 'Chapter Thirteen', 'Chapter Nineteen', 'Chapter Twenty', 'Chapter Twenty-One', 'Chapter Ninety Nine', 'Chapter 100'];
  const text = titles.map((title, i) => `${title}\nBody ${i}`).join('\n\n');
  const result = splitManuscriptText(text);

  expect(result.chapters).toEqual(titles.map((title, i) => ({ title, body: `Body ${i}`, words: 2 })));
  expect(result.words).toBe(titles.length * 2);
});

it('keeps the contents list, running heads and internal numbers in seven chapters', () => {
  const titles = Array.from({ length: 7 }, (_, i) => `Chapter ${i + 1}`);
  const contents = ['Table of Contents', ...titles.map((title, i) => `${title}\n${i * 10 + 1}`)].join('\n');
  const bodies = titles.map((title, i) => [
    `Opening ${i}`,
    ...(i < 2 ? [title, 'After the page break'] : []),
    ...(i === 2 ? ['Chapter 3.1 covers the map.', 'Route 17'] : []),
  ].join('\n'));
  const text = [contents, ...titles.map((title, i) => `${title}\n${bodies[i]}`)].join('\n\n');
  const result = splitManuscriptText(text);

  expect(result.chapters.map(c => c.title)).toEqual(titles);
  expect(result.chapters.map(c => c.body)).toEqual([`${contents}\n\n${bodies[0]}`, ...bodies.slice(1)]);
  expect(result.words).toBe([contents, ...bodies].join(' ').split(/\s+/).length);
});

it('preserves new parts, restarted numbering, distinct titles and explicit headings', () => {
  const titles = ['Part I', 'Chapter 1', 'Part II', 'Chapter 1', 'Chapter 1: Return', '# Chapter 1.1', '# Chapter 1.1'];
  const result = splitManuscriptText(titles.map(title => title + '\nText').join('\n'));
  expect(result.chapters.map(c => c.title)).toEqual(titles.map(title => title.replace(/^# /, '')));
});

it('keeps dotted contents entries and leaves an ordinary contents section alone', () => {
  const list = 'Contents\nChapter 1 .... 1\nChapter 2 .... 9';
  const result = splitManuscriptText(list + '\nChapter 1\nA\nChapter 2\nB');
  expect(result.chapters.map(c => c.body)).toEqual([list + '\nA', 'B']);
  expect(splitManuscriptText('# Contents\nNotes\nChapter 1\nA').chapters.map(c => c.title))
    .toEqual(['Contents', 'Chapter 1']);
});

it('keeps headings, contents and whitespace intact in one chapter', () => {
  const body = 'Contents\r\nChapter 1\nChapter 2\n\n# Start\n\n\nChapter 1\nFirst\nChapter 2\nLast';
  expect(singleChapterManuscript(body, 'Book')).toEqual({
    title: 'Book', chapters: [{ title: 'Book', body, words: 13 }], words: 13, images: 0,
  });
});

it('keeps long pasted text together without inventing a book title', () => {
  const body = 'Opening\n\n' + 'word '.repeat(4500) + '\n\n' + 'more '.repeat(4500);
  expect(splitManuscriptText(body).chapters.length).toBeGreaterThan(1);
  const result = singleChapterManuscript(body);
  expect(result.title).toBe('');
  expect(result.chapters).toEqual([{ title: 'Opening', body, words: 9001 }]);
  expect(singleChapterManuscript('  \n ').chapters).toEqual([]);
});
