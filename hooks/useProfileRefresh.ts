import { useRef } from "react";
import { runWhenSettled } from "../libs/run-when-settled";
import { useActiveScreenEffect } from "./useScreenActivity";

const INTERVAL_MS = 60_000;

/** Profile stays mounted behind the other tabs. Refreshing it publishes the
 * account to every consumer, so stop on blur and retain the due time on return. */
export function useProfileRefresh(account: string | undefined, refresh: () => Promise<void>) {
  const last = useRef<{ account: string; due: number; pending?: Promise<void> } | null>(null);
  useActiveScreenEffect(() => {
    if (!account) {
      last.current = null;
      return;
    }
    if (last.current?.account !== account) last.current = { account, due: 0 };
    const state = last.current;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancel: (() => void) | undefined;
    const schedule = () => {
      if (stopped) return;
      const delay = state.due - Date.now();
      if (delay > 0) timer = setTimeout(schedule, delay);
      else cancel = runWhenSettled(() => {
        if (stopped) return;
        state.pending = refresh().catch(() => {}).then(() => {
          state.pending = undefined;
          state.due = Date.now() + INTERVAL_MS;
        });
        void state.pending.then(schedule);
      }, 600);
    };
    if (state.pending) void state.pending.then(schedule);
    else schedule();
    return () => {
      stopped = true;
      cancel?.();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [account, refresh]);
}
