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
      const parts = line.split(/(^\s*(?:#{1,6}|[-+*]|\d+[.)])\s+|`+[^`]*`+|\]\[[^\]]*\]|\]\((?:[^()\n]|\([^()]*\))*\)|(?:[a-z][\w+.-]*:\/\/|www\.|mailto:)[^\s]+|<[^>]*>|!?\[|[\]>*_~|\\]+)/gi);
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
  const preview = lines.join('\n');
  const article = template(body);
  return {
    preview,
    text: lines.join('\n'),
    restore(translated?: string) {
      const out = translated?.split('\n');
      if (!translated || !out || !validArticleLines(lines.join('\n'), translated) || out.length !== lines.length) return { title, summary, body };
      return { title: headline(out), summary: description(out), body: article(out) };
    },
  };
}

export function validArticleLines(batch: string, translated: string) {
  const lines = translated.trim().split(/\r?\n/).map(line => line.trim());
  return lines.length === batch.split('\n').length &&
    lines.every(s => s && !/(?:[a-z][\w+.-]*:\/\/|www\.|mailto:|javascript:|data:)|[[\]<>|`*_~\\]|^(?:#{1,6}|[-+] |\d+[.)] )/i.test(s));
}

// Keep requests bounded and sequential. A missing line would assign prose to
// the wrong heading or link, so let the caller retain the original instead.
export async function translateArticleLines<T extends { translatedText?: string; sameLanguage?: boolean }>(
  text: string, translate: (batch: string) => Promise<T>,
) {
  const batches: string[] = [];
  for (const line of text.split('\n')) {
    const last = batches.length - 1;
    if (last < 0 || batches[last].length + 1 + line.length > LIMIT) batches.push(line);
    else batches[last] += '\n' + line;
  }
  const output: string[] = [];
  let first: T | undefined;
  for (const batch of batches) {
    const result = await translate(batch);
    first ??= result;
    const translated = result.sameLanguage ? batch : result.translatedText;
    if (!translated || !validArticleLines(batch, translated)) throw new Error('Invalid article translation');
    output.push(...translated.trim().split(/\r?\n/).map(s => s.trim()));
  }
  const translatedText = output.join('\n');
  return { ...first!, translatedText, sameLanguage: translatedText === text && first?.sameLanguage === true };
}

// Feed adapters can otherwise drop payment or privacy flags before the card
// decides whether text may use the public translation cache.
export function articleRestrictions(source: object) {
  const post = source as Record<string, unknown>;
  const stream = post.stream as Record<string, unknown> | undefined;
  const details = [post.streamInfo, stream?.streamInfo] as (Record<string, unknown> | undefined)[];
  const plans = [post.plansDetails, stream?.plansDetails, post.subscriberPlans];
  return {
    visibility: post.visibility,
    private: !!(post.justMe || post.isHidden || post.isPrivate || stream?.justMe || stream?.isPrivate ||
      (stream?.visibility != null && stream.visibility !== post.visibility)),
    paid: !!(post.is_ppv || post.isPPV || post.isPayPerView || stream?.is_ppv || details.some(info => info?.isPayPerView)),
    hold: !!(post.is_locked || post.isLocked || stream?.is_locked || details.some(info => info?.isLockContent)),
    subscribers: plans.some(value => value != null && (!Array.isArray(value) || value.length > 0)),
  };
}

export function articleAccess(
  restrictions: ReturnType<typeof articleRestrictions> | undefined,
  visibility: unknown, rating: unknown, gated: boolean, restricted: boolean,
) {
  const readable = !gated && rating !== 'blocked' && rating !== 'pending';
  const isPublic = readable && !restricted && visibility === 'public' &&
    restrictions?.visibility === 'public' && !restrictions.private && !restrictions.paid &&
    !restrictions.hold && !restrictions.subscribers && (rating == null || rating === 'safe');
  return {
    readable, isPublic,
    key: JSON.stringify([restrictions, visibility, rating, readable, restricted]),
  };
}

// A preview and its reader mount separately. Only a successful explicit tap
// can be handed off, and only while the same viewer still has the same access.
let pending: { id: string; account: string; access: string; at: number } | null = null;

export function openArticleTranslation(id: string, account: string, access: string, requested: boolean) {
  pending = requested && id && account ? { id, account, access, at: Date.now() } : null;
}

export function takeArticleTranslation(id: string, account: string, access: string, reader: boolean) {
  if (!pending) return false;
  if (pending.account !== account || Date.now() - pending.at >= 30_000) {
    pending = null;
    return false;
  }
  if (pending.id !== id) return false;
  const matches = pending.access === access;
  if (!matches || reader) pending = null;
  return reader && matches;
}
