export function orderNotificationTabKeys<T extends string>(
  tabs: readonly T[],
  activityCounts: Readonly<Partial<Record<T, number>>>,
  allTab: T,
  /** Stays at the end, however many of its rows are unread. */
  lastTab?: T,
): T[] {
  return tabs
    .map((tab, index) => ({ tab, index }))
    .sort((a, b) => {
      if (a.tab === allTab) return -1;
      if (b.tab === allTab) return 1;
      if (a.tab === lastTab) return 1;
      if (b.tab === lastTab) return -1;

      return (activityCounts[b.tab] ?? 0) - (activityCounts[a.tab] ?? 0)
        || a.index - b.index;
    })
    .map(({ tab }) => tab);
}
