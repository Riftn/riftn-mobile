import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";

export default function ScrollerMenuButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const Drawer: typeof import("./ScrollerProfileDrawer").default | null =
    open ? require("./ScrollerProfileDrawer").default : null;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t("profileDrawer.profileMenu")}
        accessibilityState={{ expanded: open }} onPress={() => setOpen(true)}
        style={{ position: "absolute", right: 7, top: 7, height: 46, width: 46, alignItems: "center", justifyContent: "center" }}>
        <View className="dark-surface" pointerEvents="none"
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.62)", alignItems: "center", justifyContent: "center", gap: 4 }}>
          {[0, 1, 2].map(n => <View key={n} style={{ width: 20, height: 2, borderRadius: 1, backgroundColor: "#FFFFFF" }} />)}
        </View>
      </Pressable>
      {Drawer && <Drawer onClose={() => setOpen(false)} />}
    </>
  );
}
