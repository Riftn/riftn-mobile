import { translateLongPost } from '../../libs/article-translation';

it('keeps paragraph boundaries and picks the first translated language', async () => {
  const first = 'a'.repeat(5400);
  const second = 'b'.repeat(1200);
  const seen: string[] = [];
  const result = await translateLongPost(first + '\r\n\n  ' + second, async text => {
    seen.push(text);
    return { translatedText: text.toUpperCase(), sameLanguage: text === first, source: text[0] };
  });
  expect(seen).toEqual([first, second]);
  expect(result.source).toBe('b');
  expect(result.translatedText).toBe(first + '\r\n\n  ' + second.toUpperCase());
  expect(result.sameLanguage).toBe(false);
});

it('never returns a partial post or splits a surrogate pair', async () => {
  const first = 'a'.repeat(5999);
  const seen: string[] = [];
  await expect(translateLongPost(first + '🌙texte', async part => {
    seen.push(part);
    return { translatedText: seen.length === 1 ? 'A' : '' };
  })).rejects.toThrow();
  expect(seen).toEqual([first, '🌙texte']);
});
