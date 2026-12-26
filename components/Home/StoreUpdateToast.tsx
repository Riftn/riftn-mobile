import React from "react";
import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";

import GlassToast from "../ui/GlassToast";
import { useActiveScreenEffect } from "../../hooks/useScreenActivity";
import { bootRevealed } from "../../libs/bootReveal";
import { noticeOnScreen } from "../../libs/toast";
import { dismissStoreUpdate, openStoreListing, snoozeStoreUpdate, useStoreUpdate } from "../../libs/storeUpdate";

const TOAST_ID = "store-update";
const STAY_MS = 15_000;
// Let Home settle first, and look again this often while something else is up.
const DELAY_MS = 2_500;

export const StoreUpdateNotice: React.FC<{ version: string }> = ({ version }) => {
  const { t } = useTranslation();
  const store = Platform.OS === "ios" ? t("reviewCard.appStore", "App Store") : t("reviewCard.googlePlay", "Google Play");

  return (
    <GlassToast
      title={t("storeUpdate.title")}
      description={t("storeUpdate.body", { version, store })}
      onClose={() => {
        dismissStoreUpdate();
        toast.dismiss(TOAST_ID);
      }}
      actionLabel={t("storeUpdate.update")}
      onActionPress={() => {
        toast.dismiss(TOAST_ID);
        void openStoreListing();
      }}
    />
  );
};

/**
 * "Update available": the shared toast, raised on Home when the App Store or
 * Google Play has a newer build than the one installed (libs/storeUpdate).
 * Closing or swiping it away hides that version for good. Leaving it to time
 * out, or pressing Update, only hides it until the app is next opened.
 */
const StoreUpdateToast: React.FC = () => {
  const version = useStoreUpdate();

  useActiveScreenEffect(() => {
    if (!version) return;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      // One toast shows at a time, so raising this now would wipe the other.
      if (!bootRevealed || noticeOnScreen()) {
        timer = setTimeout(attempt, DELAY_MS);
        return;
      }
      toast.custom(<StoreUpdateNotice version={version} />, {
        id: TOAST_ID,
        duration: STAY_MS,
        onDismiss: dismissStoreUpdate,
        onAutoClose: snoozeStoreUpdate,
      });
    };
    timer = setTimeout(attempt, DELAY_MS);
    return () => clearTimeout(timer);
  }, [version]);

  return null;
};

export default StoreUpdateToast;
