/** Every Arabic the app speaks. */
const ARABIC = new Set(['ar', 'acm', 'acw', 'aec', 'ajp', 'apd', 'ary', 'arz', 'ayn']);

export const isArabic = (language: string | undefined): boolean =>
  ARABIC.has(String(language || '').toLowerCase().split(/[-_]/)[0]);

/** one, two, 3 to 10, 11 and up. */
const WORDS = {
  year: ['سنة', 'سنتين', 'سنوات', 'سنة'],
  month: ['شهر', 'شهرين', 'أشهر', 'شهر'],
  week: ['أسبوع', 'أسبوعين', 'أسابيع', 'أسبوع'],
  day: ['يوم', 'يومين', 'أيام', 'يوم'],
  hour: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
  minute: ['دقيقة', 'دقيقتين', 'دقائق', 'دقيقة'],
} as const;

export type AgeUnit = keyof typeof WORDS;

/** A post's age as Arabic counts it: "50 دقيقة", "يومين", "3 أيام". */
export function arabicAge(count: number, unit: AgeUnit): string {
  const [one, two, few, many] = WORDS[unit];
  if (count === 1) return one;
  if (count === 2) return two;
  const rest = count % 100;
  return `${count} ${rest >= 3 && rest <= 10 ? few : many}`;
}
