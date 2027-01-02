import { formatRelativeTime } from '../i18n/date-locale';
// Date & time utilities
// (Filename uses 'utl' per user instruction; consider aliasing if needed later.)

import i18n from "i18next";
import { pad } from './numbers.util';
import { periodLabels, uses12Hour } from './clockWheel';

/**
 * The locale every date and time in the app should be formatted in.
 *
 * `toLocaleDateString(undefined, …)` follows the DEVICE locale, which is not
 * the language the user picked in the app — a phone set to English rendered
 * English dates inside a Japanese app. Pass this instead.
 */
export function appLocale(): string | undefined {
  return i18n.language?.replace('_', '-') || undefined;
}

/**
 * Parse a date-only string (YYYY-MM-DD) as a local calendar day. `new Date`
 * treats that form as UTC midnight, which west of UTC displays as the day
 * before; anything else falls through to the normal parser.
 */
export function parseDateOnly(value: string | Date): Date {
  if (value instanceof Date) return value;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(value);
}

/** Convert seconds to H:MM:SS or MM:SS */
export function secondsToHMMSS(totalSeconds?: number): string | undefined {
  if (totalSeconds === undefined || totalSeconds === null) return undefined;
  if (typeof totalSeconds !== 'number' || Number.isNaN(totalSeconds)) return undefined;
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

/** Generic duration formatter (ms) -> HH:MM:SS */
export function msToHHMMSS(ms?: number): string | undefined {
  if (ms === undefined || ms === null) return undefined;
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** Format account creation date into: Joined at Month Day, Year */
export function formatJoinedDate(createdAt?: string | null): string | null {
  if (!createdAt) return null;
  try {
    const d = new Date(createdAt);
    if (isNaN(d.getTime())) return null;
    // Month and year, as web shows it ("Joined November 2025").
    return d.toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' });
  } catch {
    return null;
  }
}

function formatTime(date: Date) {
  return formatClockTime(date);
}

export function formatNotificationDate(isoDateString: Date | string) {
  const date = new Date(isoDateString);
  const now = new Date();

  if (
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear()
  ) {
    return formatTime(date) + ", " + i18n.t("communities.time.today");
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear()
  ) {
    return formatTime(date) + ", " + i18n.t("communities.time.yesterday");
  }

  // The weekday in the reader's language; the English list this used to hold
  // showed on every notification row in all 110 locales.
  let weekday: string;
  try {
    weekday = date.toLocaleDateString(i18n.language?.replace('_', '-') || undefined, { weekday: "long" });
  } catch {
    weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][date.getDay()];
  }
  return formatTime(date) + ", " + weekday;
}
/**
 * Relative time formatter for chat/DM contexts.
 * Returns human strings like:
 * - now
 * - 1 min ago / 2 mins ago
 * - 1 hour ago / 3 hours ago
 * - 1 day ago / 5 days ago
 * - 1 week ago / 3 weeks ago
 * - 1 month ago / 6 months ago
 * - 1 year ago / 3 years ago
 */
export function formatRelativeFromNow(input?: string | number | Date | null): string {
  if (i18n.language && i18n.language !== 'en') return formatRelativeTime(input, i18n.language);
  if (!input) return 'now';
  const d = input instanceof Date ? input : new Date(input);
  const t = d.getTime();
  if (!Number.isFinite(t)) return 'now';
  const diffMs = Math.max(0, Date.now() - t);
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return minutes === 1 ? '1 min ago' : `${minutes} mins ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 1 ? '1 day ago' : `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return weeks === 1 ? '1 week ago' : `${weeks} weeks ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return months === 1 ? '1 month ago' : `${months} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? '1 year ago' : `${years} years ago`;
}

/**
 * The phone's own 12/24-hour setting, read once and kept: every chat line and
 * list row asks for it on every render, and each ask was a call into native
 * code. It can only change while the app is away, so coming back forgets it.
 */
let phoneClock: { uses24: boolean | null } | null = null;
let watchingClockSetting = false;

/** Forget the kept phone clock setting, so the next ask reads the phone again. */
export function forgetPhoneClockSetting(): void {
  phoneClock = null;
}

function phoneUses24HourClock(): boolean | null {
  if (phoneClock) return phoneClock.uses24;
  let uses24: boolean | null = null;
  try {
    // Loaded on demand so plain test runs without the native module still work.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Localization = require('expo-localization') as typeof import('expo-localization');
    const setting = Localization.getCalendars?.()?.[0]?.uses24hourClock;
    if (typeof setting === 'boolean') uses24 = setting;
  } catch {
    // fall through to the language's own format
  }
  phoneClock = { uses24 };
  if (!watchingClockSetting) {
    watchingClockSetting = true;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { AppState } = require('react-native') as typeof import('react-native');
      AppState.addEventListener('change', forgetPhoneClockSetting);
    } catch {
      // No app lifecycle here (plain test runs): read the phone every time.
      watchingClockSetting = false;
      phoneClock = null;
    }
  }
  return uses24;
}

/**
 * Whether the reader's clock is 24-hour. The phone's own setting wins (Turkey,
 * most of Europe: 14:30), then the app language's usual format, then 24-hour.
 */
export function uses24HourClock(): boolean {
  const phone = phoneUses24HourClock();
  if (phone !== null) return phone;
  return !uses12Hour(appLocale());
}

/** A clock time in the reader's format: `14:30` or `2:30 PM` (with their own AM/PM words). */
export function formatClockTime(date: Date): string {
  const h = date.getHours();
  const m = pad(date.getMinutes());
  if (uses24HourClock()) return `${pad(h)}:${m}`;
  const locale = appLocale() ?? 'en';
  const period = periodLabels(locale)[h >= 12 ? 1 : 0];
  const clock = `${h % 12 || 12}:${m}`;
  // "오후 6:30", "下午6:30": these languages put the part of the day first.
  if (/^(ja|zh|yue|cjy|mnp|wuu)\b/.test(locale)) return `${period}${clock}`;
  if (/^(ko|hu|my|si|tr)\b/.test(locale)) return `${period} ${clock}`;
  return `${clock} ${period}`;
}

