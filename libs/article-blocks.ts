import { chatBlock, type ChatBlock } from './community-blocks';

type Section = { start: number; end: number } & (ChatBlock | { kind: 'text'; body: string });

// Preserve source line numbers for heading links. Only standalone, plain tables
// use the grid. Existing inline formatting, links and pictures keep their reader.
export function articleBlocks(markdown: string): Section[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const sections: Section[] = [];
  let pending = 0;
  const flush = (end: number) => {
    if (pending < end) sections.push({
      kind: 'text', start: pending + 1, end, body: lines.slice(pending, end).join('\n'),
    });
  };
  for (let i = 0; i < lines.length;) {
    const start = i;
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    if (fence) {
      const marker = fence[1];
      i++;
      while (i < lines.length) {
        const closing = /^ {0,3}(`+|~+)\s*$/.exec(lines[i]);
        if (closing && closing[1][0] === marker[0] && closing[1].length >= marker.length) break;
        i++;
      }
      if (i === lines.length) break;
      // Use literal source inside fences, including blank lines and table examples.
      flush(start);
      sections.push({
        kind: 'code', start: start + 1, end: i + 1, language: fence[2].trim(),
        body: lines.slice(start + 1, i).join('\n'),
      });
      pending = ++i;
      continue;
    }
    i++;
    if (!lines[start].includes('|') || (start > 0 && lines[start - 1].trim())) continue;
    if (!lines[i]?.includes('|') || !lines[i].includes('---')) continue;
    while (i < lines.length && lines[i].includes('|') && !/^ {0,3}(`{3,}|~{3,})/.test(lines[i])) i++;
    if (i < lines.length && lines[i].trim()) continue;
    const source = lines.slice(start, i).join('\n');
    if (/^(?: {4}|\t| {0,3}(?:[#>]|[-*+]\s|\d+\.\s))|\]\(|https?:\/\/|[<>`*]|__/im.test(source)) continue;
    const parsed = chatBlock(source);
    if (parsed?.kind !== 'table') continue;
    flush(start);
    sections.push({ ...parsed, start: start + 1, end: i });
    pending = i;
  }
  flush(lines.length);
  return sections;
}
