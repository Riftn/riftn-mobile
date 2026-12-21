export const SEARCH_FILTERS = [
  'is:pinned', 'is:reply', 'is:edited', 'has:link', 'has:image', 'has:gif', 'has:voice', 'has:video',
];

const media = { image: 'image', gif: 'gif', voice: 'voice', video: 'video_note' } as const;

export function communityFilters(input: string) {
  const values = {
    pinned: false, reply: false, edited: false, link: false, type: '', after: '', before: '',
  };
  const rest: string[] = [];
  for (const word of input.trim().split(/\s+/)) {
    const key = word.toLowerCase();
    if (key === 'is:pinned') values.pinned = true;
    else if (key === 'is:reply') values.reply = true;
    else if (key === 'is:edited') values.edited = true;
    else if (key === 'has:link') values.link = true;
    else if (/^has:(image|gif|voice|video)$/.test(key) && !values.type) {
      values.type = media[key.slice(4) as keyof typeof media];
    } else if (/^(after|before|on):\d{4}-\d{2}-\d{2}$/.test(key)) {
      const [op, day] = key.split(':');
      const date = new Date(day + 'T00:00:00Z');
      if (Number.isFinite(date.getTime()) && date.toISOString().startsWith(day) &&
          !day.startsWith('0000-') && !(op === 'on' && day === '9999-12-31')) {
        const start = date.toISOString();
        if (op !== 'before' && start > values.after) values.after = start;
        if (op !== 'after') {
          if (op === 'on') date.setUTCDate(date.getUTCDate() + 1);
          const end = date.toISOString();
          if (!values.before || end < values.before) values.before = end;
        }
      } else rest.push(word);
    } else rest.push(word);
  }
  return { ...values, text: rest.join(' ') };
}

// Match both descending sort keys, without losing fractional seconds to Date.
export function olderSearchRows(at: string, id: string): string | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(at) ||
      !/^[a-zA-Z0-9_-]+$/.test(id)) return null;
  return `created_at.lt.${at},and(created_at.eq.${at},id.lt.${id})`;
}
