import { useEffect, useMemo, useState } from 'react';
import { inRoster, type RosterFilter } from './community-rights-reason';

type Row = Parameters<typeof inRoster>[0];

export function useMemberRoster<T extends Row>(communityId: string, rows: T[]) {
  const [choice, setChoice] = useState<{ id: string; filter: RosterFilter }>();
  const filter = choice?.id === communityId ? choice.filter : 'all';
  const [tick, setTick] = useState(0);
  const selected = useMemo(() => {
    const now = Date.now();
    return rows.filter(row => row.community_id === communityId && inRoster(row, filter, now));
  }, [communityId, rows, filter, tick]);

  // While viewing mutes, drop expired entries without another roster request.
  useEffect(() => {
    if (filter !== 'muted' || !selected.length) return;
    const next = selected.reduce((expiry, row) =>
      Math.min(expiry, Date.parse(row.muted_until!)), Infinity);
    const timer = setTimeout(() => setTick(value => value + 1),
      Math.min(2_147_483_647, Math.max(1, next - Date.now())));
    return () => clearTimeout(timer);
  }, [filter, selected]);

  return { selected, filter, choose: (value: RosterFilter) => setChoice({ id: communityId, filter: value }) };
}
