/**
 * Small display helpers shared by the fraction market's cards, sheets and
 * rails. Plain functions over the translator rather than hooks, so rows can
 * call them inside a render without each one subscribing to i18n.
 */
import type { TFunction } from "i18next";
import { spanText } from "../../libs/short-span";

export function shortAddress(address: string | null | undefined): string {
  if (!address) return "";
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

// One formatter per precision, kept: toLocaleString with options builds a new
// Intl.NumberFormat on every call, which is slow on Hermes, and the grids call
// this two or three times per tile per render.
const formatters = new Map<number, Intl.NumberFormat | null>();

export function fmt(value: number, maxDigits = 2): string {
  const n = Number(value) || 0;
  let formatter = formatters.get(maxDigits);
  if (formatter === undefined) {
    try { formatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: maxDigits }); } catch { formatter = null; }
    formatters.set(maxDigits, formatter);
  }
  return formatter ? formatter.format(n) : n.toLocaleString(undefined, { maximumFractionDigits: maxDigits });
}

export function relativeTime(iso: string, t: TFunction): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return t("fractions.justNow");
  if (mins < 60) return t("fractions.minutesAgo", { count: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t("fractions.hoursAgo", { count: hours });
  return t("fractions.daysAgo", { count: Math.floor(hours / 24) });
}

/** "3h left", "overdue by 2h" — the deadline is the whole point of an open trade. */
export function deadlineLabel(settleBy: string | null, t: TFunction): { text: string; overdue: boolean } {
  if (!settleBy) return { text: "", overdue: false };
  const ms = new Date(settleBy).getTime() - Date.now();
  const overdue = ms < 0;
  const abs = Math.abs(ms);
  const hours = Math.floor(abs / 3_600_000);
  const mins = Math.floor((abs % 3_600_000) / 60_000);
  const span = hours > 0 ? spanText({ hour: hours }) : spanText({ minute: mins });
  return { text: t(overdue ? "fractions.overdueBy" : "fractions.timeLeft", { span }), overdue };
}

/** "4m", "2h" — how fast a seller usually settles. */
export function formatSettleTime(seconds: number | null | undefined): string | null {
  if (!seconds || seconds <= 0) return null;
  if (seconds < 90) return spanText({ second: Math.round(seconds) });
  if (seconds < 5400) return spanText({ minute: Math.round(seconds / 60) });
  if (seconds < 172800) return spanText({ hour: Math.round(seconds / 3600) });
  return spanText({ day: Math.round(seconds / 86400) });
}

/** Parse a typed whole number, clamped into [min, max]. */
export function clampInt(text: string, min: number, max: number): number {
  const n = parseInt(text.replace(/[^\d]/g, ""), 10);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/**
 * Two-column grids give the odd tile out an empty partner, so it keeps half
 * the row instead of stretching across all of it.
 */
export function padGrid<T>(items: T[]): (T | null)[] {
  return items.length % 2 ? [...items, null] : items;
}

export const WARN = "#FCD34D";
