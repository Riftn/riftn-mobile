/** Create is synthetic. The media themes also pin several real entries. */
export function barEditor(visible: string[], fixed: string[]) {
  const ids = visible.filter(id => !fixed.includes(id));
  const allowed = new Set(ids);

  // A gesture may finish after eligibility changes. Only accept a permutation
  // of the current movable list. Leave fixed entries in their saved slots.
  function restore(next: string[]) {
    if (next.length !== ids.length || new Set(next).size !== ids.length ||
        next.some(id => !allowed.has(id))) return null;
    let index = 0;
    return visible.map(id => allowed.has(id) ? next[index++] : id);
  }

  function move(id: string, step: -1 | 1) {
    const from = ids.indexOf(id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= ids.length) return null;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, id);
    return restore(next);
  }

  return { ids, restore, move };
}
