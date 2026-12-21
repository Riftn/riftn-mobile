import React, { useState } from "react";
import { Pressable, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";

export function ImmersiveActivity({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  return <>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      onPress={() => setOpen(value => !value)}
      style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: "center" }}>
      <Text style={{ color: colors.foreground, fontWeight: "600" }}>
        {t("nav.activity", { defaultValue: "Activity" })} {open ? "−" : "+"}
      </Text>
    </Pressable>
    {open && children}
  </>;
}
