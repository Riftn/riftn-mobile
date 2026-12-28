import React, { memo, useCallback, useState } from "react";
import { View, Text, TouchableOpacity, Image } from "react-native";
import { useTranslation } from "react-i18next";
import { Radio } from "../ui/cut-icons";
import { Video } from "../ui/cut-icons";
import { VideoOff } from "../ui/cut-icons";
import { Mic } from "../ui/cut-icons";
import { MicOff } from "../ui/cut-icons";
import Icon from "../ui/Icon";
import Server from "lucide-react-native/dist/esm/icons/server";
import Palette from "lucide-react-native/dist/esm/icons/palette";
import Clapperboard from "lucide-react-native/dist/esm/icons/clapperboard";
import ScreenShare from "lucide-react-native/dist/esm/icons/screen-share";
import Ellipsis from "lucide-react-native/dist/esm/icons/ellipsis";
import { SettingsOptionModal } from "../Settings/SettingsPrimitives";

type Stage =
  | "idle"
  | "creating"
  | "ready"
  | "starting"
  | "live"
  | "ending"
  | "ended";

interface ProducerBottomBarProps {
  stage: Stage;
  onStart: () => void;
  onEnd: () => void;
  micMuted: boolean;
  cameraOff: boolean;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  externalMode: boolean;
  onToggleExternal: () => void;
  startDisabled?: boolean;
  canToggleCamera?: boolean;
  canToggleMic?: boolean;
  needsInput?: boolean;
  onPreview?: () => void;
  /** Absent on a build with no native looks — the button is then not rendered. */
  onOpenLooks?: () => void;
  looksActive?: boolean;
  /** Absent on a build with no phone studio — the button is then not rendered. */
  onOpenStudio?: () => void;
  studioActive?: boolean;
  /** Absent on a build that cannot share its screen — the button is then not rendered. */
  onToggleScreenShare?: () => void;
  screenSharing?: boolean;
  screenOnly?: boolean;
  systemMic?: boolean;
  /** Live: one slim row of round keys beside the chat box (TikTok style);
   *  everything but flip and end sits under More. */
  compact?: boolean;
}

const CIRCLE = "w-12 h-12 rounded-xl items-center justify-center";
const RIFTN_MARK = require("../../assets/web-icons/dehub-island-logo.png");
/** The slim live row's keys: 44 round, dark, like the viewer's. */
const ROUND = {
  width: 44,
  height: 44,
  borderRadius: 22,
  alignItems: "center" as const,
  justifyContent: "center" as const,
  backgroundColor: "rgba(15,15,18,0.7)",
  borderWidth: 0.5,
  borderColor: "rgba(255,255,255,0.12)",
};
const ROUND_LIT = { backgroundColor: "rgba(255,255,255,0.22)" };

