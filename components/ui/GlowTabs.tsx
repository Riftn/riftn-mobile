import React from "react";
import { Pressable, ScrollView, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { useFlatPage } from "../page/openPage";
import { glowLine } from "./glow";

export type GlowTab<T extends string = string> = { id: T; label: string; icon?: React.ReactNode };

const TAB: ViewStyle = { height: 34, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 };
const BEAM: ViewStyle = { position: "absolute", left: 12, right: 12, bottom: 0, height: 2, borderRadius: 2 };

/** The theme's accent mixed 62% with white (web chat-tabs.css), white on the plain themes. */
function useGlowAccent(): string {
  const { accent, skin, isLight, isMinimal } = useAppTheme();
  if (isLight || isMinimal || !skin || !accent) return "#FFFFFF";
  const [r, g, b] = accent;
  const mix = (c: number) => Math.round(c * 0.62 + 255 * 0.38);
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

/**
 * A row of plain labels where the selected one is lit with a short glowing
 * underline, like the Messages tabs (ChatTabs), instead of a filled chip.
 * Colours are written for dark; the System Light tone pass flips them.
 */
export function GlowTabs<T extends string>({ tabs, value, onChange, style, disabled, before, inDarkRoom, ownPane }: {
  tabs: GlowTab<NoInfer<T>>[];
  value: T;
  onChange: (id: NoInfer<T>) => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  /** Leading controls on the same row. */
  before?: React.ReactNode;
  /** In a room that is dark in every theme (a live): the line stays white in System Light. */
  inDarkRoom?: boolean;
  /** Alone in a pane (ScenePane pinned): the glow uses the pane's own room, or there was twice as much below as above. */
  ownPane?: boolean;
}) {
  const flat = useFlatPage();
  const themeAccent = useGlowAccent();
  // Hsla is left alone by the System Light tone pass.
  const accent = inDarkRoom && themeAccent === "#FFFFFF" ? "hsla(0, 0%, 100%, 1)" : themeAccent;
  return (
    <ScrollView
      horizontal
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      // -12 lines the first label up with the content edge; the bottom pad
      // leaves room for the glow.
      style={[{ marginHorizontal: -12, flexGrow: 0 }, ownPane && !flat && { marginBottom: -6 }, style]}
      contentContainerStyle={{ alignItems: "center", paddingBottom: 6 }}
    >
      {before}
      {tabs.map((tab) => (
        <GlowTabButton key={tab.id} label={tab.label} icon={tab.icon} on={tab.id === value} disabled={disabled} accent={accent}
          onPress={() => { if (tab.id !== value) onChange(tab.id); }} />
      ))}
    </ScrollView>
  );
}

/** One tab of a GlowTabs row, for rows that mix tabs with other controls. */
export function GlowTabButton({ label, on, onPress, disabled, icon, accent }: {
  label: string; on: boolean; onPress: () => void; disabled?: boolean; icon?: React.ReactNode; accent?: string;
}) {
  const themeAccent = useGlowAccent();
  const { theme, skin } = useAppTheme();
  const scroller = theme === "scroller";
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: on, disabled }}
      disabled={disabled}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <View style={TAB}>
        {icon}
        <Text numberOfLines={1} style={{ color: on ? "#FFFFFF" : "#A1A1AA", fontSize: scroller ? 14 : 13, fontWeight: scroller && on ? "700" : "600" }}>{label}</Text>
        {on && <View pointerEvents="none" style={[BEAM, scroller ? { backgroundColor: skin?.tabIconActive ?? themeAccent, borderRadius: 0 } : glowLine(accent ?? themeAccent)]} />}
      </View>
    </Pressable>
  );
}
