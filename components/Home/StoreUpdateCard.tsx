/**
 * "Update available" — the Home store-update card
 * ===============================================
 * A slim card above the tab bar when the App Store or Google Play has a newer
 * build than the one installed (libs/storeUpdate). Update opens the store
 * listing; the X hides it until an even newer version comes out. Same spot and
 * shape as the review card, which stays away while this one is up.
 */
import React from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { TAB_BAR_CONTENT_INSET } from "../../navigation/tabBarLayout";
import { dismissStoreUpdate, openStoreListing, useStoreUpdate } from "../../libs/storeUpdate";

const StoreUpdateCard: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const version = useStoreUpdate();

  if (!version) return null;

  const storeName = Platform.OS === "ios" ? t("reviewCard.appStore", "App Store") : t("reviewCard.googlePlay", "Google Play");

  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 12, right: 12, bottom: TAB_BAR_CONTENT_INSET + 8 }}
    >
      <View
        className="flex-row items-center rounded-2xl bg-theme-neutrals-800 border border-white/10 px-4 py-3"
        style={{ gap: 12 }}
        accessibilityRole="summary"
      >
        <Icon name="Download" size={20} color={colors.accent} />
        <View className="flex-1">
          <Text className="text-white text-sm font-semibold">{t("storeUpdate.title")}</Text>
          <Text className="text-theme-neutrals-400 text-xs mt-0.5">
            {t("storeUpdate.body", { version, store: storeName })}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            void openStoreListing();
          }}
          accessibilityRole="button"
          accessibilityLabel={t("storeUpdate.update")}
          hitSlop={6}
        >
          {/* The fill sits on an inner View: Pressable fills get repainted by the theme pass. */}
          <View className="rounded-xl px-3 py-1.5" style={{ backgroundColor: "#FFFFFF" }}>
            <Text className="text-sm font-semibold" style={{ color: "#09090B" }}>
              {t("storeUpdate.update")}
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={dismissStoreUpdate}
          accessibilityRole="button"
          accessibilityLabel={t("reviewCard.notNow", "Not now")}
          hitSlop={10}
        >
          <Icon name="X" size={16} color={colors.neutrals[500]} />
        </Pressable>
      </View>
    </View>
  );
};

export default StoreUpdateCard;
