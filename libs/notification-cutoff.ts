type Dated = { updatedAt?: string | null; createdAt?: string | null };

/**
 * How far back "Clear all" reaches: now, or the newest notification on screen
 * when that is later. Rows are stamped by the server, so on a phone whose
 * clock runs a little slow the newest few were "after now" and stayed behind.
 */
export function clearCutoff(rows: readonly Dated[], now = Date.now()): number {
  return rows.reduce((latest, row) => {
    const at = Date.parse(row.updatedAt || row.createdAt || "");
    return at > latest ? at : latest;
  }, now);
}
