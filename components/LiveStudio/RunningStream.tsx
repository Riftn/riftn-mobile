/**
 * The creator's live that is on air, with End stream. OBS and consoles have no
 * Riftn controls of their own, so this screen is where such a live is ended.
 * The twin of dehubweb's RunningStream.
 */
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ConfirmModal from "../common/ConfirmModal";
import { KitButton, PageSection } from "../page/PageKit";
import { getRunningStreamId, updateStreamSettings } from "../../services/live.service";
import { toastError } from "../../libs";

export const RunningStream = React.memo(function RunningStream({ address }: { address: string | null | undefined }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [ending, setEnding] = useState(false);
  const queryKey = ["running-stream", address];
  const { data: streamId } = useQuery({
    queryKey,
    queryFn: () => getRunningStreamId(address!),
    enabled: !!address,
    refetchInterval: 20_000,
  });
  if (!streamId) return null;

  const end = async () => {
    setEnding(true);
    try {
      await updateStreamSettings(streamId, { status: "ended" });
      setConfirming(false);
      queryClient.setQueryData(queryKey, null);
    } catch (e: any) {
      toastError(e?.message || t("goLive.failedToUpdateSettings"));
    } finally {
      setEnding(false);
    }
  };

  return (
    <>
      <PageSection
        title={t("liveShop.onAir")}
        action={<KitButton variant="quiet" danger label={t("postOptions.endStream")} onPress={() => setConfirming(true)} />}
      />
      <ConfirmModal
        visible={confirming}
        title={t("goLive.endStreamConfirmTitle")}
        description={t("goLive.endStreamConfirmBody")}
        confirmText={t("postOptions.endStream")}
        confirmKind="danger"
        loading={ending}
        onConfirm={() => void end()}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
});
