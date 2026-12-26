import { t } from './i18n';
/**
 * Display formatting.
 *
 * Deliberately terse output: a TV card has one line for metadata and the
 * viewer is three metres away, so "1.2M views · 4:31" beats
 * "1,204,882 views · 4 minutes 31 seconds" every time.
 */

/**
 * Every counter on screen reads short: 999, 1.2K, 3.4M, 1B. Same rule and same
 * output as the site and the phone app (`formatCount`), so a view count never
 * reads one way on the phone and another on the TV. Money does not use this.
 */
const UNITS: Array<[number, string]> = [
  [1e3, 'K'],
  [1e6, 'M'],
  [1e9, 'B'],
  [1e12, 'T'],
];

export function formatCount(value: number | string | null | undefined): string {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n)) return '0';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs < 1000) return sign + String(Math.round(abs));
  for (let i = 0; i < UNITS.length; i++) {
    const [size, suffix] = UNITS[i];
    const short = Math.round((abs / size) * 10) / 10;
    // 999,950 rounds to 1000K; that reads as 1M.
    if (short < 1000 || i === UNITS.length - 1) return `${sign}${short}${suffix}`;
  }
  return sign + String(abs);
}

/** Money keeps its exact amount: 1000 -> "1,000". Used for token amounts. */
export function tokenAmount(value: number | null | undefined): string {
  const n = Math.round(Number(value) || 0);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Seconds -> "4:31" or "1:04:31". */
export function duration(seconds: number | null | undefined): string {
  const total = Math.floor(Number(seconds) || 0);
  if (total <= 0) return '';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Coarse relative time. Nothing on a TV card needs minute precision. */
export function timeAgo(iso: string | null | undefined): string {
  const then = Date.parse(iso || '');
  if (!Number.isFinite(then)) return '';
  const seconds = Math.max(0, (Date.now() - then) / 1000);

  if (seconds < 3600) return t('Just now');
  const hours = seconds / 3600;
  if (hours < 24) return t('{n}h ago', { n: Math.floor(hours) });
  const days = hours / 24;
  if (days < 7) return t('{n}d ago', { n: Math.floor(days) });
  const weeks = days / 7;
  if (weeks < 5) return t('{n}w ago', { n: Math.floor(weeks) });
  const months = days / 30;
  if (months < 12) return t('{n}mo ago', { n: Math.floor(months) });
  return t('{n}y ago', { n: Math.floor(days / 365) });
}

/** When a scheduled stream airs: "Today 8:00 PM", "Tomorrow 9:30 AM", "Sat 6:00 PM". */
export function scheduleLabel(iso: string | null | undefined, now: Date = new Date()): string {
  const at = new Date(iso || '');
  if (!Number.isFinite(at.getTime())) return t('Soon');
  if (at.getTime() <= now.getTime()) return t('Starting soon');
  const h = at.getHours();
  const time = `${h % 12 || 12}:${String(at.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(at) - startOfDay(now)) / 86_400_000);
  if (days === 0) return t('Today {time}', { time });
  if (days === 1) return t('Tomorrow {time}', { time });
  if (days < 7) return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][at.getDay()]} ${time}`;
  return `${at.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][at.getMonth()]}`;
}

export function listensLabel(n: number | undefined): string {
  const count = n ?? 0;
  return count === 1 ? t('1 listen') : t('{n} listens', { n: formatCount(count) });
}

/** "1 view", "1.2K views". */
export function viewsLabel(n: number | undefined): string {
  const count = n ?? 0;
  return count === 1 ? t('1 view') : t('{n} views', { n: formatCount(count) });
}
