import React from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import SmartImage from "../common/SmartImage";
import { MediaControlIcon } from "../common/MediaControlGlyph";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { MAX_VIDEO_SET_EXTRAS } from "../../libs/video-set";

export interface ExtraClip {
  uri: string;
  name: string;
  mimeType: string;
  thumbnailUri?: string | null;
  /** Seconds. */
  duration?: number;
}

interface Props {
  extras: ExtraClip[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  onMove: (index: number, step: -1 | 1) => void;
}

const clock = (sec?: number) => {
  if (!sec || !Number.isFinite(sec)) return "";
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const shade = { textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 2, textShadowOffset: { width: 0, height: 1 } };

/**
 * Videos two to four of a post, under the first one: people swipe through
 * them in this order. Small covers with their length, arrows to reorder, and
 * an add tile while there is room.
 */
export default function ExtraVideosStrip({ extras, onAdd, onRemove, onMove }: Props) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const room = extras.length < MAX_VIDEO_SET_EXTRAS;
  return (
    <View className="mt-3" testID="video-set-strip">
      <Text className="text-theme-neutrals-400 text-xs mb-2">
        {extras.length
          ? t("videoSet.order", { defaultValue: "People swipe through your videos in this order" })
          : t("videoSet.addMore", { defaultValue: "Add up to {{n}} more videos to this post", n: MAX_VIDEO_SET_EXTRAS })}
      </Text>
      <View className="flex-row" style={{ gap: 8 }}>
        {extras.map((clip, i) => (
          <View key={clip.uri} testID="video-set-item" className="rounded-xl overflow-hidden border border-theme-neutrals-700" style={{ width: 72, height: 96, backgroundColor: "#111" }}>
            {clip.thumbnailUri ? (
              <SmartImage source={{ uri: clip.thumbnailUri }} recyclingKey={clip.thumbnailUri} style={{ width: "100%", height: "100%" }} contentFit="cover" />
            ) : null}
            <Text style={[{ position: "absolute", left: 6, top: 4, color: "#fff", fontSize: 11, fontWeight: "600" }, shade]}>{i + 2}</Text>
            {clip.duration ? (
              <Text style={[{ position: "absolute", left: 6, bottom: 4, color: "#fff", fontSize: 10 }, shade]}>{clock(clip.duration)}</Text>
            ) : null}
            <Pressable
              onPress={() => onRemove(i)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("videoSet.remove", { defaultValue: "Remove this video" })}
              style={{ position: "absolute", top: 3, right: 3 }}
            >
              <MediaControlIcon name="X" size={14} />
            </Pressable>
            <View style={{ position: "absolute", right: 2, bottom: 2, flexDirection: "row" }}>
              <Pressable
                disabled={i === 0}
                onPress={() => onMove(i, -1)}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={t("videoSet.earlier", { defaultValue: "Show earlier" })}
                style={{ opacity: i === 0 ? 0.3 : 1, padding: 1 }}
              >
                <MediaControlIcon name="ChevronLeft" size={14} />
              </Pressable>
              <Pressable
                disabled={i === extras.length - 1}
                onPress={() => onMove(i, 1)}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={t("videoSet.later", { defaultValue: "Show later" })}
                style={{ opacity: i === extras.length - 1 ? 0.3 : 1, padding: 1 }}
              >
                <MediaControlIcon name="ChevronRight" size={14} />
              </Pressable>
            </View>
          </View>
        ))}
        {room && (
          <Pressable
            testID="video-set-add"
            onPress={onAdd}
            accessibilityRole="button"
            accessibilityLabel={t("videoSet.addOne", { defaultValue: "Add a video" })}
            className="rounded-xl border border-dashed border-theme-neutrals-600 items-center justify-center"
            style={{ width: 72, height: 96 }}
          >
            <Icon name="Plus" size={20} color={colors.foreground} />
            <Text className="text-[11px] mt-1" style={{ color: colors.foreground }}>{t("videoSet.add", { defaultValue: "Video" })}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
