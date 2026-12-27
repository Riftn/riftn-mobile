import { useTranslation as _useCopy } from 'react-i18next';
/**
 * Stage reminders (mobile)
 * ========================
 * One row per (stage, wallet): "tell me when this starts". A mirror of
 * dehubweb's `useStageReminder`, against the same table.
 *
 * Until this existed a phone user could not set a reminder at all — the bell
 * was web-only — so every mobile-only account was structurally unreachable by
 * the stage notifications the server has been writing since #264. The rows also
 * feed web's pre-audience, so a reminder set here shows that wallet in the
 * room's crowd the moment the host goes live.
 *
 * Both writes carry the wallet header: DELETE has always been gated on
 * `get_request_wallet_address()`, and INSERT becomes gated by
 * 20260819180000_stage_write_policies.sql. Without it the un-remind silently
 * does nothing — the row stays and the bell springs back on the next refetch.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../services/supabase";
import { useUser } from "../context/AuthContext";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { toastError, toastSuccess } from "../libs/toast";
import { createLogger } from "../libs/logger";
import { getAccountSummaries } from "../services/user.service";

const log = createLogger("useStageReminder");

export const stageReminderKeys = {
  all: ["stage-reminders"] as const,
  /** Keyed by wallet so switching accounts cannot serve the previous one's row. */
  forStage: (spaceId: string, wallet?: string | null) =>
    [...stageReminderKeys.all, spaceId, wallet?.toLowerCase() ?? null] as const,
  faces: (spaceId: string) => [...stageReminderKeys.all, "faces", spaceId] as const,
};

export function useStageReminder(spaceId: string | undefined) {
  const { t: _copy } = _useCopy();
  // One of these per stage card: read the user alone, not the whole auth
  // context, which also changes with the wallet provider and balances.
  const user = useUser();
  const walletAddress = user?.walletAddress || user?.address || "";
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: stageReminderKeys.forStage(spaceId ?? "", walletAddress),
    enabled: !!spaceId && !!walletAddress,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("stage_reminders")
        .select("id")
        .eq("space_id", spaceId!)
        .eq("wallet_address", walletAddress.toLowerCase())
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const ownKey = stageReminderKeys.forStage(spaceId ?? "", walletAddress);
  const facesKey = stageReminderKeys.faces(spaceId ?? "");
  const toggle = useMutation({
    // The bell, the faces and the number answer the tap; saving catches up.
    onMutate: async (next: boolean) => {
      if (!spaceId || !walletAddress) return undefined;
      const me = walletAddress.toLowerCase();
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ownKey, exact: true }),
        queryClient.cancelQueries({ queryKey: facesKey, exact: true }),
      ]);
      const own = queryClient.getQueryData<{ id: string } | null>(ownKey);
      const roster = queryClient.getQueryData<StageReminderRoster>(facesKey);
      queryClient.setQueryData(ownKey, next ? { id: `mine-${spaceId}` } : null);
      if (roster && !!own !== next) {
        const others = roster.faces.filter((face) => face.address.toLowerCase() !== me);
        const mine = { address: me, username: user?.username?.replace(/^@+/, "") || undefined, avatarUrl: user?.avatarImageUrl || undefined };
        queryClient.setQueryData<StageReminderRoster>(facesKey, {
          faces: next && others.length < FACES_SHOWN ? [...others, mine] : others,
          total: Math.max(0, roster.total + (next ? 1 : -1)),
        });
      }
      return { own, roster };
    },
    mutationFn: async (next: boolean): Promise<boolean | undefined> => {
      if (!spaceId || !walletAddress) return undefined;
      if (!next) {
        const { error } = await withWalletHeader(
          supabase
            .from("stage_reminders")
            .delete()
            .eq("space_id", spaceId)
            .eq("wallet_address", walletAddress.toLowerCase()),
          walletAddress,
        );
        if (error) throw error;
        return false;
      }
      const { error } = await withWalletHeader(
        supabase
          .from("stage_reminders")
          .insert({ space_id: spaceId, wallet_address: walletAddress.toLowerCase() }),
        walletAddress,
      );
      if (error) throw error;
      return true;
    },
    onSuccess: (nowSet) => {
      if (nowSet === true) toastSuccess(_copy("copy.f0199bd77184", { defaultValue: "Reminder set. You'll be told when it starts" }));
      if (nowSet === false) toastSuccess(_copy("copy.b2afd441461d", { defaultValue: "Reminder removed" }));
    },
    onError: (err, _next, before) => {
      if (before) {
        queryClient.setQueryData(ownKey, before.own ?? null);
        if (before.roster) queryClient.setQueryData(facesKey, before.roster);
      }
      log.error("Failed to toggle stage reminder:", err);
      toastError(_copy("copy.e7a148aa735e", { defaultValue: "Could not update the reminder" }));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: stageReminderKeys.all }),
  });

  return {
    /** Whether the signed-in wallet holds a reminder for this stage. */
    hasReminder: !!query.data,
    isLoading: query.isLoading,
    canRemind: !!walletAddress,
    /** A second tap while the first is saving is dropped, so the two can't land out of order. */
    toggleReminder: () => { if (!toggle.isPending) toggle.mutate(!query.data); },
  };
}

const NO_FACES: StageReminderFace[] = [];

/** Reminder rows pulled per stage; the total comes from the same query's count. */
const FACE_CANDIDATES = 16;
/** Avatars drawn on a card; anyone beyond this lands in the trailing +N. */
const FACES_SHOWN = 10;

export interface StageReminderFace {
  address: string;
  username?: string;
  avatarUrl?: string;
}

interface StageReminderRoster { faces: StageReminderFace[]; total: number }

/**
 * Who is waiting on a stage: a few faces plus the true total. Mirrors web's
 * `useStageReminderFaces`, but resolves every face with one
 * `/account_info/batch` call instead of a request per address. Order is the
 * order people pressed the bell. A failed lookup keeps the count and drops
 * the faces.
 */
export function useStageReminderFaces(spaceId: string | undefined) {
  const query = useQuery({
    queryKey: stageReminderKeys.faces(spaceId ?? ""),
    enabled: !!spaceId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, count, error } = await supabase
        .from("stage_reminders")
        .select("wallet_address", { count: "exact" })
        .eq("space_id", spaceId!)
        .order("created_at", { ascending: true })
        .limit(FACE_CANDIDATES);
      if (error) throw error;
      const addresses: string[] = (data ?? [])
        .map((row: { wallet_address: string | null }) => row.wallet_address)
        .filter((address): address is string => !!address);
      let faces: StageReminderFace[] = [];
      try {
        const summaries = await getAccountSummaries(addresses);
        const byAddress = new Map(summaries.map((s) => [s.address.toLowerCase(), s]));
        faces = addresses
          .map((address) => byAddress.get(address.toLowerCase()))
          .filter((s): s is NonNullable<typeof s> => !!s && !s.isBanned)
          .map((s) => ({
            address: s.address,
            username: s.username?.replace(/^@+/, "") || undefined,
            avatarUrl: s.avatarImageUrl || undefined,
          }));
      } catch (err) {
        log.warn("Could not resolve stage reminder faces:", err);
      }
      return { faces: faces.slice(0, FACES_SHOWN), total: count ?? 0 };
    },
  });

  return { faces: query.data?.faces ?? NO_FACES, total: query.data?.total ?? 0 };
}
