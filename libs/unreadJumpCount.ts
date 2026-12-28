/** Each thread owns one counter. Only the floating button subscribes to the
 * row-by-row changes from FlatList's viewability callback. */
export function createUnreadJumpCount() {
  let value = 0;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(next: number) {
      if (next === value) return;
      value = next;
      listeners.forEach(listener => listener());
    },
  };
}
