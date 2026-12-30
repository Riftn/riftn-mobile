/**
 * Which stream cards sit on your own profile (Requests c131a094). The streamer
 * level card is kept in the public `customs` blob under `streamerLevelVisibility`
 * (`hidden`, absent = shown), the same key and values as riftn-web
 * lib/profile-cards. The pet card uses the pet's own `showOnProfile` switch.
 */
import { useCallback, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuthActions, useUser } from "../context/AuthContext";
import { AuthService } from "../services/auth.service";
import { getMyPet, saveMyPet } from "../services/stream-pet.service";
import { getAccount } from "../services/user.service";
import { toastError, toastSuccess, toastWithAction } from "./toast";

export const STREAMER_LEVEL_VISIBILITY_KEY = "streamerLevelVisibility";
export const MY_PET_KEY = ["my-stream-pet"];

export function streamerLevelShown(customs: Record<string, unknown> | null | undefined): boolean {
  return customs?.[STREAMER_LEVEL_VISIBILITY_KEY] !== "hidden";
}

/** The writer's books on their profile. Public `customs`, same key on web and the app; absent = shown. */
export const BOOKS_ROW_VISIBILITY_KEY = "booksRowVisibility";

export function booksRowShown(customs: unknown): boolean {
  return (customs as Record<string, unknown> | null | undefined)?.[BOOKS_ROW_VISIBILITY_KEY] !== "hidden";
}

/** Show or hide the streamer level card on your own profile. */
export const useStreamerLevelVisibility = () => useCardVisibility(STREAMER_LEVEL_VISIBILITY_KEY);

/** Show or hide your books under your profile, for everyone who visits. */
export const useBooksRowVisibility = () => useCardVisibility(BOOKS_ROW_VISIBILITY_KEY);

function useCardVisibility(key: string) {
  const { t } = useTranslation();
  const user = useUser();
  const { patchUser } = useAuthActions();
  const customs = ((user as any)?.customs ?? {}) as Record<string, string>;
  const shown = customs[key] !== "hidden";
  const save = useMutation({
    mutationKey: ["profile-card-visibility", key],
    mutationFn: async (show: boolean) => {
      // Merge into the account's latest customs, not this phone's cached copy:
      // writing the cached copy dropped settings saved elsewhere, and a later
      // save from elsewhere dropped this one, so the card kept coming back.
      let base: Record<string, unknown> = customs;
      try {
        const res: any = await getAccount((user as any)?.username || (user as any)?.address);
        const core = res?.data?.result || res?.result;
        if (core?.customs && typeof core.customs === "object") base = core.customs;
      } catch { /* use the cached copy */ }
      const merged = { ...base, [key]: show ? "shown" : "hidden" };
      await patchUser(() => ({ customs: merged } as any)).catch(() => {});
      try {
        await AuthService.updateProfile({ customs: JSON.stringify(merged) });
      } catch (error) {
        await patchUser(() => ({ customs } as any)).catch(() => {});
        throw error;
      }
      return show;
    },
    // Hiding offers Undo right there: hidden with no way back in sight, it
    // looked gone for good (Requests ea45321a).
    onSuccess: (show) => show
      ? toastSuccess(t("profileCards.shown"))
      : toastWithAction("success", t("profileCards.hidden"), t("common.undo"), () => undoRef.current(true)),
    onError: (error) => toastError(error, t("settings.failedUpdateSetting")),
  });
  const setShown = useCallback((show: boolean) => save.mutate(show), [save]);
  const undoRef = useRef(setShown);
  undoRef.current = setShown;
  return { shown, setShown, saving: save.isPending };
}

/** Show or hide your stream pet on your profile. `hasPet` is false until one hatches. */
export function usePetProfileVisibility(enabled = true) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: MY_PET_KEY, queryFn: getMyPet, staleTime: 30_000, enabled });
  const pet = data?.pet ?? null;
  const save = useMutation({
    mutationFn: (show: boolean) => saveMyPet({ showOnProfile: show }),
    onSuccess: (next, show) => {
      if (next) qc.setQueryData(MY_PET_KEY, (prev: typeof data) => ({ feeders: prev?.feeders ?? [], pet: next }));
      void qc.invalidateQueries({ queryKey: ["creator-pet"] });
      toastSuccess(show ? t("profileCards.shown") : t("profileCards.hidden"));
    },
    onError: (error) => toastError(error, t("settings.failedUpdateSetting")),
  });
  const setShown = useCallback((show: boolean) => save.mutate(show), [save]);
  return { hasPet: !!pet, shown: pet ? pet.showOnProfile : true, setShown, saving: save.isPending };
}
