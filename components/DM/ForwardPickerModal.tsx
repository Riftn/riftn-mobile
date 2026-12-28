import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../../hooks/useSearchFieldMaterial';
import React, { memo, useCallback, useMemo, useState } from "react";
import { View, Text, FlatList, TouchableOpacity, TextInput} from "react-native";
import SmartImage from "../common/SmartImage";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import { getAvatarUrl, getBadgeUrlFor } from "../../libs/misc";
import type { DmConversation, DmUser, ID } from "../../services/dm/dm.types";
import { getOtherParticipant } from "../../services/dm/dm.types";
import NameBadge from "../common/NameBadge";
import SheetEmpty from "../ui/SheetEmpty";
import LoadErrorState from "../ui/LoadErrorState";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { useContactsLoading, useRetryContacts } from "../../context/DMContext";

interface ForwardPickerModalProps {
  onSave?: () => Promise<void>;
  visible: boolean;
  onClose: () => void;
  onSelect: (conversationId: ID) => void;
  conversations: DmConversation[];
  myUserId?: string;
  myAddress?: string;
}

const ForwardPickerModalComponent: React.FC<ForwardPickerModalProps> = ({
  onSave,
  visible,
  onClose,
  onSelect,
  conversations,
  myUserId,
  myAddress,
}) => {
  const { t } = useTranslation();
  const [search, setSearch] = useSurfaceDraft("components/DM/ForwardPickerModal.tsx:search", "");
  const [saving, setSaving] = useState(false);
  const waiting = useContactsLoading();
  const retry = useRetryContacts();
  const searchMaterial = useSearchFieldMaterial();

  const filtered = useMemo(() => {
    if (!search.trim()) return conversations;
    const q = search.toLowerCase();
    return conversations.filter((c) => {
      const other = getOtherParticipant(c, myUserId, myAddress);
      const name = (
        other?.displayName || other?.username || other?.address || ""
      ).toLowerCase();
      return name.includes(q);
    });
  }, [conversations, search, myUserId, myAddress]);

  const handleSelect = useCallback(
    (id: ID) => {
      onSelect(id);
      onClose();
    },
    [onSelect, onClose],
  );

  const renderItem = useCallback(
    ({ item }: { item: DmConversation }) => {
      const other = getOtherParticipant(item, myUserId, myAddress);
      const name = other?.displayName || other?.username || t("settings.unknown");
      const avatar = getAvatarUrl(other?.avatarImageUrl);
      const badgeImg = getBadgeUrlFor(other as any);
      return (
        <TouchableOpacity
          onPress={() => handleSelect(item._id)}
          activeOpacity={0.7}
          className="flex-row items-center px-4 py-3 gap-3"
        >
          <Avatar
            uri={
              avatar && avatar !== "default-avatar" ? avatar : undefined
            }
            size={40}
            name={name}
          />
          {/* Name and badge share a row of their own — the outer row's 12px gap
              is meant for the icon at the end, not for the badge. */}
          <View className="flex-1 flex-row items-center" style={{ gap: 4, minWidth: 0 }}>
            <Text className="text-[15px] text-white font-medium" numberOfLines={1} style={{ flexShrink: 1 }}>
              {name}
            </Text>
            <NameBadge address={other?.address} badge={badgeImg} size={15} lineHeight={21} rowGap={4} />
          </View>
          <Ionicons name="arrow-redo" size={18} color="#A6A9AC" />
        </TouchableOpacity>
      );
    },
    [myUserId, myAddress, handleSelect, t],
  );

  return (
    <GlassModal surface="theme" visible={visible} onClose={onClose} presentation="bottom" dragFromContent>
      <View className="pb-6">
        {/* Header */}
        <View className="flex-row items-center justify-between px-4 pt-1 pb-3">
          <Text className="text-lg font-semibold text-white">{t("dm.forwardTo")}</Text>
          <TouchableOpacity
            onPress={onClose}
            className="w-11 h-11 items-center justify-center -mr-2"
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
          >
            <Ionicons name="close" size={22} color="#A6A9AC" />
          </TouchableOpacity>
        </View>

        {onSave && <TouchableOpacity accessibilityRole="button" className="px-4 py-3" disabled={saving} onPress={async () => {
          setSaving(true);
          try { await onSave(); } finally { setSaving(false); }
        }}><Text className="font-medium text-white">{t("dm.savedMessages", { defaultValue: "Saved messages" })}</Text></TouchableOpacity>}
        {/* Search */}
        <View className="mx-4 mb-3 border border-white/10 bg-white/5 rounded-xl px-3 py-2 flex-row items-center gap-2" style={searchMaterial.surface}>
          <Ionicons name="search" size={16} color="#A1A1AA" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            style={SEARCH_INPUT_CLEAR}
            onFocus={searchMaterial.onFocus}
            onBlur={searchMaterial.onBlur}
            placeholder={t("messages.searchConversations")}
            placeholderTextColor="#8B8D90"
            className="flex-1 text-white text-sm p-0 m-0"
          />
        </View>

        {/* List */}
        <FlatList
          renderScrollComponent={(props) => <SheetScrollView {...props} />}
          data={filtered}
          keyExtractor={(c) => c._id}
          renderItem={renderItem}
          style={{ maxHeight: 400 }}
          ListEmptyComponent={
            conversations.length === 0 && retry ? <LoadErrorState compact onRetry={retry} />
              : conversations.length === 0 && waiting ? <PageContentSkeleton section count={4} style={{ paddingVertical: 12 }} />
                : <SheetEmpty icon="messages" text={t("dm.noConversations")} />
          }
        />
      </View>
    </GlassModal>
  );
};

export const ForwardPickerModal = memo(ForwardPickerModalComponent);
export default ForwardPickerModal;
