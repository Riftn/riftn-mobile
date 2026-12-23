import { chatBlock } from '../community-blocks';

describe('community message formatting', () => {
  it('keeps fenced code literal and preserves indentation', () => {
    expect(chatBlock('```ts\r\n  <a>\r\n$ticker\r\n```')).toEqual({
      kind: 'code', body: '  <a>\n$ticker', language: 'ts',
    });
    expect(chatBlock('```\nhello\n```')?.kind).toBe('code');
  });

  it('accepts tables with optional outer pipes and aligned cells', () => {
    expect(chatBlock('| Rank | Name | Score |\n| --- | :---: | ---: |\n| 1 | Jo | 9 |')).toEqual({
      kind: 'table', rows: [['Rank', 'Name', 'Score'], ['1', 'Jo', '9']], align: ['left', 'center', 'right'],
    });
    expect(chatBlock('A | B\n--- | ---\n1 | 2')?.kind).toBe('table');
  });

  it('leaves other text intact, including malformed and excessive blocks', () => {
    for (const text of ['A | B', 'A|B\n---|---\n1', 'a|b\n---|---\n1\\|2|3',
      '```ts\nnot closed', '```\na\n```\nmore', '```\n' + 'x\n'.repeat(81) + '```',
      'a|b\n---|---\n' + '1|2\n'.repeat(31), '```\n' + 'x'.repeat(20001) + '\n```']) {
      expect(chatBlock(text)).toBeNull();
    }
  });
});
