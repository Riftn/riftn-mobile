import { splitManuscriptText } from '../../libs/manuscript-split';

it('keeps chapters with spelled-out numbers after twelve separate', () => {
  const titles = ['Chapter Twelve', 'Chapter Thirteen', 'Chapter Nineteen', 'Chapter Twenty', 'Chapter Twenty-One', 'Chapter Ninety Nine', 'Chapter 100'];
  const text = titles.map((title, i) => `${title}\nBody ${i}`).join('\n\n');
  const result = splitManuscriptText(text);

  expect(result.chapters).toEqual(titles.map((title, i) => ({ title, body: `Body ${i}`, words: 2 })));
  expect(result.words).toBe(titles.length * 2);
});
