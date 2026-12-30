import type { TFunction } from 'i18next';
import { arabicAge, isArabic } from './arabic-age';

const ageUnits = [
  { unit: 'year', minutes: 525600, suffix: 'y', key: 'communities.time.years' },
  { unit: 'month', minutes: 43200, suffix: 'mo', key: 'communities.time.months' },
  { unit: 'week', minutes: 10080, suffix: 'w', key: 'communities.time.weeks' },
  { unit: 'day', minutes: 1440, suffix: 'd', key: 'communities.time.days' },
  { unit: 'hour', minutes: 60, suffix: 'h', key: 'comments.timeHours' },
  { unit: 'minute', minutes: 1, suffix: 'm', key: 'comments.timeMinutes' },
] as const;

const relativeFormats = new Map<string, Intl.RelativeTimeFormat | null>();
// The word for "now" per locale. It never changes, and working it out builds
// a formatter each time, which is slow on Hermes. Only a real answer is kept.
const nowLabels = new Map<string, string>();

export function formatPostAge(date: Date | null, language: string, t: TFunction, now = Date.now()): string {
  if (!date || !Number.isFinite(date.getTime())) return '';
  const minutes = Math.floor(Math.max(0, now - date.getTime()) / 60000);
  const locale = language.replace(/_/g, '-');
  if (minutes === 0) {
    const known = nowLabels.get(locale);
    if (known !== undefined) return known;
    try {
      if (Intl.RelativeTimeFormat.supportedLocalesOf(locale).length) {
        const label = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(0, 'second');
        nowLabels.set(locale, label);
        return label;
      }
    } catch {
      // Some Hermes runtimes have no relative-time formatter.
    }
    return t('dm.justNow');
  }

  const age = ageUnits.find(({ minutes: size }) => minutes >= size) ?? ageUnits[5];
  const count = Math.floor(minutes / age.minutes);
  const compactAge = `${count}${age.suffix}`;
  if (/^en(?:-|$)/i.test(locale)) return `${compactAge} ago`;
  if (isArabic(locale)) return arabicAge(count, age.unit);

  if (!relativeFormats.has(locale)) {
    try {
      const supported = Intl.RelativeTimeFormat.supportedLocalesOf(locale);
      relativeFormats.set(locale, supported.length
        ? new Intl.RelativeTimeFormat(supported, { numeric: 'always', style: 'short' })
        : null);
    } catch {
      relativeFormats.set(locale, null);
    }
  }
  // Hermes on iOS can convert hour and minute measurements into seconds.
  const relativeFormat = relativeFormats.get(locale);
  if (relativeFormat) return relativeFormat.format(-count, age.unit);

  const time = t(age.key, { count, defaultValue: compactAge });
  return t('stories.agoLabel', { time, defaultValue: '{{time}} ago' });
}

export function parsePostTimestamp(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

// toLocaleString builds a new formatter on every call, which is slow on Hermes,
// and a feed card asks for its exact date on every render. A formatter built
// from the same locale and options gives the same text, so recent ones are
// kept. They are dropped every minute so a time zone change on the phone is
// picked up.
const DATE_FORMAT_LIFETIME_MS = 60_000;
const dateFormats = new Map<string, Intl.DateTimeFormat>();
let dateFormatsSince = 0;
// With none of these set, toLocaleString adds a default date and time while a
// formatter adds a date only, so those calls keep using toLocaleString.
const DATE_FIELDS = ['dateStyle', 'timeStyle', 'weekday', 'year', 'month', 'day', 'hour', 'minute', 'second'] as const;

function keptDateFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const now = Date.now();
  if (now - dateFormatsSince > DATE_FORMAT_LIFETIME_MS) {
    dateFormats.clear();
    dateFormatsSince = now;
  }
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options);
    dateFormats.set(key, format);
  }
  return format;
}

export function formatPostDate(date: Date, language: string, options: Intl.DateTimeFormatOptions): string {
  // The timestamp supplies the instant. Intl uses the viewer's current time zone.
  const locale = language.replace(/_/g, '-');
  if (Number.isFinite(date.getTime()) && DATE_FIELDS.some((field) => options[field] !== undefined)) {
    try {
      return keptDateFormat(locale, options).format(date);
    } catch {
      // toLocaleString below answers, or throws, as it always did.
    }
  }
  return date.toLocaleString(locale, options);
}

export function formatArticlePostDate(date: Date, language: string): string {
  return formatPostDate(date, language, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
}
