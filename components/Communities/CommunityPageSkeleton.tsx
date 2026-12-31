import React from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouteBusy } from "../../context/RouteBusyContext";
import PageContentSkeleton from "../common/PageContentSkeleton";
import SkeletonBlock from "../Feed/SkeletonBlock";
import { ScenePane, useKitColors } from "../page/PageKit";

/** A community on its way in: banner, picture, name, button and tabs where the page puts them. */
export default function CommunityPageSkeleton() {
  useRouteBusy();
  const { t } = useTranslation();
  const { flat } = useKitColors();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <SkeletonBlock style={{ width: "100%", height: 140, borderRadius: 0 }} />
      <View style={{ position: "absolute", top: 100, left: 16, zIndex: 1 }}>
        <SkeletonBlock style={{ width: 72, height: 72, borderRadius: 12 }} />
      </View>
      <ScenePane style={flat ? undefined : { marginTop: 8 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 48, paddingBottom: 12, gap: 8 }}>
        <SkeletonBlock style={{ width: "52%", height: 20 }} />
        <SkeletonBlock style={{ width: "30%", height: 12 }} />
        <SkeletonBlock style={{ width: 88, height: 40, borderRadius: 12, marginTop: 8 }} />
      </View>
      <View style={{ flexDirection: "row", paddingHorizontal: 8, paddingVertical: 14 }}>
        {[0, 1, 2, 3, 4].map((tab) => (
          <View key={tab} style={{ flex: 1, alignItems: "center" }}>
            <SkeletonBlock style={{ width: "60%", height: 12 }} />
          </View>
        ))}
      </View>
      </ScenePane>
      <PageContentSkeleton section pane count={4} style={{ paddingTop: 12 }} />
    </View>
  );
}
