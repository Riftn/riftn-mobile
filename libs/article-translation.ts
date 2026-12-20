// Send prose in reading order. Keep the original Markdown as the template so
// the provider never has to reproduce URLs, formatting, tables or code.
const LIMIT = 3500;

export function articleTranslation(body: string, title = '', summary = '') {
  const lines: string[] = [];
  function template(source: string) {
    const pieces: (string | number)[] = [];
    let fence = '';
    for (const line of source.split(/(\r?\n)/)) {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
      if (fence || marker) {
        pieces.push(line);
        if (!fence) fence = marker!;
        else if (line.trim().startsWith(fence) && /^(`+|~+)$/.test(line.trim())) fence = '';
        continue;
      }
      if (/^(?: {4}|\t|\s*\[[^\]]+\]:)/.test(line)) {
        pieces.push(line);
        continue;
      }
      const parts = line.split(/(^\s*(?:#{1,6}|[-+*]|\d+[.)])\s+|`+[^`]*`+|\]\((?:[^()\n]|\([^()]*\))*\)|https?:\/\/[^\s]+|<[^>]*>|!?\[|[\]>*_~|\\]+)/gi);
      parts.forEach((part, i) => {
        if (i % 2 || !/\p{L}/u.test(part)) {
          pieces.push(part);
          return;
        }
        let rest = part;
        while (rest.length > LIMIT) {
          const space = rest.lastIndexOf(' ', LIMIT);
          // Keep surrogate pairs together even when the script has no spaces.
          const cut = space > 0 ? space : /[\uD800-\uDBFF]/.test(rest[LIMIT - 1]) ? LIMIT - 1 : LIMIT;
          add(rest.slice(0, cut));
          rest = rest.slice(cut);
        }
        add(rest);
      });
    }
    function add(value: string) {
      const text = value.trim();
      if (!text) { pieces.push(value); return; }
      const start = value.indexOf(text);
      pieces.push(value.slice(0, start), lines.length, value.slice(start + text.length));
      lines.push(text);
    }
    return (out: string[]) => pieces.map(p => typeof p === 'number' ? out[p] : p).join('');
  }

  const headline = template(title);
  const description = template(summary);
  const article = template(body);
  return {
    text: lines.join('\n'),
    restore(translated?: string) {
      const out = translated?.split('\n');
      if (!out || out.length !== lines.length) return { title, summary, body };
      return { title: headline(out), summary: description(out), body: article(out) };
    },
  };
}

export function validArticleLines(batch: string, translated: string) {
  const lines = translated.trim().split(/\r?\n/);
  return lines.length === batch.split('\n').length &&
    lines.every(s => s.trim() && !/https?:\/\/|\]\(|[[\]<>|`]/i.test(s));
}

// Keep requests bounded and sequential. A missing line would assign prose to
// the wrong heading or link, so let the caller retain the original instead.
export async function translateArticleLines<T extends { translatedText?: string; sameLanguage?: boolean }>(
  text: string, translate: (batch: string, index: number) => Promise<T>,
) {
  const batches: string[] = [];
  for (const line of text.split('\n')) {
    const last = batches.length - 1;
    if (last < 0 || batches[last].length + 1 + line.length > LIMIT) batches.push(line);
    else batches[last] += '\n' + line;
  }
  const output: string[] = [];
  let first: T | undefined;
  for (const [index, batch] of batches.entries()) {
    const result = await translate(batch, index);
    first ??= result;
    const translated = result.sameLanguage ? batch : result.translatedText;
    if (!translated || !validArticleLines(batch, translated)) throw new Error('Invalid article translation');
    output.push(...translated.trim().split(/\r?\n/).map(s => s.trim()));
  }
  const translatedText = output.join('\n');
  return { ...first!, translatedText, sameLanguage: translatedText === text && first?.sameLanguage === true };
}

// A preview and its reader mount separately. Carry only the explicit choice
// through the next navigation, never the article text or a lasting preference.
let pending: { id: string; at: number } | null = null;

export function openArticleTranslation(id: string, requested: boolean) {
  pending = requested ? { id, at: Date.now() } : null;
}

export function takeArticleTranslation(id: string) {
  if (!pending || pending.id !== id) return false;
  const recent = Date.now() - pending.at < 30_000;
  pending = null;
  return recent;
}
