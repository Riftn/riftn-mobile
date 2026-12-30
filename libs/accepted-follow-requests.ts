import { useSyncExternalStore } from 'react';
import type { NotificationItem as Row } from '../services/user.service';

// Only project a request the server still lists. Never append a local event
// or restore one that disappeared after a refresh, deletion or block.
const listeners = new Set<() => void>();
const accepted = new Map<string, ReadonlySet<string>>();
const empty = new Set<string>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function recordAcceptedFollow(wallet: string | null | undefined, requestId: string) {
  if (!wallet || !requestId) return;
  const key = wallet.toLowerCase();
  const ids = new Set(accepted.get(key));
  ids.add(requestId);
  accepted.set(key, new Set([...ids].slice(-500)));
  listeners.forEach(listener => listener());
}

export function useAcceptedFollows(wallet?: string | null) {
  return useSyncExternalStore(subscribe, () => accepted.get(wallet?.toLowerCase() ?? '') ?? empty, () => empty);
}

export function acceptedFollowRows(rows: Row[], ids: ReadonlySet<string>): Row[] {
  if (!ids.size) return rows;
  const seen = new Set(rows.filter(row => row.type === 'following' && !row.content?.toLowerCase().includes('requested'))
    .map(row => row.metadata?.followId).filter(Boolean));
  const result: Row[] = [];
  for (const row of rows) {
    const key = row.metadata?.followId;
    const pending = (row.type as string) === 'follow_request' ||
      (row.type === 'following' && row.content?.toLowerCase().includes('requested'));
    if (!pending || !key || !ids.has(key)) {
      result.push(row);
    } else if (!seen.has(key)) {
      seen.add(key);
      const metadata = { ...row.metadata };
      delete metadata.followId;
      delete metadata.action;
      result.push({ ...row, type: 'following', read: true, content: '', metadata });
    }
  }
  return result;
}
