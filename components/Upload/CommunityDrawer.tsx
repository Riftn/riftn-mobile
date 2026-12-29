/**
 * CommunityDrawer
 *
 * Picks which of the account's communities a post is filed under. A community
 * post is just a post carrying the community slug as a category — the same
 * contract web uses, and the same one CommunityFeedRoute reads back — so the
 * pick is written straight into the composer's category list.
 */
import React, { memo, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  useWindowDimensions,
} from "react-native";
import SmartImage from "../common/SmartImage";
import Icon from "../ui/Icon";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import type { Community } from "../../types/community";

export interface CommunityDrawerProps {
  visible: boolean;
  onClose: () => void;
  /** The account's own communities — the only ones it can post into. */
  communities: Community[];
  /** Currently selected slug, if the post is already filed under one. */
  selectedSlug?: string;
  onSelect: (community: Community) => void;
  onClear: () => void;
}

const CommunityDrawer: React.FC<CommunityDrawerProps> = ({
  visible,
  onClose,
  communities,
  selectedSlug,
  onSelect,
  onClear,
}) => {
  const { t } = useTranslation();
  const { height: screenHeight } = useWindowDimensions();

  const drawerHeight = Math.round(screenHeight * 0.6);

  const sorted = useMemo(
    () => [...communities].sort((a, b) => a.name.localeCompare(b.name)),
    [communities],
  );

  const handlePick = useCallback(
    (community: Community) => {
      if (community.slug === selectedSlug) {
        onClear();
      } else {
        onSelect(community);
      }
      onClose();
    },
    [selectedSlug, onSelect, onClear, onClose],
  );

  const renderItem = useCallback(
    ({ item }: { item: Community }) => {
      const isSelected = item.slug === selectedSlug;
      return (
        <TouchableOpacity
          onPress={() => handlePick(item)}
          activeOpacity={0.7}
          className="flex-row items-center px-4 py-3 border-b border-white/5"
        >
          {item.avatar_url ? (
            <SmartImage
              source={{ uri: item.avatar_url }}
              recyclingKey={item.avatar_url}
              style={{ width: 34, height: 34, borderRadius: 5 }}
            />
          ) : (
            <View
              className="items-center justify-center bg-white/10"
              style={{ width: 34, height: 34, borderRadius: 5 }}
            >
              <Icon name="Users" size={16} color="#9CA3AF" />
            </View>
          )}
          <View className="flex-1 ml-3">
            <Text className="text-white text-[15px]" numberOfLines={1}>
              {item.name}
            </Text>
            <Text className="text-theme-neutrals-500 text-xs" numberOfLines={1}>
              /{item.slug}
            </Text>
          </View>
          {isSelected && (
            <Icon name="CircleCheck" size={20} color="#F4F4F5" />
          )}
        </TouchableOpacity>
      );
    },
    [selectedSlug, handlePick],
  );

  const keyExtractor = useCallback((item: Community) => item.id, []);

  return (
    <GlassModal
      visible={visible}
      onClose={onClose}
      presentation="bottom" dragFromContent
      maxHeight="65%"
      blurIntensity={40}
    >
      <View style={{ maxHeight: drawerHeight, flexShrink: 1 }}>
        <View className="flex-row items-center justify-between px-4 pt-4 pb-2">
          <Text className="text-white text-lg font-bold">{t("upload.community")}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={14}>
            <Icon name="X" size={22} color="#9CA3AF" />
          </TouchableOpacity>
        </View>

        <FlatList
          renderScrollComponent={(props) => <SheetScrollView {...props} />}
          data={sorted}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 16 }}
          ListEmptyComponent={
            <View className="items-center px-8 py-10">
              <Text className="text-theme-neutrals-400 text-sm text-center">
                {t("upload.joinCommunityToPost")}
              </Text>
            </View>
          }
        />
      </View>
    </GlassModal>
  );
};

export default memo(CommunityDrawer);