const ProducerBottomBar: React.FC<ProducerBottomBarProps> = ({
  stage,
  onStart,
  onEnd,
  micMuted,
  cameraOff,
  onToggleMic,
  onToggleCamera,
  onFlipCamera,
  externalMode,
  onToggleExternal,
  startDisabled,
  canToggleCamera = true,
  canToggleMic = true,
  needsInput,
  onPreview,
  onOpenLooks,
  looksActive,
  onOpenStudio,
  studioActive,
  onToggleScreenShare,
  screenSharing,
  screenOnly,
  systemMic,
  compact,
}) => {
  const { t } = useTranslation();
  const isLive = stage === "live";
  const isStarting = stage === "starting";
  const isEnding = stage === "ending";
  const isReady = stage === "ready";
  const canStart = isReady && !isStarting && !startDisabled;
  const canEnd = isLive && !isEnding;
  const screenShareLabel = screenSharing
    ? t("live.screenShare.stop", { defaultValue: "Stop sharing screen" })
    : t("live.screenShare.start", { defaultValue: "Share screen" });
  const hideExternalToggle =
    isStarting || isLive || isEnding || stage === "ended";

  const handleStart = useCallback(() => {
    if (canStart) (onPreview ?? onStart)();
  }, [canStart, onPreview, onStart]);

  const handleEnd = useCallback(() => {
    if (canEnd) onEnd();
  }, [canEnd, onEnd]);

  const [moreOpen, setMoreOpen] = useState(false);

  if (compact && (isLive || isEnding)) {
    const options = [
      ...(canToggleMic && !systemMic ? [{ value: "mic", label: micMuted ? t("live.unmuteMic") : t("live.muteMic") }] : []),
      ...(canToggleCamera && !screenOnly ? [{ value: "camera", label: cameraOff ? t("live.cameraOn") : t("live.cameraOffAction") }] : []),
      ...(onOpenLooks ? [{ value: "looks", label: t("videoLooks.button") }] : []),
      ...(onOpenStudio ? [{ value: "studio", label: t("studioDeck.phone.title") }] : []),
      ...(onToggleScreenShare && isLive ? [{ value: "screen", label: screenShareLabel }] : []),
    ];
    const pick = (value: string) => {
      setMoreOpen(false);
      if (value === "mic") onToggleMic();
      else if (value === "camera") onToggleCamera();
      else if (value === "looks") onOpenLooks?.();
      else if (value === "studio") onOpenStudio?.();
      else if (value === "screen") onToggleScreenShare?.();
    };
    // Anything the creator has switched on lights the More key, so a muted
    // mic or a look never hides behind it unnoticed.
    const moreLit = micMuted || cameraOff || !!looksActive || !!studioActive || !!screenSharing;
    return (
      <View className="flex-row items-center" style={{ gap: 8 }} pointerEvents="box-none">
        {canToggleCamera && !screenOnly ? (
          <TouchableOpacity onPress={onFlipCamera} activeOpacity={0.85} style={ROUND} accessibilityRole="button" accessibilityLabel={t("calls.flip")}>
            <Icon name="SwitchCamera" color="#fff" size={20} />
          </TouchableOpacity>
        ) : null}
        {options.length ? (
          <TouchableOpacity onPress={() => setMoreOpen(true)} activeOpacity={0.85} style={[ROUND, moreLit && ROUND_LIT]} accessibilityRole="button" accessibilityLabel={t("live.moreTools", { defaultValue: "More" })}>
            <Ellipsis color="#fff" size={18} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity onPress={handleEnd} disabled={!canEnd} activeOpacity={0.85} style={[ROUND, !canEnd && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel={isEnding ? t("live.ending") : t("postOptions.endStream")}>
          {/* Our mark ends the live, like the power key on other apps. */}
          <Image source={RIFTN_MARK} resizeMode="contain" fadeDuration={0} style={{ width: 34, height: 29, tintColor: "#fff" }} />
        </TouchableOpacity>
        <SettingsOptionModal visible={moreOpen} onClose={() => setMoreOpen(false)} title={t("live.moreTools", { defaultValue: "More" })} value="" options={options} onSelect={pick} />
      </View>
    );
  }

  return (
    <View className="px-4 pb-2" pointerEvents="box-none">
      {/* Controls row: Flip, Mic, Camera, External */}
      {/* Wraps rather than overflows: with looks, studio and the OBS toggle
          all showing before going live, the row is wider than a small phone. */}
      <View className="flex-row flex-wrap items-center justify-center gap-4 mb-3">
        {canToggleCamera && !screenOnly && (
          <TouchableOpacity
            onPress={onFlipCamera}
            activeOpacity={0.8}
            className={`${CIRCLE} bg-zinc-900/60`}
            accessibilityRole="button"
            accessibilityLabel={t("calls.flip")}
          >
            <Icon name="SwitchCamera" color="#fff" size={22} />
          </TouchableOpacity>
        )}

        {canToggleMic && !systemMic && (
          <TouchableOpacity
            onPress={onToggleMic}
            activeOpacity={0.8}
            className={`${CIRCLE} ${
              micMuted ? "bg-white/20" : "bg-zinc-900/60"
            }`}
            accessibilityRole="button"
            accessibilityLabel={micMuted ? t("live.unmuteMic") : t("live.muteMic")}
            accessibilityState={{ selected: micMuted }}
          >
            {micMuted ? (
              <MicOff color="#fff" size={20} />
            ) : (
              <Mic color="#fff" size={20} />
            )}
          </TouchableOpacity>
        )}

        {canToggleCamera && !screenOnly && (
          <TouchableOpacity
            onPress={onToggleCamera}
            activeOpacity={0.8}
            className={`${CIRCLE} ${
              cameraOff ? "bg-white/20" : "bg-zinc-900/60"
            }`}
            accessibilityRole="button"
            accessibilityLabel={cameraOff ? t("live.cameraOn") : t("live.cameraOffAction")}
            accessibilityState={{ selected: cameraOff }}
          >
            {cameraOff ? (
              <VideoOff color="#fff" size={20} />
            ) : (
              <Video color="#fff" size={20} />
            )}
          </TouchableOpacity>
        )}

        {/* Camera looks. Filled while one is on, like mic and camera: it is a
            state the creator has put the picture in, not a control at rest. */}
        {onOpenLooks ? (
          <TouchableOpacity
            onPress={onOpenLooks}
            activeOpacity={0.8}
            className={`${CIRCLE} ${
              looksActive ? "bg-white/20" : "bg-zinc-900/60"
            }`}
            accessibilityRole="button"
            accessibilityLabel={t("videoLooks.button")}
            accessibilityState={{ selected: !!looksActive }}
          >
            <Palette color="#fff" size={20} />
          </TouchableOpacity>
        ) : null}

        {/* The phone studio: scenes, background, image, widgets in the video.
            Filled while any of it is on, for the same reason as looks. */}
        {onOpenStudio ? (
          <TouchableOpacity
            onPress={onOpenStudio}
            activeOpacity={0.8}
            className={`${CIRCLE} ${
              studioActive ? "bg-white/20" : "bg-zinc-900/60"
            }`}
            accessibilityRole="button"
            accessibilityLabel={t("studioDeck.phone.title")}
            accessibilityState={{ selected: !!studioActive }}
          >
            <Clapperboard color="#fff" size={20} />
          </TouchableOpacity>
        ) : null}

        {onToggleScreenShare && !isEnding && stage !== "ended" ? (
          <TouchableOpacity
            onPress={onToggleScreenShare}
            disabled={!isLive}
            activeOpacity={0.8}
            className={`min-h-12 px-3 rounded-[10px] flex-row items-center ${screenSharing ? "bg-white/20" : "bg-zinc-900/60"}`}
            accessibilityRole="button"
            accessibilityState={{ selected: !!screenSharing, disabled: !isLive }}
          >
            <ScreenShare color="#fff" size={20} />
            <Text className="ml-1.5 text-xs font-semibold text-white">
              {isLive ? screenShareLabel : t("upload.goLive") + " → " + screenShareLabel}
            </Text>
          </TouchableOpacity>
        ) : null}

        {/* External mode toggle (only pre-stream). Labelled, not a bare
            glyph: this is the only route to the RTMP details, and a server
            icon between a camera and a microphone reads as neither. */}
        {!screenOnly && !hideExternalToggle ? (
          <TouchableOpacity
            onPress={onToggleExternal}
            activeOpacity={0.8}
            className={`h-12 px-4 rounded-[10px] flex-row items-center justify-center ${
              externalMode ? "bg-white/20" : "bg-zinc-900/60"
            }`}
            accessibilityRole="button"
            accessibilityLabel={t("live.streamFromEncoder")}
            accessibilityState={{ selected: externalMode }}
          >
            <Server color="#fff" size={18} />
            <Text className="text-white text-xs font-semibold ml-1.5">OBS</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Main action: Go Live / End Stream */}
      {isLive || isEnding ? (
        <TouchableOpacity
          onPress={handleEnd}
          activeOpacity={0.9}
          className={`self-center flex-row items-center px-8 h-12 rounded-[10px] ${
            canEnd ? "bg-zinc-900/60 border border-white/20" : "bg-zinc-900/40 border border-white/10 opacity-60"
          }`}
        >
          <Radio color="#fff" size={18} />
          <Text className="text-white font-semibold text-sm ml-2">
            {isEnding ? t("live.ending") : t("postOptions.endStream")}
          </Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          onPress={handleStart}
          activeOpacity={canStart ? 0.9 : 1}
          className={`self-center flex-row items-center px-8 h-12 rounded-xl dark-surface ${
            canStart ? "bg-white" : "bg-white/20"
          }`}
        >
          <Radio color={canStart ? "#09090B" : "rgba(255,255,255,0.5)"} size={18} />
          <Text
            className={`font-bold text-sm ml-2 ${
              canStart ? "text-zinc-950" : "text-white/50"
            }`}
          >
            {isStarting
              ? t("live.settingUp")
              : needsInput
              ? t("goLive.selectDevice")
              : startDisabled
              ? t("settings.preparing")
              : onPreview
              ? t("liveStudio.preview")
              : externalMode
              ? t("live.startExternal")
              : screenOnly ? t("live.screenShare.start") : t("upload.goLive")}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

export default memo(ProducerBottomBar);
