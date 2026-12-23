/** Job links, the same as web's src/lib/careers-links.ts. */
export interface LinkedJob {
  id: string;
  /** Missing until the API has job links; the id opens the job too. */
  slug?: string;
  oldSlugs?: string[];
}

/** The end of a job's link: head-barista. */
export const jobEnd = (job: LinkedJob): string => job.slug || job.id;

/** The job a link means. A current link wins over one another job used to have. */
export function findJob<T extends LinkedJob>(jobs: T[], end: string): T | undefined {
  const wanted = end.toLowerCase();
  return jobs.find((job) => job.slug === wanted) ?? jobs.find((job) => job.id === wanted || job.oldSlugs?.includes(wanted));
}

/** Only pictures uploaded for a job. */
export const isJobPicture = (key: unknown): key is string =>
  typeof key === 'string' && /^job-pictures\/0x[0-9a-f]{40}-[a-z0-9]+\.(webp|jpg)$/.test(key);

const PLAIN_LETTERS: Record<string, string> = { ı: 'i', ł: 'l', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ß: 'ss', æ: 'ae', œ: 'oe' };

/** The link a new job will get, shown while it is typed. The API decides (careers.rules.ts there); keep in step. */
export function nextJobSlug(title: string, others: LinkedJob[]): string {
  const words = title
    .toLowerCase()
    .replace(/[ıłøđðþßæœ]/g, (letter) => PLAIN_LETTERS[letter])
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const cut = words.slice(0, 61);
  const base = words.length <= 60 ? words || 'job' : cut.includes('-') ? cut.slice(0, cut.lastIndexOf('-')) : words.slice(0, 60);
  const taken = new Set(others.flatMap((job) => [job.slug, ...(job.oldSlugs ?? [])]));
  let slug = base;
  for (let next = 2; taken.has(slug); next += 1) slug = `${base}-${next}`;
  return slug;
}
