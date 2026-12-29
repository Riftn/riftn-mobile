import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Icon, { type IconName } from "./Icon";
import { useOptionalIsLight } from "../../context/ThemeContext";

type Tone = "warning" | "error";

// Pale yellow and pale red can't be read on a light sheet.
const ON_DARK: Record<Tone, string> = { warning: "#FBBF24", error: "#F87171" };
const ON_LIGHT: Record<Tone, string> = { warning: "#B45309", error: "#B91C1C" };

interface StatusNoteProps {
  /** `warning` asks for care, `error` says it failed or can cost the account. */
  tone?: Tone;
  icon?: IconName;
  title?: string;
  /** The words, or anything else that belongs under the title. */
  children?: React.ReactNode;
  /** Read out as soon as it shows. */
  alert?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * The one look for a warning or an error next to the thing it is about: a small
 * coloured icon and plain words. No tinted box, so it can sit inside a pane or
 * a sheet without becoming a box in a box. The website has the same one.
 */
export default function StatusNote({ tone = "warning", icon = "TriangleAlert", title, children, alert, style }: StatusNoteProps) {
  const isLight = useOptionalIsLight();
  const plain = typeof children === "string" || Array.isArray(children) && children.every((c) => typeof c === "string");
  return (
    <View accessibilityRole={alert ? "alert" : undefined} style={[styles.row, style]}>
      <View style={styles.mark}>
        <Icon name={icon} size={16} color={(isLight ? ON_LIGHT : ON_DARK)[tone]} />
      </View>
      <View style={styles.words}>
        {title ? <Text style={styles.title}>{title}</Text> : null}
        {plain ? <Text style={styles.text}>{children}</Text> : children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  mark: { width: 16, height: 18, alignItems: "center", justifyContent: "center" },
  words: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: "#FFFFFF", fontSize: 13, lineHeight: 18, fontWeight: "600" },
  text: { color: "#D4D4D8", fontSize: 13, lineHeight: 18 },
});
