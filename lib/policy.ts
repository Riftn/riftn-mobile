export interface PolicyBlock {
  kind: 'title' | 'heading' | 'text' | 'item';
  text: string;
}

const KINDS: Record<string, PolicyBlock['kind']> = { h1: 'title', h2: 'heading', h3: 'heading', p: 'text', li: 'item' };
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Longest section that still fits on one screen. */
const SECTION_CHARS = 700;

function plain(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, dec, hex, name) =>
      dec || hex ? String.fromCodePoint(parseInt(dec ?? hex, dec ? 10 : 16)) : ENTITIES[name] ?? whole)
    .replace(/\s+/g, ' ')
    .trim();
}

/** The article of a riftn.com/docs page, as headings, paragraphs and list items. */
export function parsePolicy(html: string): PolicyBlock[] {
  const article = html.match(/<article[^>]*>([\s\S]*?)<\/article>/)?.[1] ?? '';
  return [...article.matchAll(/<(h[1-3]|p|li)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)]
    .map(([, tag, inner]) => ({ kind: KINDS[tag], text: plain(inner) }))
    .filter((block) => block.text);
}

/**
 * Splits the policy into the steps the remote moves through. A remote scrolls
 * by moving focus, so text nothing can focus could never be reached.
 */
export function policySections(blocks: PolicyBlock[]): PolicyBlock[][] {
  const sections: PolicyBlock[][] = [];
  let size = 0;
  for (const block of blocks) {
    const last = sections[sections.length - 1];
    if (!last || block.kind === 'heading' || size + block.text.length > SECTION_CHARS) {
      sections.push([block]);
      size = block.text.length;
    } else {
      last.push(block);
      size += block.text.length;
    }
  }
  return sections;
}
