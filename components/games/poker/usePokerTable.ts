import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ExpoCrypto from 'expo-crypto';
import { bytesToHex } from '@noble/hashes/utils';
import { toastError } from '../../../libs/toast';
import { pokerGet, pokerNumber, type PokerHandView, type PokerTable } from '../../../services/poker.service';

/** The number this phone put into a shuffle, and the sealed deck it was shown before sending it. */
export interface OwnNumber { root: string; number: string }
const numbers = new Map<string, OwnNumber>();
export const ownNumber = (table: string, hand: number) => numbers.get(`${table}:${hand}`) ?? null;
function keepNumber(table: string, hand: number, own: OwnNumber) {
  numbers.set(`${table}:${hand}`, own);
  if (numbers.size > 6) numbers.delete(numbers.keys().next().value!);
}

export function usePokerTable(id: string, wallet: string | null) {
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const key = useMemo(() => ['poker-table', id, wallet], [id, wallet]);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const query = useQuery({
    queryKey: key,
    queryFn: () => pokerGet(id, !!wallet),
    refetchInterval: (q) => (!focused ? false : q.state.data?.table.status === 'playing' ? 1200 : 3000),
  });
  const table = query.data?.table;

  const run = useCallback(async (work: () => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    try {
      const next = await work() as { table?: PokerTable };
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      if (next?.table) queryClient.setQueryData(key, next);
      return true;
    } catch (error) {
      toastError(error instanceof Error ? error.message : String(error));
      void queryClient.invalidateQueries({ queryKey: key });
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [key, queryClient]);

  // Every phone adds a number of its own to the next shuffle, once the deck for it is sealed.
  const root = table?.next.root, seated = table?.mySeat != null, sent = table?.next.sent, hand = (table?.hand?.number ?? 0) + 1;
  const asked = useRef('');
  useEffect(() => {
    if (!root || !seated || sent || asked.current === root) return;
    asked.current = root;
    const number = bytesToHex(ExpoCrypto.getRandomBytes(16));
    pokerNumber(id, root, number).then(({ used }) => { if (used) keepNumber(id, hand, { root, number }); }).catch(() => { asked.current = ''; });
  }, [hand, id, root, seated, sent]);

  return { ...query, table, busy, run };
}

/**
 * When everybody is all in the rest of the table comes at once. This turns it
 * a card at a time, and says when the result may be shown.
 */
export function useRunOut(hand: PokerHandView | null, loaded: boolean): { board: number[]; settled: boolean } {
  const [turned, setTurned] = useState(0);
  const watched = useRef<number | null | undefined>(undefined);
  const number = hand?.number ?? null, full = hand?.board.length ?? 0, from = full - (hand?.runOut ?? 0);
  const done = hand?.street === 'done';
  // Not for a hand that was already over when the page opened.
  const live = useRef(false);
  if (loaded && watched.current !== number) { live.current = watched.current !== undefined; watched.current = number; }
  if (hand && !done) live.current = true;
  const animate = done && !!hand?.runOut && live.current;
  useEffect(() => {
    setTurned(0);
    if (!animate) return;
    let shown = from;
    const timer = setInterval(() => {
      shown = shown < 3 ? 3 : shown + 1;
      setTurned(shown);
      // One more beat to look at the last card before anybody is paid.
      if (shown > full) clearInterval(timer);
    }, 900);
    return () => clearInterval(timer);
  }, [animate, from, full, number]);
  if (!hand) return { board: [], settled: true };
  const shown = animate ? Math.max(from, turned) : full + 1;
  return { board: hand.board.slice(0, shown), settled: shown > full };
}

/** Seconds until `at` on the server's clock. */
export function useSecondsTo(at: number | null | undefined, offset: number): number | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!at) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [at]);
  return at ? Math.max(0, Math.ceil((at - now - offset) / 1000)) : null;
}
