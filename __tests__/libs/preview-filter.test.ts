import { isPoliticsOrWar } from '../../libs/preview-filter';

describe('preview topics', () => {
  it('recognises post topics and captions', () => {
    for (const item of [{ isPolitical: true }, { tags: [{ name: 'Politics' }] },
      { title: '#War' }, { caption: 'Savaş' }, { description: 'Election debate' },
      { categories: ['حرب'] }, { text: '戦争' }]) {
      expect(isPoliticsOrWar(item)).toBe(true);
    }
  });

  it('ignores profiles, title exceptions and partial matches', () => {
    for (const item of [null, {}, { minterUsername: 'politics' },
      { title: 'Star Wars rewards' }, { description: 'Warhammer software' }]) {
      expect(isPoliticsOrWar(item)).toBe(false);
    }
  });
});
