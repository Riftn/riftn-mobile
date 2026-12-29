import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import type { PremiumLook } from "../../libs/premiumTick";
import { PremiumArt } from "./PremiumMark";
import { PremiumSheet } from "./PremiumPicker";

/** Inline, so light themes turn it to ink inside the modal too. */
const INK = "#F9FBFF";

/** What the mark means, with the way to the plans. */
export default function PremiumNote({ look, open, onClose }: { look: PremiumLook; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  // Null until the plans are first asked for: they stay unmounted on every other tick.
  const [plans, setPlans] = useState<boolean | null>(null);
  return (
    <>
    <GlassModal visible={open && !plans} onClose={onClose}>
      {/* Drawn inside the row it explains, so its touches stop here. */}
      <View onStartShouldSetResponder={() => true} style={{ padding: 16 }} testID="premium-note">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <PremiumArt look={look} size={18} />
          <Text style={{ color: INK, fontWeight: "600", fontSize: 16, lineHeight: 22 }}>{t("premiumPlan.member")}</Text>
        </View>
        <Text style={{ color: INK, fontSize: 14, lineHeight: 20, marginTop: 6 }}>{look === "crown" ? t("premiumPlan.crownAbout") : t("premiumPlan.tickAbout")}</Text>
        <Pressable onPress={() => setPlans(true)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
          <Text style={{ color: INK, fontWeight: "600", fontSize: 14, textDecorationLine: "underline" }}>{t("premiumPlan.tickMore")}</Text>
        </Pressable>
      </View>
    </GlassModal>
    {plans !== null && <PremiumSheet open={plans} onClose={() => { setPlans(false); onClose(); }} />}
    </>
  );
}
