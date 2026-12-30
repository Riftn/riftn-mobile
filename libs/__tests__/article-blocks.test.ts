import { articleBlocks } from '../article-blocks';

const chart = '| Title | Length | Notes |\n| :--- | ---: | :---: |\n| Set | 18 | Ready |';

describe('article blocks', () => {
  it('keeps headings, captions and repeated tables in source order', () => {
    const source = ['## Doors', '', chart, '', '![Program](https://example.com/image)', '', chart].join('\n');
    const parts = articleBlocks(source.replace(/\n/g, '\r\n'));
    expect(parts.map(part => [part.kind, part.start, part.end])).toEqual([
      ['text', 1, 2], ['table', 3, 5], ['text', 6, 8], ['table', 9, 11],
    ]);
    expect(parts[1]).toMatchObject({ rows: [['Title', 'Length', 'Notes'], ['Set', '18', 'Ready']], align: ['left', 'right', 'center'] });
    expect(parts[2]).toMatchObject({ body: '\n![Program](https://example.com/image)\n' });
  });

  it('keeps tables inside fenced examples literal, including shorter nested markers', () => {
    const body = 'a\n\n' + chart + '\n```\nb';
    const result = articleBlocks('````md\n' + body + '\n````\n\n' + chart);
    expect(result[0]).toMatchObject({ kind: 'code', language: 'md', body });
    expect(result[2].kind).toBe('table');
    expect(articleBlocks('~~~ts\n' + chart + '\n~~~')[0].kind).toBe('code');
    expect(articleBlocks('```\n\n' + chart)[0].kind).toBe('text');
  });

  it('leaves malformed, oversized, linked and inline structures in the ordinary reader', () => {
    for (const body of [chart + '\n| no |', chart + '\nprose', 'hello\n' + chart,
      chart.replace('Set', 'x'.repeat(181)), chart.replace('Ready', '[Read](https://riftn.com)'),
      chart.replace('Set', '<img>'), chart.replace('Set', '**bold**'), chart.replace('Set', 'a\\|b'),
      chart + '\n| a | 1 | b |'.repeat(31), 'just a | pipe']) {
      expect(articleBlocks(body)).toEqual([expect.objectContaining({ kind: 'text', body })]);
    }
  });
});
