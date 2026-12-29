/**
 * "It isn't there" and "we couldn't ask" are different answers: a dead link gets
 * a way out, a failed request gets a Retry.
 */
export function isMissing(error: unknown): boolean {
  const e = error as { status?: number; code?: string; context?: { status?: number } } | null | undefined;
  const status = e?.status ?? e?.context?.status;
  if (typeof status === "number") return status >= 400 && status < 500 && status !== 408 && status !== 429;
  // Supabase: no such row, or an id that can't be one.
  return e?.code === "PGRST116" || e?.code === "22P02";
}
