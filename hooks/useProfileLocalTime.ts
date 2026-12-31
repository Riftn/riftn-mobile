import { useEffect, useMemo, useState } from "react";
import { isArabic } from "../i18n/arabic-age";
import { appLocale } from "../libs/date.util";

function timeFormatter(timeZone: unknown, plain = false) {
  if (typeof timeZone !== "string" || !timeZone) return null;
  try {
    // "PM GMT+1" lands in the middle of an Arabic line: write the clock in
    // Arabic there and leave the zone out.
    if (isArabic(appLocale())) {
      return new Intl.DateTimeFormat("ar-u-nu-latn", { timeZone, hour: "numeric", minute: "2-digit" });
    }
    return new Intl.DateTimeFormat(undefined, {
      timeZone, hour: "numeric", minute: "2-digit", ...(plain ? {} : { timeZoneName: "short" as const }),
    });
  } catch {
    return null;
  }
}

export function readPublicTimeZone(value: unknown): string {
  return timeFormatter(value) ? String(value) : "";
}

/** `plain` = the clock alone, no "GMT+1" (private chats). */
export function useProfileLocalTime(timeZone: unknown, plain = false): string {
  const formatter = useMemo(() => timeFormatter(timeZone, plain), [timeZone, plain]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!formatter) return;
    setNow(Date.now());
    // The line reads to the minute, so most ticks print the same text. Keep the
    // old stamp then: the chat screen and profile header that show it only
    // re-render when the clock they draw has actually moved.
    const timer = setInterval(() => {
      const next = Date.now();
      setNow((prev) => (formatter.format(prev) === formatter.format(next) ? prev : next));
    }, 15_000);
    return () => clearInterval(timer);
  }, [formatter]);
  return formatter?.format(now) ?? "";
}

// One formatter per zone. Building an Intl formatter is slow on Hermes, and
// this is asked on every render of a profile header that shows a local time.
const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

/** Minutes a zone is ahead of UTC at `at` (negative when behind). */
function zoneOffsetMinutes(timeZone: string, at: number): number | null {
  try {
    let formatter = offsetFormatters.get(timeZone);
    if (!formatter) {
      // An unknown zone throws here, before anything is kept.
      formatter = new Intl.DateTimeFormat("en-US", {
        timeZone, hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
      });
      offsetFormatters.set(timeZone, formatter);
    }
    const parts = formatter.formatToParts(at);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const hour = get("hour") % 24; // some engines print midnight as 24
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), hour, get("minute"));
    if (!Number.isFinite(asUtc)) return null;
    return Math.round((asUtc - Math.floor(at / 60_000) * 60_000) / 60_000);
  } catch {
    return null;
  }
}

/**
 * How far their clock is from the viewer's, in hours (half and quarter hours
 * kept, e.g. 5.5). 0 = same time. null when the zone is not readable.
 */
export function hoursFromViewer(timeZone: unknown, at = Date.now()): number | null {
  if (typeof timeZone !== "string" || !timeZone) return null;
  const theirs = zoneOffsetMinutes(timeZone, at);
  if (theirs == null) return null;
  const mine = -new Date(at).getTimezoneOffset();
  return Math.round(((theirs - mine) / 60) * 4) / 4;
}

type Copy = (key: string, options: Record<string, unknown>) => string;

/** "Local time 3:12 AM GMT · 8 hr ahead", or "" when they have not switched it on. Same as web. */
export function localTimeLine(copy: Copy, time: string, timeZone: unknown): string {
  if (!time) return "";
  const base = copy("profile.localTime", { defaultValue: "Local time {{time}}", time });
  const diff = hoursFromViewer(timeZone);
  if (diff == null || diff === 0 || isArabic(appLocale())) return base;
  const hours = Math.abs(diff);
  const gap = diff > 0
    ? copy("profile.localTimeAhead", { defaultValue: "{{hours}} hr ahead", hours })
    : copy("profile.localTimeBehind", { defaultValue: "{{hours}} hr behind", hours });
  return `${base} · ${gap}`;
}
