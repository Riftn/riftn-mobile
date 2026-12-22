import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuthActions } from "../context/AuthContext";
import { AuthService } from "../services/auth.service";
import { getAccountProfile } from "../services/user.service";
import { toastError, toastSuccess } from "../libs/toast";
import { cardKey, readHiddenCards, withHiddenCards } from "../libs/hidden-cards";

const EMPTY: Set<string> = new Set();

/**
 * The cards a profile took off its Cards tab, plus (on your own profile) a
 * way to remove one or bring it back. Twin of riftn-web use-hidden-cards.
 * Saves by merging into a fresh copy of customs so no other setting is lost.
 */
export function useHiddenCards(address: string | null | undefined) {
  const { t } = useTranslation();
  const { patchUser } = useAuthActions();
  const queryClient = useQueryClient();
  const addr = address?.toLowerCase() || null;
  const queryKey = useMemo(() => ["hidden-cards", addr] as const, [addr]);
  const { data } = useQuery({
    queryKey,
    enabled: !!addr,
    staleTime: 60_000,
    queryFn: async () => readHiddenCards((await getAccountProfile(addr as string))?.customs as Record<string, unknown> | undefined),
  });
  const hidden = data ?? EMPTY;
  const [saving, setSaving] = useState(false);

  const setHidden = useCallback(async (card: { chainId: number; tokenId: string }, hide: boolean) => {
    if (!addr || saving) return;
    const key = cardKey(card);
    const before = hidden;
    const optimistic = new Set(before);
    if (hide) optimistic.add(key); else optimistic.delete(key);
    queryClient.setQueryData(queryKey, optimistic);
    setSaving(true);
    try {
      const account = await getAccountProfile(addr);
      const customs = account?.customs as Record<string, unknown> | undefined;
      const next = readHiddenCards(customs);
      if (hide) next.add(key); else next.delete(key);
      const merged = withHiddenCards(customs, next);
      await AuthService.updateProfile({ customs: JSON.stringify(merged) });
      await patchUser({ customs: merged } as any);
      queryClient.setQueryData(queryKey, next);
      toastSuccess(hide
        ? t("cards.removedFromList", { defaultValue: "Removed from your list" })
        : t("cards.backOnList", { defaultValue: "Back on your list" }));
    } catch {
      queryClient.setQueryData(queryKey, before);
      toastError(t("cards.listSaveFailed", { defaultValue: "Could not save that. Try again." }));
    } finally {
      setSaving(false);
    }
  }, [addr, saving, hidden, queryClient, queryKey, patchUser, t]);

  return { hidden, setHidden, saving };
}
