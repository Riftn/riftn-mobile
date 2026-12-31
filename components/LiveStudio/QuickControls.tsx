/**
 * Quick controls on a phone: the switches a creator reaches for mid-stream.
 * Each holds for everyone at once — every viewer's app and the OBS page — and
 * stays as set until flipped back. The twin of dehubweb's QuickControls.
 */
import React from "react";
import { Text, View } from "react-native";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toastError } from "../../libs";
import { getMyOverlay, setMyControls, type CreatorOverlay } from "../../services/live.service";
import { parseControls, type OverlayControls } from "../../libs/live-overlay/types";

const MY_OVERLAY_KEY = ["my-overlay"] as const;

const SWITCHES: Array<keyof OverlayControls> = ["alertsPaused", "soundsMuted", "readAloudMuted", "recordingOff"];

/** Flips one switch at once, and back if the server says no. */
function useFlipControl(queryKey: readonly unknown[], controls: OverlayControls) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: Partial<OverlayControls>) => setMyControls(change),
    onMutate: (change) => {
      const previous = queryClient.getQueryData<CreatorOverlay>(queryKey);
      queryClient.setQueryData<CreatorOverlay>(queryKey, (prev) => (prev ? { ...prev, controls: { ...controls, ...change } } : prev));
      return { previous };
    },
    onSuccess: (saved) =>
      queryClient.setQueryData<CreatorOverlay>(queryKey, (prev) => (prev ? { ...prev, controls: saved.controls, version: saved.version } : saved)),
    onError: (_err, _change, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      toastError(t("liveStudio.controls.failed"));
    },
  });
}

/** The recording switch on its own, for the live settings before going live. Off limits until the saved choice is known. */
export function RecordingOffSwitch() {
  const { t } = useTranslation();
  const { data } = useQuery({ queryKey: MY_OVERLAY_KEY, queryFn: getMyOverlay, staleTime: 30_000 });
  const controls = parseControls(data?.controls);
  const flip = useFlipControl(MY_OVERLAY_KEY, controls);
  return (
    <CustomSwitch
      value={!!controls.recordingOff}
      disabled={!data || flip.isPending}
      onValueChange={(on) => flip.mutate({ recordingOff: on })}
      accessibilityLabel={t("liveStudio.controls.recordingOff")}
    />
  );
}

// Memoised: the studio screen re-renders on every drag frame and key typed in
// its overlay editor, and this section's props do not change with those.
export const QuickControls = React.memo(function QuickControls({ overlay, queryKey }: { overlay: CreatorOverlay; queryKey: readonly unknown[] }) {
  const { t } = useTranslation();
  const controls = parseControls(overlay.controls);
  const flip = useFlipControl(queryKey, controls);

  return (
    <View className="gap-3">
      {SWITCHES.map((key) => (
        <SwitchLine key={key} className="flex-row items-center justify-between gap-4">
          <Text className="flex-1 text-white text-sm font-medium">{t(`liveStudio.controls.${key}`)}</Text>
          <CustomSwitch
            value={!!controls[key]}
            disabled={flip.isPending}
            onValueChange={(on) => flip.mutate({ [key]: on })}
            accessibilityLabel={t(`liveStudio.controls.${key}`)}
          />
        </SwitchLine>
      ))}
    </View>
  );
});
