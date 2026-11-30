import { LIVE_RED } from "../common/LiveDot";
import { useTranslation as _useCopy } from 'react-i18next';
import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { useTranslation } from "react-i18next";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from "react-native-reanimated";
import ChevronDown from "lucide-react-native/dist/esm/icons/chevron-down";
import { Eye } from "../ui/cut-icons";
import { Mic } from "../ui/cut-icons";
import { MicOff } from "../ui/cut-icons";
import SignalLow from "lucide-react-native/dist/esm/icons/signal-low";
import { Video } from "../ui/cut-icons";
import { VideoOff } from "../ui/cut-icons";
import Zap from "lucide-react-native/dist/esm/icons/zap";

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
  viewers: number;
  peakViewers: number;
  likes: number;
  bitrateKbps: number;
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

const formatDuration = (start: number | null): string => {
  if (!start) return "00:00";
  const diff = Date.now() - start;
  const sec = Math.floor(diff / 1000);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60)
    .toString()
    .padStart(2, "0");
  const s = Math.floor(sec % 60)
    .toString()
    .padStart(2, "0");
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
};

/**
 * The running clock. On its own so the one-second tick redraws this one text
 * and not the whole header.
 */
const LiveDuration = ({ start }: { start: number }) => {
  const [, forceUpdate] = useState(0);
  useEffect(() => {
    const id = setInterval(() => forceUpdate((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <Text className="text-white/70 text-[11px] ml-2">
      {formatDuration(start)}
    </Text>
  );
};

const ProducerHeader: React.FC<ProducerHeaderProps> = ({
  stage,
  startTimestamp,
  viewers,
  peakViewers,
  likes,
  bitrateKbps,
  starved,
  micMuted,
  cameraOff,
  startingHint,
  onShowViewers,
  onRequestClose,
  onRequestEndConfirmation,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();

  const isLive = stage === "live";
  const isStarting = stage === "starting";
  const isEnding = stage === "ending";

  // Pulsing dot animation
  const pulseOpacity = useSharedValue(1);
  useEffect(() => {
    if (isLive) {
      pulseOpacity.value = withRepeat(
        withTiming(0.3, { duration: 800, easing: Easing.inOut(Easing.ease) }),
        -1,
        true
      );
    } else {
      pulseOpacity.value = 1;
    }
  }, [isLive, pulseOpacity]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
  }));

  const handlePressClose = useCallback(() => {
    if (isLive || isStarting || isEnding) {
      onRequestEndConfirmation();
    } else {
      onRequestClose();
    }
  }, [isLive, isStarting, isEnding, onRequestClose, onRequestEndConfirmation]);

  const statusLabel = isLive
    ? t("live.statusLive")
    : isStarting
    ? t("live.statusSettingUp")
    : isEnding
    ? t("live.statusEnding")
    : stage === "ready"
    ? t("live.statusReady")
    : "";

  const dotColor = isLive ? LIVE_RED : "rgba(255,255,255,0.4)";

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
            <Animated.View
              style={[
                {
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: dotColor,
                  marginRight: 6,
                },
                isLive ? pulseStyle : {},
              ]}
            />
            <Text className="text-white font-bold text-[11px] tracking-wider">
              {statusLabel}
            </Text>
            {isLive && startTimestamp ? (
              <LiveDuration start={startTimestamp} />
            ) : null}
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
          {isLive ? (
            <TouchableOpacity className="flex-row items-center ml-1 bg-zinc-900/60 rounded-xl px-2.5 py-1"
              accessibilityRole="button" accessibilityLabel={t("liveAudience.viewers", "Viewers")}
              hitSlop={8} onPress={onShowViewers}>
              <Eye color="#A6A9AC" size={12} />
              <Text className="text-white/80 text-[11px] ml-1 font-medium">
                {formatCount(viewers)}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {isLive ? (
        <View className="flex-row items-center mt-1 ml-12 gap-3">
          {peakViewers > 0 ? (
            <Text className="text-white/40 text-[10px]">
              {t("live.peak", { count: peakViewers })}
            </Text>
          ) : null}
          {likes > 0 ? (
            <Text className="text-white/40 text-[10px]">
              {t("live.likes", { count: likes })}
            </Text>
          ) : null}
          {bitrateKbps > 0 ? (
            <View className="flex-row items-center gap-0.5">
              <Zap color={starved ? "#fff" : "#D4D4D8"} size={10} />
              <Text
                className={
                  starved
                    ? "text-white text-[10px]"
                    : "text-white/40 text-[10px]"
                }
              >
                {bitrateKbps}{_copy("copy.0d59864b14b3", { defaultValue: " kbps" })}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* The kbps figure above is only meaningful to someone who knows what a
          good one looks like. This is the sentence that number is worth. */}
      {isLive && starved ? (
        <View className="flex-row items-start mt-1.5 ml-12 mr-3 gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1.5">
          <SignalLow color="#fff" size={12} />
          <Text className="flex-1 text-amber-200 text-[10px] leading-[14px]">
            {t("live.uploadStarved")}
          </Text>
        </View>
      ) : null}
    </View>
  );
};

export default memo(ProducerHeader);
