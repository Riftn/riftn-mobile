import React from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { ScreenNames } from "../../navigation/ScreenNames";
import GlassModal from "../ui/GlassModal";
import { PremiumTick } from "./PremiumMark";

/** Inline, so light themes turn it to ink inside the modal too. */
const INK = "#F9FBFF";

/** What the blue tick means, with the way to the Premium page. */
export default function PremiumNote({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const more = () => {
    onClose();
    const { navigationRef } = require("../../App");
    if (navigationRef.isReady()) navigationRef.navigate(ScreenNames.Premium);
  };
  return (
    <GlassModal visible={open} onClose={onClose}>
      {/* Drawn inside the row it explains, so its touches stop here. */}
      <View onStartShouldSetResponder={() => true} style={{ padding: 16 }} testID="premium-note">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <PremiumTick size={18} />
          <Text style={{ color: INK, fontWeight: "600", fontSize: 16, lineHeight: 22 }}>{t("premiumPlan.member")}</Text>
        </View>
        <Text style={{ color: INK, fontSize: 14, lineHeight: 20, marginTop: 6 }}>{t("premiumPlan.tickAbout")}</Text>
        <Pressable onPress={more} accessibilityRole="link" style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
          <Text style={{ color: INK, fontWeight: "600", fontSize: 14, textDecorationLine: "underline" }}>{t("premiumPlan.tickMore")}</Text>
        </Pressable>
      </View>
    </GlassModal>
  );
}
