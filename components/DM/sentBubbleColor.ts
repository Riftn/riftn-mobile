import type { useAppTheme } from "../../context/ThemeContext";

export function sentBubbleColor({ isLight, isMinimal, skin, accent }: ReturnType<typeof useAppTheme>): string {
  if (isLight) return "#0B0B0C";
  if (isMinimal || !skin) return "#46464D";
  return `rgb(${accent.map((channel) => Math.round(channel * 0.72)).join(",")})`;
}
