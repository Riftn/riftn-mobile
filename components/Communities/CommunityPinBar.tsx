import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import type { ThemeColors } from "../../theme/colors";

/*
 * The group chat's pinned row. A full-width, non-shrinking row flush under the
 * chat header, OUTSIDE the message list, painted on the theme's solid card
 * surface so nothing behind it ever shows through (glass and light included).
 *
 * Several pins: a segmented count shows which one is on screen, the arrows
 * and a horizontal swipe step through them, tapping jumps to the message,
 * and the list button opens every pin.
 */

export interface PinBarMessage {
  id: string;
  pinned_at: string | null;
  sender: string;
  preview: string;
}

export interface CommunityPinBarProps {
  pins: PinBarMessage[];
  colors: Pick<ThemeColors, "card" | "cardForeground" | "border" | "accent" | "mutedForeground">;
  canUnpin: boolean;
  seenAt?: string | null;
  onJump: (id: string) => void;
  onUnpin: (id: string) => void;
  onOpenList: () => void;
}

export function CommunityPinBar({ pins, colors, canUnpin, seenAt, onJump, onUnpin, onOpenList }: CommunityPinBarProps) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const swipeX = useRef<number | null>(null);
  const ids = useMemo(() => pins.map((p) => p.id).join(","), [pins]);
  useEffect(() => setIndex(0), [ids]);
  if (!pins.length) return null;
  const at = Math.min(index, pins.length - 1);
  const pin = pins[at];
  const many = pins.length > 1;
  const unread = !!seenAt && pins.some((p) => (p.pinned_at ?? "") > seenAt);
  const step = (d: number) => setIndex((i) => (i + d + pins.length) % pins.length);

  return (
    <View
      testID="community-pin-bar"
      accessibilityRole="summary"
      style={[styles.bar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}
      onTouchStart={(e) => { swipeX.current = e.nativeEvent.pageX; }}
      onTouchEnd={(e) => {
        const dx = swipeX.current == null ? 0 : e.nativeEvent.pageX - swipeX.current;
        if (many && Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
      }}
    >
      {many && !collapsed && (
        <View testID="pin-segments" style={styles.segments}>
          {pins.map((p, i) => (
            <View key={p.id} style={[styles.segment, { backgroundColor: i === at ? colors.accent : colors.border }]} />
          ))}
        </View>
      )}
      <View>
        <Icon name="Pin" size={15} color={colors.mutedForeground} />
        {unread && <View testID="pin-unread" style={[styles.dot, { backgroundColor: colors.accent }]} />}
      </View>
      <Pressable testID="pin-jump" style={styles.body} onPress={() => onJump(pin.id)} accessibilityRole="button">
        {!collapsed && (
          <Text style={[styles.label, { color: colors.mutedForeground }]} numberOfLines={1}>
            {many
              ? t("communities.chatPanel.pinnedCount", { defaultValue: "Pinned message {{n}} of {{total}}", n: at + 1, total: pins.length })
              : t("communities.chatPanel.pinnedMessage", { defaultValue: "Pinned message" })}
          </Text>
        )}
        <Text style={[styles.preview, { color: colors.cardForeground }]} numberOfLines={1}>
          <Text style={[styles.name, { color: colors.cardForeground }]}>{pin.sender}</Text>
          {`  ${pin.preview}`}
        </Text>
      </Pressable>
      {many && !collapsed && (
        <View>
          <Pressable testID="pin-prev" hitSlop={8} onPress={() => step(-1)} accessibilityLabel={t("common.previous", { defaultValue: "Previous" })}>
            <Icon name="ChevronUp" size={13} color={colors.mutedForeground} />
          </Pressable>
          <Pressable testID="pin-next" hitSlop={8} onPress={() => step(1)} accessibilityLabel={t("common.next", { defaultValue: "Next" })}>
            <Icon name="ChevronDown" size={13} color={colors.mutedForeground} />
          </Pressable>
        </View>
      )}
      <Pressable testID="pin-list" hitSlop={10} onPress={onOpenList} accessibilityLabel={t("communities.chatPanel.allPins", { defaultValue: "All pinned messages" })}>
        <Icon name="List" size={14} color={colors.mutedForeground} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t("communities.chatPanel.pinnedMessages")} testID="pin-collapse" hitSlop={10} onPress={() => setCollapsed((c) => !c)} accessibilityState={{ expanded: !collapsed }}>
        <Icon name={collapsed ? "ChevronDown" : "ChevronUp"} size={14} color={colors.mutedForeground} />
      </Pressable>
      {canUnpin && (
        <Pressable testID="pin-unpin" hitSlop={10} onPress={() => onUnpin(pin.id)} accessibilityRole="button" accessibilityLabel={t("communities.unpin", { defaultValue: "Unpin" })}>
          <Icon name="X" size={14} color={colors.mutedForeground} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: "100%",
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 2,
  },
  segments: { alignSelf: "stretch", width: 3, gap: 2 },
  segment: { flex: 1, borderRadius: 2 },
  dot: { position: "absolute", top: -3, right: -3, width: 7, height: 7, borderRadius: 4 },
  body: { flex: 1, minWidth: 0 },
  label: { fontSize: 11, fontWeight: "700" },
  preview: { fontSize: 13, marginTop: 1 },
  name: { fontWeight: "600" },
});
