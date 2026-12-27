import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuthActions } from "../context/AuthContext";
import { AuthService } from "../services/auth.service";
import { getAccountProfile } from "../services/user.service";
import { toastError, toastSuccess } from "../libs/toast";
import { HiddenListFullError, cardKey, readHiddenCards, withHiddenCards } from "../libs/hidden-cards";

type Card = { chainId: number; tokenId: string };
const EMPTY: Set<string> = new Set();

/**
 * The cards a profile took off its Cards tab, plus (on your own profile) a
 * way to remove or bring back one or several at once. Twin of riftn-web use-hidden-cards.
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

  /** Resolves true once saved. */
  const setHidden = useCallback(async (cards: Card | Card[], hide: boolean): Promise<boolean> => {
    if (!addr || saving) return false;
    const keys = [cards].flat().map(cardKey);
    const apply = (set: Set<string>) => {
      const out = new Set(set);
      for (const key of keys) if (hide) out.add(key); else out.delete(key);
      return out;
    };
    const before = hidden;
    const optimistic = apply(before);
    queryClient.setQueryData(queryKey, optimistic);
    setSaving(true);
    try {
      const account = await getAccountProfile(addr);
      const customs = account?.customs as Record<string, unknown> | undefined;
      const next = apply(readHiddenCards(customs));
      const merged = withHiddenCards(customs, next);
      await AuthService.updateProfile({ customs: JSON.stringify(merged) });
      await patchUser({ customs: merged } as any);
      queryClient.setQueryData(queryKey, next);
      toastSuccess(hide
        ? t("cards.removedFromList", { defaultValue: "Removed from your list" })
        : t("cards.backOnList", { defaultValue: "Back on your list" }));
      return true;
    } catch (error) {
      queryClient.setQueryData(queryKey, before);
      toastError(error instanceof HiddenListFullError
        ? t("cards.hiddenListFull", { defaultValue: "Your hidden list is full. Bring some posts back first." })
        : t("cards.listSaveFailed", { defaultValue: "Could not save that. Try again." }));
      return false;
    } finally {
      setSaving(false);
    }
  }, [addr, saving, hidden, queryClient, queryKey, patchUser, t]);

  return { hidden, setHidden, saving };
}
