/**
 * riftn.com/moderation: Decentralized Moderation. Posts the community voted
 * down, Public Chat lines voted out, banned accounts with the reason given,
 * and ban appeals that badge holders vote on (weighted like proposals). A
 * banned viewer files their appeal here. Same as web ModerationPage.
 */
import React from "react";
import { Pressable, View } from "react-native";
import { useRoute } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../components/ScreenHeader";
import Icon from "../components/ui/Icon";
import { ModerationList, type ModerationTab } from "../components/Moderation/ModerationHub";
import { shareWithRef } from "../libs/shareRef";
import { WEBSITE_LINK } from "../config/links";

const PAGE_URL = `${WEBSITE_LINK}/moderation`;

export default function ModerationScreen() {
  const { t } = useTranslation();
  const route = useRoute<any>();
  const tab = (route.params?.tab as ModerationTab | undefined) ?? "appeals";
  const share = () =>
    void shareWithRef({ url: PAGE_URL, message: `${t("moderationPage.shareText")} ${PAGE_URL}` }).catch(() => undefined);
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader
        title={t("moderationPage.title")}
        icon="moderation"
        rightContent={
          <Pressable onPress={share} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("moderationPage.share")} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
            <Icon name="Share2" size={18} color="#FFFFFF" />
          </Pressable>
        }
      />
      <ModerationList page initialTab={tab} topInset={4} />
    </View>
  );
}
