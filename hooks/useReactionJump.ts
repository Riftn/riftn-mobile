import { searchLiveChat } from '../services/livechat.service';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { aboveTarget, globalReactions } from '../libs/global-chat-reactions';
import { listNotificationMutedAccounts, mutedAccountsKey } from '../libs/notificationMute';

const empty = () => null;
const noopSubscribe = () => () => {};

export function useReactionJump(
  account: string | null | undefined,
  room: string | null,
  active: boolean,
  hidden: ReadonlySet<string>,
  position: Parameters<typeof aboveTarget>[3],
  connected: boolean,
  inWindow: (id: string) => boolean,
  blocked?: (address: string) => boolean,
) {
  const index = globalReactions(account, room);
  // Scrolling and hiding lines may change eligibility during a request,
  // but must not start more history reads.
  const windowRef = useRef({ inWindow, hidden });
  windowRef.current = { inWindow, hidden };
  const recover = active && connected;
  useEffect(() => {
    if (!recover || !account || !index) return;
    const receive = index.historyReceiver(id => windowRef.current.inWindow(id) || windowRef.current.hidden.has(id));
    if (!receive) return;
    let cancelled = false;
    void searchLiveChat({ from: account, limit: 30 }).then(page => {
      if (!cancelled && !page.signInRequired) receive(page.messages);
    }).catch(() => { /* Keep pending jumps if history is unavailable. */ });
    return () => { cancelled = true; };
  }, [account, index, recover]);

  const rows = useSyncExternalStore(index?.subscribe ?? noopSubscribe, index?.snapshot ?? empty, empty);
  const pending = rows?.some(row => row.pending.length) ?? false;
  const muted = useQuery({
    queryKey: mutedAccountsKey(account),
    queryFn: listNotificationMutedAccounts,
    enabled: active && pending,
    staleTime: 60_000,
    retry: false,
  });
  const ready = active && pending && muted.isSuccess && !muted.isFetching;
  const excluded = useCallback((address: string) =>
    !!blocked?.(address) || !!muted.data?.some(user => user.address.toLowerCase() === address),
  [blocked, muted.data]);
  const [target, setTarget] = useState<{ index: typeof index; id: string } | null>(null);
  const refresh = useCallback(() => {
    const id = ready && index ? aboveTarget(index.snapshot(), hidden, excluded, position, index.seen) : null;
    setTarget(prev => prev?.index === index && prev.id === id ? prev : id ? { index, id } : null);
  }, [ready, index, hidden, excluded, position]);
  useEffect(refresh, [refresh, rows]);

  const id = ready && target && target.index === index && !hidden.has(target.id) &&
    rows?.some(row => row.id === target.id && row.pending.some(p => !excluded(p.split(':')[0])))
    ? target.id : null;
  // A page request can finish after a switch, a deletion or a trip to Latest.
  const current = useRef({ id, index, hidden, excluded });
  current.current = { id, index, hidden, excluded };
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, [index]);
  /** Heading to the newest line drops a jump still loading; the reaction stays unseen. */
  const cancel = useCallback(() => { request.current++; }, []);
  async function jump(
    open: (id: string, accept: (sender: string, reactions: unknown) => boolean) => Promise<boolean>,
    focus: (id: string) => void,
    gone: () => void,
  ) {
    if (!id || !index) return;
    const token = ++request.current;
    const live = () => token === request.current && current.current.index === index &&
      current.current.id === id && !current.current.hidden.has(id);
    const found = await open(id, (sender, reactions) =>
      live() && index.valid(id, sender, reactions, current.current.excluded));
    if (!live()) return;
    if (found) focus(id);
    else {
      index.forget(id);
      gone();
    }
  }
  return { index, id, refresh, cancel, jump };
}
