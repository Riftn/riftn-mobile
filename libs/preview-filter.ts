const topics = /(?:^|[^\p{L}\p{N}])(?:politics?|political(?:ly)?|politicians?|geopolitics?|elections?|electoral|parliament(?:ary)?|presidential|referendums?|government|senate|democrats?|republicans?|wars?|warfare|warzone|warcrimes?|worldwar[123]?|invasion|airstrikes?|bombings?|ceasefire|armed conflict|military conflict|combat footage|politika|siyaset|siyasi|seçim(?:ler)?|savaş(?:ı|lar)?|guerra|política|elecciones|guerre|politique|krieg|politik|война|войны|политика|حرب|الحرب|سياسة|السياسة|انتخابات|جنگ|রাজনীতি|যুদ্ধ)(?=$|[^\p{L}\p{N}])|政治|战争|戰爭|戦争|選挙|전쟁|정치/iu;

function matches(value: unknown): boolean {
  if (typeof value === 'string') {
    return topics.test(value.replace(/\b(?:god of war|star wars|tug of war)\b/gi, ' '));
  }
  if (Array.isArray(value)) return value.some(matches);
  if (!value || typeof value !== 'object') return false;
  const tag = value as Record<string, unknown>;
  return [tag.name, tag.label, tag.slug].some(v => typeof v === 'string' && matches(v));
}

// Use only the post's own labels and copy, never the creator's profile.
export function isPoliticsOrWar(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const post = value as Record<string, unknown>;
  return post.isPolitical === true || post.isWar === true ||
    ['category', 'categories', 'categoryName', 'tags', 'hashtags', 'topics', 'title',
      'name', 'description', 'caption', 'text', 'content'].some(key => matches(post[key]));
}
