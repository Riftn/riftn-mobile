export type ChatBlock =
  | { kind: 'code'; body: string; language: string }
  | { kind: 'table'; rows: string[][]; align: ('left' | 'center' | 'right')[] };

// Only recognize complete, standalone blocks. Leave malformed and very large
// messages to the normal message preview. Never interpret HTML inside a cell.
export function chatBlock(text: string): ChatBlock | null {
  if (text.length > 20000 || !text.includes('\n')) return null;
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 3) return null;
  const fence = /^```([a-z0-9_+#.-]{0,32})\s*$/i.exec(lines[0]);
  if (fence) {
    if (lines.length > 82 || lines.pop() !== '```') return null;
    const body = lines.slice(1).join('\n');
    return body.trim() && !body.includes('```') ? { kind: 'code', body, language: fence[1] } : null;
  }
  if (lines.length > 32 || !lines[1].includes('|') || text.includes('\\|')) return null;
  const split = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
  const rules = split(lines[1]);
  if (rules.length < 2 || rules.length > 8 || !rules.every(cell => /^:?-{3,}:?$/.test(cell))) return null;
  const rows = [lines[0], ...lines.slice(2)].map(split);
  if (!rows[0].some(Boolean) || rows.some(row => row.length !== rules.length ||
    row.some(cell => cell.length > 180))) return null;
  const align: ('left' | 'center' | 'right')[] = rules.map(rule => rule.endsWith(':') ? rule.startsWith(':') ? 'center' : 'right' : 'left');
  return { kind: 'table', rows, align };
}
