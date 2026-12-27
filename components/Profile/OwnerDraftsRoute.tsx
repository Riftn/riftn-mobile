/**
 * The Drafts tab on your own profile (ProfileTabs is only ever your own).
 * The same saved drafts as the Drafts screen: this phone's copy plus the
 * post_drafts rows, which RLS only returns for the signed-in wallet. Tapping
 * one reopens it in the composer to keep editing.
 */
import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import React, { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useDrafts, type Draft } from "../../hooks/useDrafts";
import { ScreenNames } from "../../navigation/ScreenNames";
import { DraftItem } from "../../screens/DraftsScreen";
import ProfileEmptyState from "./ProfileEmptyState";
import { PaneAnimatedScrollView } from "./profilePaneScroll";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { ScenePane } from "../page/PageKit";

export function OnlyYouNote() {
  const { t } = useTranslation();
  return (
    <Text style={{ color: "rgba(255,255,255,0.55)", fontSize: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 }}>
      {t("profile.ownerQueue.onlyYou", { defaultValue: "Only you can see this" })}
    </Text>
  );
}

export default function OwnerDraftsRoute({ address, listHeader, onScroll }: {
  address?: string;
  listHeader?: React.ReactElement | null;
  onScroll?: any;
}) {
  const { t } = useTranslation();
  const nav = useNavigation<any>();
  const { drafts, loading, reload, deleteDraft } = useDrafts(address);

  // Back from the composer, the draft may have been saved, changed or posted.
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  const open = useCallback((draft: Draft) => nav.navigate(ScreenNames.Upload, { draft }), [nav]);

  return (
    <PaneAnimatedScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
      {listHeader}
      {loading ? (
        <PageContentSkeleton section pane count={5} style={{ paddingVertical: 12 }} />
      ) : drafts.length === 0 ? (
        <ProfileEmptyState
          kind="posts"
          title={t("drafts.emptyTitle")}
          subtitle={t("profile.ownerQueue.draftsEmpty", { defaultValue: "Posts you save for later wait here. Only you can see them." })}
        />
      ) : (
        <View style={{ paddingBottom: TAB_BAR_PAGE_END }}>
          <ScenePane edge>
            <OnlyYouNote />
            {drafts.map((draft) => (
              <DraftItem key={draft.id} draft={draft} onPress={open} onDelete={deleteDraft} />
            ))}
          </ScenePane>
        </View>
      )}
    </PaneAnimatedScrollView>
  );
}
