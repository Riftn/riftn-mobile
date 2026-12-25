/**
 * "Delete this post?" When you hold all 1,000 of its fractions, a tick offers
 * to delete those too. Off by default: then they stay in your wallet.
 */
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useDeleteFractions, useWholePost } from "../../hooks/useDeleteFractions";
import { markPostDeleted } from "../../libs/deleted-posts-store";
import { toastError, toastSuccess } from "../../libs/toast";
import { deletePost, modDeletePost } from "../../services/nft.service";
import TickRow from "../ui/TickRow";
import ConfirmModal from "./ConfirmModal";

const DeletePostConfirm: React.FC<{
  visible: boolean;
  tokenId: string | number | null | undefined;
  onCancel: () => void;
  onDeleted: () => void;
  /** Someone else's post, taken down by a moderator. */
  moderator?: boolean;
}> = ({ visible, tokenId, onCancel, onDeleted, moderator }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const whole = useWholePost(tokenId, visible && !moderator);
  const fractions = useDeleteFractions();
  const [also, setAlso] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) return;
    setAlso(false);
    setSure(false);
  }, [visible]);
  const both = !!whole && also;

  const confirm = async () => {
    if (tokenId == null || (both && !sure)) return;
    setBusy(true);
    try {
      if (both) {
        try {
          await fractions.check(whole);
        } catch (err) {
          const message = fractions.explain(err);
          if (message) toastError(message);
          return;
        }
      }
      await (moderator ? modDeletePost(tokenId) : deletePost(tokenId));
      // The post goes first: once its fractions sit at the burn address they
      // count as held by someone else, and the server would refuse the delete.
      const cleared = !both || (await fractions.remove(whole).then(() => true, (err) => {
        console.error("[DeletePostConfirm] fractions", err);
        return false;
      }));
      await markPostDeleted(tokenId);
      void queryClient.invalidateQueries({ queryKey: ["fraction-portfolio"] });
      if (cleared) toastSuccess(t("postOptions.postDeleted"));
      else toastError(t("fractions.delLater", { defaultValue: "Post deleted, but its fractions are still yours. You can delete them from your collection." }));
      onDeleted();
    } catch (e) {
      console.error("[DeletePostConfirm] delete error", e);
      // People who bought fractions earn from the post for as long as they hold.
      toastError((e as { code?: string })?.code === "FRACTION_HOLDERS"
        ? t("postOptions.deleteBlockedHolders")
        : t("postOptions.postDeleteFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmModal
      visible={visible}
      title={t("postOptions.deleteConfirmTitle")}
      description={moderator ? t("modDelete.postBody") : t("postOptions.deleteConfirmDesc")}
      confirmText={both ? t("fractions.delBoth", { defaultValue: "Delete both" }) : t("common.delete")}
      cancelText={t("common.cancel")}
      confirmKind="danger"
      confirmDisabled={both && !sure}
      loading={busy}
      onConfirm={() => void confirm()}
      onCancel={onCancel}
    >
      {whole ? (
        <View style={{ marginTop: 14, gap: 4 }}>
          <TickRow
            boxed
            checked={also}
            onChange={(on) => { setAlso(on); setSure(false); }}
            disabled={busy}
            label={t("fractions.delAlso", { defaultValue: "Delete its 1,000 fractions too" })}
            hint={t("fractions.delAlsoHint", { defaultValue: "You own all of them. Leave this off to keep them in your collection." })}
            testID="delete-fractions-too"
          />
          {both ? (
            <View style={{ paddingHorizontal: 13 }}>
              <TickRow
                checked={sure}
                onChange={setSure}
                disabled={busy}
                label={t("fractions.delSure", { defaultValue: "I understand this can’t be undone" })}
                testID="delete-fractions-sure"
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </ConfirmModal>
  );
};

export default DeletePostConfirm;
