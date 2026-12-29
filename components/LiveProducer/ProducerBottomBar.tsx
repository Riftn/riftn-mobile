import React, { memo, useCallback, useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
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
import { SettingsToggleRow } from "../Settings/SettingsPrimitives";
import MessageCircle from "lucide-react-native/dist/esm/icons/message-circle";
import ShoppingBag from "lucide-react-native/dist/esm/icons/shopping-bag";
import { X } from "../ui/cut-icons";
import GlassModal from "../ui/GlassModal";
import SheetTitle from "../ui/SheetTitle";
import SheetRow from "../ui/SheetRow";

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
  compact?: boolean;
  coHost?: React.ReactNode;
  onOpenShop?: () => void;
  liveChat?: { enabled: boolean; updating: boolean; toggle: () => void };
  monitor?: boolean;
}

const CIRCLE = "w-12 h-12 rounded-xl items-center justify-center";
const QUICK = "w-11 h-11 items-center justify-center";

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
  coHost,
  liveChat,
  onOpenShop,
  monitor,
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
    const choose = (action: () => void) => {
      setMoreOpen(false);
      action();
    };
    return (
      <View className="flex-row items-center gap-1" pointerEvents="box-none">
        {coHost}
        {canToggleCamera && !screenOnly && !screenSharing && !cameraOff ? (
          <TouchableOpacity onPress={onFlipCamera} className={QUICK} accessibilityRole="button" accessibilityLabel={t("calls.flip")}>
            <Icon name="SwitchCamera" color="#fff" size={22} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity onPress={() => setMoreOpen(true)} disabled={!isLive} className={QUICK}
          accessibilityRole="button" accessibilityLabel={t("live.moreTools", "More")} accessibilityState={{ expanded: moreOpen }}>
          <Ellipsis color="#fff" size={22} />
        </TouchableOpacity>
        <GlassModal visible={isLive && moreOpen} onClose={() => setMoreOpen(false)} presentation="bottom" scrollable maxHeight="78%">
          <View className="flex-row items-center pr-2">
            <View className="flex-1"><SheetTitle>{t("live.moreTools", "More")}</SheetTitle></View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.close")}
              className={QUICK} onPress={() => setMoreOpen(false)}>
              <X size={20} color="#fff" />
            </TouchableOpacity>
          </View>
          {canToggleMic && !systemMic && <SheetRow icon={micMuted ? <MicOff size={20} /> : <Mic size={20} />}
            label={micMuted ? t("live.unmuteMic") : t("live.muteMic")} onPress={() => choose(onToggleMic)} />}
          {canToggleCamera && !screenOnly && <SheetRow icon={cameraOff ? <VideoOff size={20} /> : <Video size={20} />}
            label={cameraOff ? t("live.cameraOn") : t("live.cameraOffAction")} onPress={() => choose(onToggleCamera)} />}
          {liveChat && <SettingsToggleRow icon={<MessageCircle size={20} color="#fff" />} label={t("liveStudio.groups.chat")}
            value={liveChat.enabled} disabled={liveChat.updating} onValueChange={liveChat.toggle} />}
          {onOpenLooks && <SheetRow icon={<Palette size={20} color="#fff" />} label={t("videoLooks.button")}
            opens onPress={() => choose(onOpenLooks)} />}
          {onOpenStudio && <SheetRow icon={<Clapperboard size={20} color="#fff" />} label={t("studioDeck.phone.title")}
            opens onPress={() => choose(onOpenStudio)} />}
          {onOpenShop && <SheetRow icon={<ShoppingBag size={20} color="#fff" />} label={t("live.shopTitle")}
            opens onPress={() => choose(onOpenShop)} />}
          {onToggleScreenShare && <SheetRow icon={<ScreenShare size={20} color="#fff" />}
            label={screenShareLabel} onPress={() => choose(onToggleScreenShare)} />}
          {monitor && <SheetRow icon={<Radio size={20} color="#fff" />} label={t("postOptions.endStream")}
            danger onPress={() => choose(handleEnd)} />}
        </GlassModal>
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
            style={{ opacity: isLive ? 1 : 0.5 }}
            accessibilityRole="button"
            accessibilityState={{ selected: !!screenSharing, disabled: !isLive }}
          >
            <ScreenShare color="#fff" size={20} />
            <Text className="ml-1.5 text-xs font-semibold text-white">
              {screenShareLabel}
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
