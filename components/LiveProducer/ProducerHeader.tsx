import React, { memo, useCallback } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { useTranslation } from "react-i18next";
import X from "lucide-react-native/dist/esm/icons/x";
import ChevronDown from "lucide-react-native/dist/esm/icons/chevron-down";
import { Eye } from "../ui/cut-icons";
import { Mic } from "../ui/cut-icons";
import { MicOff } from "../ui/cut-icons";
import SignalLow from "lucide-react-native/dist/esm/icons/signal-low";
import { Video } from "../ui/cut-icons";
import { VideoOff } from "../ui/cut-icons";

import { ReplayRoomText } from '../Allowance/AllowanceWarnings';
import { formatCount } from '../../libs/format-count';
type Stage =
  | "idle"
  | "creating"
  | "ready"
  | "starting"
  | "live"
  | "ending"
  | "ended";

interface ProducerHeaderProps {
  stage: Stage;
  startTimestamp: number | null;
  keepsWhole: boolean;
  bitrateKbps?: number;
  viewers: number;
  monitor?: boolean;
  /**
   * The outgoing picture has collapsed — viewers are on a frozen frame while
   * the preview beside this stays perfect. See LiveProducerScreen for how it
   * is decided.
   */
  starved?: boolean;
  micMuted: boolean;
  cameraOff: boolean;
  startingHint?: string;
  onShowViewers: () => void;
  onRequestClose: () => void;
  onRequestEndConfirmation: () => void;
}

const ProducerHeader: React.FC<ProducerHeaderProps> = ({
  stage,
  startTimestamp,
  keepsWhole,
  bitrateKbps,
  viewers,
  monitor,
  starved,
  micMuted,
  cameraOff,
  startingHint,
  onShowViewers,
  onRequestClose,
  onRequestEndConfirmation,
}) => {
  const { t } = useTranslation();

  const isLive = stage === "live";
  const isStarting = stage === "starting";
  const isEnding = stage === "ending";

  const handlePressClose = useCallback(() => {
    if (isLive || isStarting || isEnding) {
      onRequestEndConfirmation();
    } else {
      onRequestClose();
    }
  }, [isLive, isStarting, isEnding, onRequestClose, onRequestEndConfirmation]);

  const statusLabel = isStarting ? t("live.statusSettingUp")
    : isEnding ? t("live.statusEnding")
    : stage === "ready" ? t("live.statusReady") : "";

  if (isLive) {
    return (
      <View className="px-3 pt-2" pointerEvents="box-none">
        <View className="flex-row items-center justify-between" pointerEvents="box-none">
          <TouchableOpacity onPress={onShowViewers} className="min-w-11 h-11 flex-row items-center gap-1.5 px-1"
            accessibilityRole="button" accessibilityLabel={t("liveAudience.viewers", "Viewers")}>
            <Eye size={18} color="#fff" />
            {viewers > 0 && <Text className="text-sm font-semibold text-white">{formatCount(viewers)}</Text>}
          </TouchableOpacity>
          <View pointerEvents="none" className="flex-row items-center gap-2">
            {cameraOff && !monitor && <VideoOff size={17} color="#fff" />}
            {micMuted && !monitor && <MicOff size={17} color="#fff" />}
          </View>
          <TouchableOpacity onPress={handlePressClose} className="w-11 h-11 items-center justify-center"
            accessibilityRole="button" accessibilityLabel={monitor ? t("common.close") : t("postOptions.endStream")}>
            {monitor ? <ChevronDown size={22} color="#fff" /> : <X size={22} color="#fff" />}
          </TouchableOpacity>
        </View>
        <ReplayRoomText since={startTimestamp} kbps={bitrateKbps} whole={keepsWhole} />
        {starved && (
          <View className="flex-row items-start mt-1.5 mx-3 gap-1.5">
            <SignalLow color="#FBBF24" size={12} />
            <Text className="flex-1 text-white text-[11px] leading-[15px]">{t("live.uploadStarved")}</Text>
          </View>
        )}
      </View>
    );
  }

  return (
    <View
      className="px-4 pb-2"
      // Flat: the root SafeAreaView already pays the status bar and the hook
      // reports it again, so this header sat a full band too low.
      style={{ paddingTop: 12 }}
      pointerEvents="box-none"
    >
      <View className="flex-row items-center" pointerEvents="box-none">
        <TouchableOpacity
          onPress={handlePressClose}
          activeOpacity={0.8}
          hitSlop={8}
          className="w-10 h-10 rounded-xl items-center justify-center bg-zinc-900/60"
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
        >
          <ChevronDown color="#fff" size={18} />
        </TouchableOpacity>

        {statusLabel ? (
          <View className="flex-row items-center ml-3 bg-zinc-900/60 rounded-xl px-3 py-1.5">
            <View className="w-2 h-2 rounded-full bg-white/40 mr-1.5" />
            <Text className="text-white font-bold text-[11px] tracking-wider">
              {statusLabel}
            </Text>
          </View>
        ) : null}

        {isStarting && startingHint ? (
          <Text
            className="text-white/50 text-[10px] ml-2 flex-1"
            numberOfLines={1}
          >
            {startingHint}
          </Text>
        ) : (
          <View className="flex-1" />
        )}

        <View className="flex-row items-center gap-2">
          {cameraOff ? (
            <VideoOff color="rgba(255,255,255,0.45)" size={14} />
          ) : (
            <Video color="#fff" size={14} />
          )}
          {micMuted ? (
            <MicOff color="rgba(255,255,255,0.45)" size={14} />
          ) : (
            <Mic color="#fff" size={14} />
          )}
        </View>
      </View>
    </View>
  );
};

export default memo(ProducerHeader);
