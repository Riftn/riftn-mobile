import React, { useId, useRef } from "react";
import { Pressable, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { useStreamerProgress } from "../../hooks/useStreamerProgress";
import { openStreamerShowcase } from "../../libs/badgeShowcase";
import { streamerBadgeBounds, streamerBadgeSvg } from "../../libs/streamer-badge-art";
import { PROFILE_BADGE_SIZE } from "../../libs/misc";

interface Props {
  address?: string | null;
  canSelect?: boolean;
  size?: number;
}

const StreamerBadge: React.FC<Props> = ({ address, canSelect = false, size = PROFILE_BADGE_SIZE }) => {
  const { data } = useStreamerProgress(address);
  const { theme } = useAppTheme();
  const { t } = useTranslation();
  const instance = useId();
  const badgeRef = useRef<View>(null);
  const equipped = data?.cards.find((card) => card.id === data.selectedBadgeId && card.earnedAt);

  if (!address || !data || !(data.totalStreams > 0) || !equipped) return null;
  const bounds = streamerBadgeBounds(equipped.id, theme);
  const scale = size / (bounds.bottom - bounds.top);

  return (
    <Pressable
      ref={badgeRef}
      collapsable={false}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t(`live.progress.card.${equipped.id}.name`)}
      style={{ width: (bounds.right - bounds.left) * scale, height: size, flexShrink: 0, alignSelf: "center" }}
      onPress={() => openStreamerShowcase(equipped.id, address, canSelect, badgeRef.current)}
    >
      <View style={{ position: "absolute", left: -bounds.left * scale, top: -bounds.top * scale }}>
        <SvgXml xml={streamerBadgeSvg(equipped.id, theme, true, instance, 'compact')} width={120 * scale} height={120 * scale} />
      </View>
    </Pressable>
  );
};

export default StreamerBadge;