/** A message clock in the viewer's local time and clock format (midnight is 00:00 on a 24-hour clock). */
export function formatMessageTime(input?: string | Date | null): string {
  if (!input) return '';
  const date = input instanceof Date ? input : new Date(input);
  if (!Number.isFinite(date.getTime())) return '';
  return formatClockTime(date);
}

/**
 * Smart chat timestamp for MessageBubble long-press:
 * - For messages newer than `thresholdHours` (default 6h), show relative (e.g., "45 mins ago").
 * - Same day (but older than threshold): show time only (e.g., "16:23").
 * - Yesterday: "16:23, Yesterday".
 * - Within 7 days: "16:23, Wed".
 * - Same year: "16:23, Feb 9".
 * - Different year: "16:23, Feb 9, 2024".
 */
export function formatChatTimeSmart(
  input?: string | number | Date | null,
  thresholdHours = 6
): string {
  if (!input) return formatRelativeFromNow(input);
  const d = input instanceof Date ? input : new Date(input);
  const t = d.getTime();
  if (!Number.isFinite(t)) return formatRelativeFromNow(null);
  const now = new Date();
  const diffMs = now.getTime() - t;
  const thresholdMs = Math.max(0, thresholdHours) * 3600 * 1000;
  if (diffMs < thresholdMs) {
    return formatRelativeFromNow(d);
  }
  if (i18n.language && i18n.language !== 'en') {
    const time = formatMessageTime(d);
    if (d.toDateString() === now.toDateString()) return time;
    const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return time + ', ' + i18n.t('communities.time.yesterday');
    const options: Intl.DateTimeFormatOptions = diffMs < 7 * 86400000
      ? { weekday: 'short' }
      : { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const }) };
    return time + ', ' + d.toLocaleDateString(appLocale(), options);
  }
  const timeStr = formatMessageTime(d);
  // Same calendar day → just time
  const sameDay = d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  if (sameDay) return timeStr;
  // Yesterday
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday = d.getDate() === yesterday.getDate() && d.getMonth() === yesterday.getMonth() && d.getFullYear() === yesterday.getFullYear();
  if (isYesterday) return `${timeStr}, Yesterday`;
  // Within last 7 days → show day name
  const diffDays = Math.floor(diffMs / 86400000);
  if (diffDays < 7) {
    const dayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
    return `${timeStr}, ${dayName}`;
  }
  // Same year → show month & day
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (d.getFullYear() === now.getFullYear()) {
    return `${timeStr}, ${monthNames[d.getMonth()]} ${d.getDate()}`;
  }
  // Different year → show full date
  return `${timeStr}, ${monthNames[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
export const DateUtil = { secondsToHMMSS, msToHHMMSS, formatJoinedDate, formatNotificationDate, formatRelativeFromNow, formatChatTimeSmart };
export default DateUtil;

/**
 * Compact age for feed-style rows: "2m", "1h", "3d", "2w", "4mo", "1y",
 * the same units the web feed and notifications print. Other languages get
 * the narrow relative format.
 */
export function formatShortAgo(input?: string | number | Date | null): string {
  if (i18n.language && i18n.language !== 'en') return formatRelativeTime(input, i18n.language, 'narrow');
  const t = input == null ? NaN : new Date(input).getTime();
  if (!Number.isFinite(t)) return 'now';
  const minutes = Math.floor(Math.max(0, Date.now() - t) / 60000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  if (days < 30) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}

export function formatEventRange(start: Date, endsAt?: string | null, style: "short" | "long" = "short"): string {
  if (isNaN(start.getTime())) return "";
  const lang = appLocale();
  const day = start.toLocaleDateString(lang, { weekday: style, month: style, day: "numeric" });
  const label = `${day} · ${formatClockTime(start)}`;
  if (!endsAt) return label;
  const end = new Date(endsAt);
  if (isNaN(end.getTime())) return label;
  if (start.toDateString() === end.toDateString()) return `${label} – ${formatClockTime(end)}`;
  const endDay = end.toLocaleDateString(lang, { month: "short", day: "numeric", year: "numeric" });
  return `${label} – ${endDay} · ${formatClockTime(end)}`;
}

// Making a formatter is slow on Hermes, and a list asks for one per row.
const shortDates = new Map<string, Intl.DateTimeFormat>();
const shortDate = (when: string | number | Date | null | undefined, extra: Intl.DateTimeFormatOptions): string => {
  if (when == null) return '';
  const date = new Date(when);
  if (Number.isNaN(date.getTime())) return '';
  const thisYear = date.getFullYear() === new Date().getFullYear();
  const key = `${appLocale()}|${thisYear}|${!!extra.hour}|${!!extra.year}`;
  let format = shortDates.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(appLocale(), { day: 'numeric', month: 'short', ...(thisYear ? {} : { year: 'numeric' as const }), ...extra });
    shortDates.set(key, format);
  }
  return format.format(date);
};

/** "Dec 28", in the reader's Riftn language. The year only when it is another year. */
export const shortDay = (when: string | number | Date | null | undefined) => shortDate(when, {});

/** Affiliate join dates always include the year. */
export const affiliateJoinedDay = (when: string | number | Date | null | undefined) => shortDate(when, { year: 'numeric' });

/** "Dec 28, 2:24 PM". */
export const shortDayTime = (when: string | number | Date | null | undefined) => shortDate(when, { hour: 'numeric', minute: '2-digit' });
