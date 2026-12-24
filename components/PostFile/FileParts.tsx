/** The left of a file row and its button, the same on the post, in the buy sheet and in the composer. */
import React from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Icon from "../ui/Icon";
import { useKitColors } from "../page/PageKit";
import { fileBadge, formatBytes } from "../../services/drive.service";

const ICON = { image: "Image", video: "Video", audio: "Music" } as const;

/** Icon, name and "ZIP · 48 MB". */
export function FileFace({ name, size, kind, note }: { name: string; size: number; kind: string; note?: string }) {
  const c = useKitColors();
  return (
    <>
      <View style={[styles.icon, { backgroundColor: c.chipBg }]}>
        <Icon name={ICON[kind as keyof typeof ICON] ?? "File"} size={20} color="#FFFFFF" />
      </View>
      <View style={styles.words}>
        <Text style={styles.name} numberOfLines={1} ellipsizeMode="middle">{name}</Text>
        <Text style={styles.meta} numberOfLines={1}>{[fileBadge(name), formatBytes(size), note].filter(Boolean).join(" · ")}</Text>
      </View>
    </>
  );
}

/** A house button that can hold the coin. The fill sits on an inner View, so no theme repaints it. */
export function FileButton({ primary, disabled, onPress, label, style, children }: {
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
  /** For the screen reader. */
  label: string;
  style?: StyleProp<ViewStyle>;
  children: (ink: string) => React.ReactNode;
}) {
  const c = useKitColors();
  const ink = !primary ? "#FFFFFF" : c.primaryMaterial ? c.primaryInk : "#0B0B0C";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [{ opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, style as object]}
    >
      <View
        style={[
          styles.button,
          primary ? c.primaryMaterial ?? { backgroundColor: "#FFFFFF" } : { backgroundColor: c.chipBg, borderWidth: 1, borderColor: c.hairline },
          { borderRadius: c.scroller ? 21 : c.isMinimal || c.cardMaterial?.borderRadius === 0 ? 0 : 10 },
        ]}
      >
        {children(ink)}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  icon: { width: 40, height: 40, borderRadius: 8, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  words: { flex: 1, minWidth: 0 },
  name: { color: "#FFFFFF", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  meta: { color: "rgba(255,255,255,0.7)", fontSize: 12, lineHeight: 16 },
  button: { minHeight: 42, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
});
