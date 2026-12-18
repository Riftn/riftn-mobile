export const SEARCH_FILTERS = [
  'is:pinned', 'is:reply', 'has:link', 'has:image', 'has:gif', 'has:voice', 'has:video',
];

const media = { image: 'image', gif: 'gif', voice: 'voice', video: 'video_note' } as const;

export function communityFilters(input: string) {
  const values = {
    pinned: false, reply: false, link: false, type: '', after: '', before: '',
  };
  const rest: string[] = [];
  for (const word of input.trim().split(/\s+/)) {
    const key = word.toLowerCase();
    if (key === 'is:pinned') values.pinned = true;
    else if (key === 'is:reply') values.reply = true;
    else if (key === 'has:link') values.link = true;
    else if (/^has:(image|gif|voice|video)$/.test(key) && !values.type) {
      values.type = media[key.slice(4) as keyof typeof media];
    } else if (/^(after|before):\d{4}-\d{2}-\d{2}$/.test(key)) {
      const [op, day] = key.split(':');
      const date = new Date(day + 'T00:00:00Z');
      if (Number.isFinite(date.getTime()) && date.toISOString().startsWith(day)) {
        if (op === 'after') values.after = date.toISOString();
        else values.before = date.toISOString();
      } else rest.push(word);
    } else rest.push(word);
  }
  return { ...values, text: rest.join(' ') };
}
