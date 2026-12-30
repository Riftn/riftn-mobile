/** How the names in Saved messages are put in order, kept on this device. */
export type SavedSortBy = 'chat' | 'name' | 'mine' | 'date';
export interface SavedSort { by: SavedSortBy; order: string[] }

export const SAVED_SORT_KEY = 'riftn.savedSort';

export function parseSavedSort(raw: string | null | undefined): SavedSort {
  try {
    const v = JSON.parse(raw || '{}');
    return {
      by: ['name', 'mine', 'date'].includes(v?.by) ? v.by : 'chat',
      order: Array.isArray(v?.order) ? v.order.map(String) : [],
    };
  } catch {
    return { by: 'chat', order: [] };
  }
}

/** `ids` come in newest first. A name you never placed goes under the ones you did. */
export function orderSavedChats(ids: string[], sort: SavedSort, nameOf: (id: string) => string): string[] {
  if (sort.by === 'name') {
    return [...ids].sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base', numeric: true }));
  }
  if (sort.by !== 'mine') return ids;
  const place = (id: string) => { const at = sort.order.indexOf(id); return at < 0 ? Infinity : at; };
  return [...ids].sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)));
}

/** One step up or down among the names on screen. Placed names that aren't loaded yet keep their spot after them. */
export function moveSavedChat(shown: string[], id: string, step: -1 | 1, order: string[]): string[] {
  const from = shown.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= shown.length) return order;
  const next = [...shown];
  [next[from], next[to]] = [next[to], next[from]];
  return [...next, ...order.filter(other => !shown.includes(other))];
}
