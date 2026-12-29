import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
} from "react-native";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import Icon from "../components/ui/Icon";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import ScreenHeader from "../components/ScreenHeader";
import { PageEmpty, PaneRow } from "../components/page/PageKit";
import { useUser, useAuthState } from "../context/AuthContext";
import { useGateToHome } from "../hooks/useGateToHome";
import { useDrafts } from "../hooks/useDrafts";
import type { Draft } from "../hooks/useDrafts";
import { ScreenNames } from "../navigation/ScreenNames";
import { shortDay } from "../libs/date.util";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";


/** `t` is passed in: these run outside the component. */
type Translate = (key: string, opts?: Record<string, unknown>) => string;

const formatRelativeDate = (epoch: number, t: Translate): string => {
  const diff = Date.now() - epoch;
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return t("drafts.justNow");
  if (mins < 60) return t("drafts.minutesAgo", { count: mins });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t("drafts.hoursAgo", { count: hrs });
  const days = Math.floor(hrs / 24);
  if (days < 7) return t("drafts.daysAgo", { count: days });
  return shortDay(epoch);
};

const getMediaLabel = (d: Draft, t: Translate): string => {
  if (d.videoUri) return t("drafts.typeVideo");
  // Pluralised by i18next rather than by appending an "s" — most languages do
  // not form a plural that way, and some have more than two forms.
  if (d.imageUris.length > 0) return t("drafts.imageCount", { count: d.imageUris.length });
  return t("drafts.typeText");
};


interface DraftItemProps {
  draft: Draft;
  onPress: (draft: Draft) => void;
  onDelete: (id: string) => void;
}

/** One saved draft; also the rows of the Drafts tab on your own profile. */
export const DraftItem: React.FC<DraftItemProps> = React.memo(
  ({ draft, onPress, onDelete }) => {
    const { t } = useTranslation();
    const handlePress = useCallback(() => onPress(draft), [draft, onPress]);
    const handleDelete = useCallback(() => onDelete(draft.id), [draft.id, onDelete]);

    const preview = draft.bodyText.trim() || draft.titleText?.trim() || "";
    const mediaLabel = getMediaLabel(draft, t);
    const time = formatRelativeDate(draft.createdAt, t);

    return (
      <TouchableOpacity
        onPress={handlePress}
        activeOpacity={0.7}
        className="flex-row items-center px-4 py-4 border-b border-theme-neutrals-800"
      >
        {/* Icon */}
        <View className="w-10 h-10 rounded-xl bg-theme-neutrals-800 items-center justify-center mr-3">
          <Icon
            name={draft.videoUri ? "Video" : draft.imageUris.length > 0 ? "Image" : "FileText"}
            size={20}
            color="#6F7174"
          />
        </View>

        {/* Content */}
        <View className="flex-1 mr-3">
          <Text className="text-white text-base font-medium" numberOfLines={1}>
            {preview}
          </Text>
          <View className="flex-row items-center mt-1">
            <Text className="text-theme-neutrals-400 text-xs">{mediaLabel}</Text>
            <Text className="text-theme-neutrals-600 text-xs mx-1.5">·</Text>
            <Text className="text-theme-neutrals-400 text-xs">{time}</Text>
            {draft.categories.length > 0 && (
              <>
                <Text className="text-theme-neutrals-600 text-xs mx-1.5">·</Text>
                <Text className="text-theme-neutrals-400 text-xs" numberOfLines={1}>
                  {draft.categories.slice(0, 2).map(c => c.charAt(0).toUpperCase() + c.slice(1)).join(", ")}
                </Text>
              </>
            )}
          </View>
        </View>

        {/* Trash button */}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.delete")}
          onPress={handleDelete}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          className="w-9 h-9 items-center justify-center"
        >
          <Icon name="Trash2" size={20} color="#F4F4F5" />
        </TouchableOpacity>
      </TouchableOpacity>
    );
  },
);


const DraftsScreen: React.FC = () => {
  const { t } = useTranslation();
  const authUser = useUser();
  const { isSignedIn, needsUsername } = useAuthState();
  const allow = isSignedIn && !needsUsername;
  useGateToHome(allow);

  const nav = useNavigation<any>();
  const { drafts, loading, reload, deleteDraft } = useDrafts(authUser?.address);

  // Refresh when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const handleRestore = useCallback(
    (draft: Draft) => {
      // Navigate to Upload with the draft data
      nav.navigate(ScreenNames.Upload, { draft });
    },
    [nav],
  );

  const handleDelete = useCallback(
    (id: string) => {
      deleteDraft(id);
    },
    [deleteDraft],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: Draft; index: number }) => (
      <PaneRow first={index === 0} last={index === drafts.length - 1}>
        <DraftItem draft={item} onPress={handleRestore} onDelete={handleDelete} />
      </PaneRow>
    ),
    [handleRestore, handleDelete, drafts.length],
  );

  const keyExtractor = useCallback((item: Draft) => item.id, []);

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader title={t("screens.drafts")} />
      {loading ? (
        <PageContentSkeleton count={6} />
      ) : (
        <FlatList
          data={drafts}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          contentContainerStyle={{
            flexGrow: 1,
            paddingBottom: TAB_BAR_CONTENT_INSET + 24,
          }}
          ListEmptyComponent={<PageEmpty icon="files" title={t("drafts.emptyTitle")} />}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
};

export default DraftsScreen;
