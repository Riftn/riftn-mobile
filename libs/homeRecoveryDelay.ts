// A failed first page must recover even if connectivity returns without an
// online event (for example, after an API restart). React Query pauses
// interval fetches in the background and deduplicates requests in progress.
export function homeRecoveryDelay(
  failed: boolean,
  hasRows: boolean,
  errorCount: number,
  random = Math.random(),
): number | false {
  if (!failed || hasRows) return false;
  const delay = Math.min(60000, 3000 * 2 ** Math.min(5, Math.max(0, errorCount - 1)));
  return Math.round(delay * (0.8 + random * 0.2));
}
