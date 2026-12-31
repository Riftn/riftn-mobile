import { useCallback, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { fetchCustomNotificationsById, isCustomNotificationId } from "../libs/custom-notifications";
import { toastError } from "../libs/toast";
import {
  finishNotificationKeep,
  getNotificationKeeps,
  saveNotificationKeep,
  type NotificationKeep,
} from "../services/notification-keeps.service";
import { markNotificationAsRead, type NotificationItem } from "../services/user.service";

export type KeptNotification = NotificationKeep & { rows: NotificationItem[] };

export const notificationKeepsKey = (wallet?: string | null) =>
  ["notification-keeps", wallet?.toLowerCase() ?? null] as const;

/** At the top: kept there, or back because its reminder went off. */
export const isInForLater = (keep: NotificationKeep) => keep.kept || !!keep.remindedAt;

const POLL_MS = 5 * 60_000;

async function readKeeps(wallet: string): Promise<KeptNotification[]> {
  const { items, rows } = await getNotificationKeeps();
  const custom = await fetchCustomNotificationsById(
    wallet, items.flatMap((item) => item.ids).filter(isCustomNotificationId),
  );
  const byId = new Map<string, NotificationItem>([...rows, ...custom].map((row) => [row._id, row]));
  return items
    .map((item) => ({ ...item, rows: item.ids.flatMap((id) => byId.get(id) ?? []) }))
    // Deleted since: nothing left to show.
    .filter((item) => item.rows.length > 0);
}

export interface KeepTarget {
  row: NotificationItem;
  keep?: KeptNotification;
  /** The line as it reads in the list, for the reminder's push. */
  label?: string;
}

/**
 * Notifications put aside to come back to, and what can be done with them.
 * `ready` stays false against a server that does not know them, and the
 * choices are not offered.
 */
export function useNotificationKeeps(wallet: string | null) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => notificationKeepsKey(wallet), [wallet]);

  const { data, isSuccess, isPending } = useQuery({
    queryKey,
    queryFn: () => readKeeps(wallet!),
    enabled: !!wallet,
    staleTime: 60_000,
    retry: 1,
    // A reminder is due at a known time: look again just after it, in case the
    // live ping is missed.
    refetchInterval: (query) => {
      const next = Math.min(...(query.state.data ?? []).map((keep) => (keep.remindAt ? Date.parse(keep.remindAt) : Infinity)));
      return Math.min(POLL_MS, Math.max(20_000, next - Date.now() + 5_000));
    },
  });

  const change = useCallback(async (
    patch: (keeps: KeptNotification[]) => KeptNotification[],
    write: () => Promise<unknown>,
  ): Promise<boolean> => {
    await queryClient.cancelQueries({ queryKey });
    const before = queryClient.getQueryData<KeptNotification[]>(queryKey);
    queryClient.setQueryData<KeptNotification[]>(queryKey, (keeps) => patch(keeps ?? []));
    try {
      await write();
      return true;
    } catch (error) {
      queryClient.setQueryData(queryKey, before);
      toastError(error, t("notifications.muteFailed", "Couldn’t save that. Try again."));
      return false;
    } finally {
      void queryClient.invalidateQueries({ queryKey });
    }
  }, [queryClient, queryKey, t]);

  const save = useCallback((target: KeepTarget, set: { kept?: boolean; remindAt?: Date | null }) => {
    const id = target.keep?.id ?? target.row._id;
    const ids = target.keep?.ids ?? [target.row._id];
    const remindAt = set.remindAt instanceof Date ? set.remindAt.toISOString() : set.remindAt;
    return change((keeps) => {
      const old = keeps.find((keep) => keep.id === id);
      const next: KeptNotification = {
        ...(old ?? {
          id, ids, kept: false, remindAt: null, remindedAt: null, alert: false,
          createdAt: new Date().toISOString(), rows: [target.row],
        }),
        ...(set.kept !== undefined ? { kept: set.kept } : {}),
        ...(remindAt !== undefined ? { remindAt } : {}),
        ...(remindAt ? { remindedAt: null, alert: false } : {}),
      };
      if (!next.kept && !next.remindAt && !next.remindedAt) return keeps.filter((keep) => keep.id !== id);
      return old ? keeps.map((keep) => (keep.id === id ? next : keep)) : [next, ...keeps];
    }, () => saveNotificationKeep({
      id,
      ids,
      ...(set.kept !== undefined ? { kept: set.kept } : {}),
      ...(remindAt !== undefined ? { remindAt } : {}),
      ...(remindAt ? { pushTitle: t("notifications.reminder", "Reminder"), label: target.label } : {}),
    }));
  }, [change, t]);

  const finish = useCallback((id: string) =>
    change((keeps) => keeps.filter((keep) => keep.id !== id), () => finishNotificationKeep(id)), [change]);

  const seeing = useRef(new Set<string>());
  /** Looked at: it stops counting on the bell and stays until Done. */
  const seen = useCallback((id: string) => {
    const keep = queryClient.getQueryData<KeptNotification[]>(queryKey)?.find((entry) => entry.id === id);
    if (!keep?.alert || seeing.current.has(id)) return;
    seeing.current.add(id);
    void change(
      (keeps) => keeps.map((entry) => (entry.id === id ? { ...entry, alert: false } : entry)),
      () => markNotificationAsRead(id),
    ).finally(() => seeing.current.delete(id));
  }, [change, queryClient, queryKey]);

  /** Mark all read: reminders stop counting, For later is untouched. */
  const seenAll = useCallback(() => {
    queryClient.setQueryData<KeptNotification[]>(queryKey, (keeps) => keeps?.map((keep) => ({ ...keep, alert: false })));
  }, [queryClient, queryKey]);

  /** Read again, joining a read already on its way. */
  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false });
  }, [queryClient, queryKey]);

  return { keeps: data, ready: isSuccess, settled: !wallet || !isPending, save, finish, seen, seenAll, refresh };
}

export type NotificationKeepActions = Pick<ReturnType<typeof useNotificationKeeps>, "save" | "finish">;
