type Answer<T> = { data: T[] | null; error: unknown };

/** Asked for at once after the first page. */
const HANDFUL = 5;

/**
 * Every row of a list the database hands out in pages. After the first page
 * they come a handful at a time: one after the other is a round trip each, and
 * a long list kept the screen waiting for seconds. Same as web's
 * src/lib/read-all-rows.ts.
 *
 * `read` needs a fixed order. Rows with an `id` that move to the next page
 * while the list is read are kept once.
 */
export async function readAllRows<T extends object>(
  read: (from: number, to: number) => PromiseLike<Answer<T>>,
  pageSize: number,
): Promise<T[]> {
  const rows: T[] = [];
  const known = new Set<unknown>();
  for (let from = 0, pages = 1; ; from += pages * pageSize, pages = HANDFUL) {
    const start = from;
    const answers = await Promise.all(Array.from({ length: pages }, (_, i) =>
      read(start + i * pageSize, start + (i + 1) * pageSize - 1)));
    let last = false;
    for (const { data, error } of answers) {
      if (error) throw error;
      for (const row of data ?? []) {
        const id = "id" in row ? row.id : undefined;
        if (id !== undefined && known.has(id)) continue;
        known.add(id);
        rows.push(row);
      }
      if ((data?.length ?? 0) < pageSize) last = true;
    }
    if (last) return rows;
  }
}
