import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";

export default function ScrollerMenuButton() {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const Drawer: typeof import("./ScrollerProfileDrawer").default | null =
    open ? require("./ScrollerProfileDrawer").default : null;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t("profileDrawer.profileMenu")}
        accessibilityState={{ expanded: open }} onPress={() => setOpen(true)}
        style={{ position: "absolute", right: 7, top: 3, height: 46, width: 46, alignItems: "center", justifyContent: "center", gap: 4 }}>
        {[0, 1, 2].map(n => <View key={n} style={{ width: 20, height: 2, borderRadius: 1, backgroundColor: colors.foreground }} />)}
      </Pressable>
      {Drawer && <Drawer onClose={() => setOpen(false)} />}
    </>
  );
}
