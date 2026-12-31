/**
 * Invite links of your lists. The lists live in your own settings, so people
 * who said yes wait on the server until one of your devices puts them on the
 * list. That happens whenever a screen that shows your lists opens.
 */
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import type { FollowGroup } from "../libs/follow-groups";
import { formatCount } from "../libs/format-count";
import { toastSuccess } from "../libs/toast";
import { getListInvites, listChangesDone, type ListInviteChange } from "../services/list-invites.service";

export const listInvitesKey = (me: string) => ["list-invites", me.toLowerCase()];
/** A list made on another device a moment ago may not be here yet; after a day it is gone. */
const GONE_AFTER_MS = 24 * 60 * 60 * 1000;

/** The lists with these answers in them, and the answers that are dealt with. */
export function applyListAnswers(groups: FollowGroup[], changes: ListInviteChange[], now = Date.now()) {
  const known = new Set(groups.map((g) => g.id));
  const done = changes.filter((c) => known.has(c.listId) || now - c.at > GONE_AFTER_MS);
  let joined = 0;
  const next = groups.map((group) => {
    const mine = done.filter((c) => c.listId === group.id);
    if (!mine.length) return group;
    const members = new Set(group.members);
    for (const { address, joined: yes } of mine) {
      if (yes && !members.has(address)) joined += 1;
      if (yes) members.add(address);
      else members.delete(address);
    }
    return { ...group, members: Array.from(members) };
  });
  return { next, done, joined };
}

export const useListInviteLinks = (me: string) =>
  useQuery({ queryKey: listInvitesKey(me), queryFn: getListInvites, enabled: !!me, staleTime: 30_000, refetchOnMount: "always", retry: false });

/** `ready`: the account's own copy of the lists has been read, so nothing older is saved over it. */
export function useListInvites(me: string, ready: boolean, editGroups: (edit: (groups: FollowGroup[]) => FollowGroup[]) => Promise<void>) {
  const { t } = useTranslation();
  const query = useListInviteLinks(me);
  const changes = query.data?.changes;
  const refetch = query.refetch;

  useEffect(() => {
    if (!ready || !changes?.length) return;
    let result: ReturnType<typeof applyListAnswers> | undefined;
    // Saved first, reported after: a lost report only means the same answer comes again.
    editGroups((groups) => (result = applyListAnswers(groups, changes)).next)
      .then(async () => {
        if (!result?.done.length) return;
        await listChangesDone(result.done);
        if (result.joined) toastSuccess(t("network.invite.joined", { count: result.joined, n: formatCount(result.joined) }));
        void refetch();
      })
      .catch(() => { /* the next visit picks them up */ });
  }, [ready, changes, editGroups, refetch, t]);

  return query;
}
