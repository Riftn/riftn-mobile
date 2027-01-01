/**
 * Privacy: whether a stream may greet this person by name when they come in.
 * Off until they turn it on, and kept by the server, because it is the server
 * that tells the room. Hidden on a server that has no such thing. The twin of
 * dehubweb src/components/app/settings/LiveEntranceSetting.tsx.
 */
import React from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toastError } from "../../libs";
import { getEntrance, isMissing, setEntrance } from "../../services/overlay-packs.service";
import { SettingsAnchor } from "./SettingsAnchor";
import { SettingsToggleRow } from "./SettingsPrimitives";

export default function LiveEntranceRow({ address }: { address?: string | null }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const key = ["live-entrance", address ?? ""];
  const { data, isSuccess } = useQuery({ queryKey: key, queryFn: getEntrance, enabled: !!address, staleTime: 5 * 60_000, retry: (n, err) => !isMissing(err) && n < 2 });
  const save = useMutation({
    mutationFn: setEntrance,
    onSuccess: (show) => queryClient.setQueryData(key, show),
    onError: () => toastError(t("settings.failedUpdateSetting")),
  });
  if (!isSuccess) return null;
  return (
    <SettingsAnchor id="live-entrance">
      <SettingsToggleRow
        icon="LogIn"
        label={t("liveOverlay.fx.announceMe")}
        info={t("liveOverlay.fx.announceMeInfo")}
        value={save.isPending ? save.variables : data}
        busy={save.isPending}
        onValueChange={(next) => save.mutate(next)}
      />
    </SettingsAnchor>
  );
}
