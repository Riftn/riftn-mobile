/**
 * Work experience on a profile (riftn-backend src/profile-experience), same as
 * web src/lib/profile-experience.ts: the
 * companies someone works or worked at, with title, dates and a logo. Shown as
 * a strip of logos under the bio; tapping it opens the details. A job can tag
 * the company's Riftn account, so its logo opens that profile.
 */
export const MAX_EXPERIENCE = 10;
export const MAX_COMPANY = 60;
export const MAX_TITLE = 60;

const CDN_BASE = 'https://dehubcdn.ams3.cdn.digitaloceanspaces.com/';
const LOGO_KEY = /^experience-logos\/0x[0-9a-f]{40}-[a-z0-9-]+\.(webp|jpg|gif)$/;

export interface ExperienceEntry {
  company: string;
  title: string;
  /** "YYYY-MM" */
  start: string;
  /** "YYYY-MM", or null while they still work there. */
  end: string | null;
  /** CDN key of the uploaded logo. */
  logo: string | null;
  /** Wallet of the tagged company account. */
  account: string | null;
  accountUsername: string | null;
}

/** Only well-formed jobs from an account record; anything else is dropped. */
export function readExperience(raw: unknown): ExperienceEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ExperienceEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    if (typeof e.company !== 'string' || typeof e.title !== 'string' || typeof e.start !== 'string') continue;
    out.push({
      company: e.company,
      title: e.title,
      start: e.start,
      end: typeof e.end === 'string' && e.end ? e.end : null,
      logo: typeof e.logo === 'string' && e.logo ? e.logo : null,
      account: typeof e.account === 'string' && e.account ? e.account : null,
      accountUsername: typeof e.accountUsername === 'string' && e.accountUsername ? e.accountUsername : null,
    });
  }
  return out.slice(0, MAX_EXPERIENCE);
}

export function experienceLogoUrl(key: string | null | undefined): string | null {
  if (!key) return null;
  // A preview of a picked file before it uploads.
  if (/^(blob|data|file|content|ph|assets-library):/.test(key)) return key;
  return LOGO_KEY.test(key) ? CDN_BASE + key : null;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const monthDate = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, 1));
};

// One formatter per language: building an Intl formatter is slow on Hermes and
// the details sheet formats two dates per job.
const monthFormats = new Map<string | undefined, Intl.DateTimeFormat>();

/** "Mar 2023" in the reader's language. */
export function formatMonth(ym: string, locale?: string): string {
  try {
    let format = monthFormats.get(locale);
    if (!format) {
      format = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' });
      monthFormats.set(locale, format);
    }
    return format.format(monthDate(ym));
  } catch {
    const [y, m] = ym.split('-').map(Number);
    return `${SHORT_MONTHS[(m || 1) - 1]} ${y}`;
  }
}

/** Whole months worked, counting the first and last month. */
export function monthsWorked(entry: Pick<ExperienceEntry, 'start' | 'end'>, now = new Date()): number {
  const [sy, sm] = entry.start.split('-').map(Number);
  const [ey, em] = entry.end ? entry.end.split('-').map(Number) : [now.getUTCFullYear(), now.getUTCMonth() + 1];
  return Math.max(1, (ey - sy) * 12 + (em - sm) + 1);
}

/** The sentence the strip shows: the current job, or the latest one. */
export function headlineEntry(list: ExperienceEntry[]): ExperienceEntry | null {
  return list.find((e) => !e.end) ?? list[0] ?? null;
}

/** Same order the server saves: current jobs first, then newest start first. */
export function sortExperience<T extends { start: string; end: string | null }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    if (!a.end !== !b.end) return a.end ? 1 : -1;
    return b.start.localeCompare(a.start);
  });
}

/** "2 yr 3 mo". Plain keys, not Intl units: Android's engine lacks some Intl parts. */
function durationLabel(months: number, t: (k: string, o?: Record<string, unknown>) => string): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [
    years ? t('experience.yearsShort', { defaultValue: '{{n}} yr', n: years }) : '',
    rest ? t('experience.monthsShort', { defaultValue: '{{n}} mo', n: rest }) : '',
  ].filter(Boolean).join(' ');
}

export function experienceDates(entry: ExperienceEntry, t: (k: string, o?: Record<string, unknown>) => string, locale: string): string {
  const end = entry.end ? formatMonth(entry.end, locale) : t('experience.present', { defaultValue: 'Present' });
  return `${formatMonth(entry.start, locale)} – ${end} · ${durationLabel(monthsWorked(entry), t)}`;
}
