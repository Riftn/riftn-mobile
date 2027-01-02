import { useAppTheme } from "../../context/ThemeContext";

export const headerAction = {
  minWidth: 44,
  height: 44,
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
} as const;

export function useHeaderActionColor() {
  const { colors } = useAppTheme();
  return colors.foreground;
}
