import { inSentence } from '../../libs/in-sentence';

describe('inSentence', () => {
  it('lowers a tab name in the middle of a sentence', () => {
    expect(inSentence('Posts', 'en')).toBe('posts');
    expect(inSentence('İçerik', 'tr')).toBe('içerik');
  });
  it('keeps German nouns and names in capitals', () => {
    expect(inSentence('Bilder', 'de')).toBe('Bilder');
    expect(inSentence('NFT', 'en')).toBe('NFT');
  });
});
