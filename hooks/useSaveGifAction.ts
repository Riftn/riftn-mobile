import { useTranslation } from "react-i18next";
import { useUser } from "../context/AuthContext";
import { SAVED_GIFS_MAX, getSavedGifs, saveSavedGifs } from "../libs/savedGifs";
import { toastError, toastSuccess } from "../libs/toast";

/** Builds the "Save GIF" row for message and comment menus. Null when there is no GIF or nobody is signed in. */
export function useSaveGifAction() {
  const { t } = useTranslation();
  const user = useUser() as { walletAddress?: string; address?: string } | null;
  const wallet = user?.walletAddress || user?.address || null;
  return (url: string | null | undefined) => {
    if (!wallet || !url || !/^https:\/\//i.test(url)) return null;
    const saved = getSavedGifs(wallet).includes(url);
    return {
      icon: saved ? "X" as const : "ImagePlus" as const,
      label: saved ? t("savedGifs.remove") : t("savedGifs.save"),
      onPress: () => {
        const list = getSavedGifs(wallet);
        if (saved) {
          saveSavedGifs(list.filter((item) => item !== url), wallet);
          toastSuccess(t("savedGifs.removed"));
        } else if (list.length >= SAVED_GIFS_MAX) {
          toastError(t("savedGifs.full", { max: SAVED_GIFS_MAX }));
        } else {
          saveSavedGifs([url, ...list], wallet);
          toastSuccess(t("savedGifs.added"));
        }
      },
    };
  };
}
