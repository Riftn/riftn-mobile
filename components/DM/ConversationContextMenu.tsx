import MessageActionLayer from "../Chat/MessageActionLayer";
import type { MessageLayout } from "../Chat/measureMessageRow";
import MessageSurface from "../DM/MessageSurface";
import React, { memo, useCallback, useMemo } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Platform,
  Pressable,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tabBarPillTop } from "../../navigation/tabBarLayout";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { localizeDmCallPreview } from "../../libs/callNote";
import Avatar from "../common/Avatar";
import { getAvatarUrl } from "../../libs/misc";
import { formatRelativeFromNow } from "../../libs/date.util";
import type { DmConversation, DmMessage, DmUser } from "../../services/dm/dm.types";
import { encryptedMediaLabel } from "../../libs/dm-e2ee/media-label";
import { previewLinks } from "../../libs/dehub-links";


interface ConversationContextMenuProps {
  visible: boolean;
  layout?: MessageLayout;
  conversation: DmConversation | null;
  otherUser: DmUser | undefined;
  onClose: () => void;
  onOpenChat: () => void;
  onBlock: () => void;
  onDelete: () => void;
  /** Start picking several chats at once, beginning with this one. */
  onSelectMany?: () => void;
  /** Put this chat in one of the person's Chat tabs. */
  onAddToTab?: () => void;
  /** Toggle free access for this user (creator only). */
  onToggleFreeAccess?: () => void;
  /** Whether this user currently has free DM access. */
  peerHasFreeAccess?: boolean;
  /** Whether the current user is a creator with per-message fee. */
  isCreator?: boolean;
  /** This chat's notifications are muted. */
  muted?: boolean;
  /** Mute or unmute this chat's notifications. */
  onToggleMute?: () => void;
  archived?: boolean;
  onToggleArchive?: () => void;
  /** This chat sits at the top of the list. */
  pinned?: boolean;
  onTogglePin?: () => void;
}


interface ActionRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  destructive?: boolean;
}

const ActionRow: React.FC<ActionRowProps> = ({
  icon,
  label,
  onPress,
  destructive,
}) => (
  <TouchableOpacity
    onPress={onPress}
    activeOpacity={0.6}
    className="flex-row items-center px-4 py-3"
  >
    <View className="w-8 items-center">
      <Ionicons
        name={icon}
        size={20}
        color={destructive ? "#F4F4F5" : "#F9FBFF"}
      />
    </View>
    <Text
      className={`ml-3 text-[15px] ${
        destructive ? "text-white/80" : "text-theme-neutrals-100"
      }`}
    >
      {label}
    </Text>
  </TouchableOpacity>
);


const ConversationContextMenuComponent: React.FC<ConversationContextMenuProps> = ({
  visible,
  layout,
  conversation,
  otherUser,
  onClose,
  onOpenChat,
  onBlock,
  onDelete,
  onSelectMany,
  onAddToTab,
  onToggleFreeAccess,
  peerHasFreeAccess,
  isCreator,
  muted,
  onToggleMute,
  archived,
  onToggleArchive,
  pinned,
  onTogglePin,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const displayName = otherUser?.displayName || otherUser?.username || t("settings.unknown");
  const username = otherUser?.username;
  const avatarUrl = getAvatarUrl(otherUser?.avatarImageUrl);

  // Latest message preview
  const { previewText, timeStr } = useMemo(() => {
    if (!conversation) return { previewText: "", timeStr: "" };
    const msgs = conversation.messages;
    const last = msgs?.[0] as DmMessage | undefined;
    if (!last) return { previewText: t("communities.noMessagesYet"), timeStr: "" };
    const isMine = last.author === "me";
    let text = "";
    if (last.msgType === "voice") text = t("dm.voiceNote");
    else if (last.msgType === "gif") text = "GIF";
    else if (last.msgType === "media") text = last.encMedia ? encryptedMediaLabel(last.encMedia, t) : t("dm.photo");
    else text = localizeDmCallPreview(last, t) ?? previewLinks(last.content ?? "").replace(/\n/g, " ");
    if (isMine) text = t("dm.youSaid", { text });
    const ts = formatRelativeFromNow(last.createdAt || conversation.lastMessageAt);
    return { previewText: text, timeStr: ts };
  }, [conversation, t]);

  const run = useCallback((action?: () => void, delay = 100) => {
    onClose();
    if (!action) return;
    if (Platform.OS === "android") action();
    else setTimeout(action, delay);
  }, [onClose]);
  const handleOpen = () => run(onOpenChat);
  const handleBlock = () => run(onBlock);
  const handleDelete = () => run(onDelete);

  const handleSelectMany = useCallback(() => {
    onClose();
    onSelectMany?.();
  }, [onClose, onSelectMany]);

  const handleAddToTab = () => run(onAddToTab, 250);

  const handleToggleMute = useCallback(() => {
    onClose();
    onToggleMute?.();
  }, [onClose, onToggleMute]);

  const handleToggleFreeAccess = () => run(onToggleFreeAccess);

  if (!visible || !conversation) return null;

  const contents = (
    <>
      {/* Preview header */}
      <TouchableOpacity
        onPress={handleOpen}
        activeOpacity={0.7}
        className="flex-row items-center px-4 pt-4 pb-3"
      >
        <Avatar
          uri={avatarUrl && avatarUrl !== "default-avatar" ? avatarUrl : undefined}
          size={48}
          name={displayName}
        />
        <View className="flex-1 ml-3">
          <Text className="text-white text-[16px] font-semibold" numberOfLines={1}>
            {displayName}
          </Text>
          {username && username !== displayName && (
            <Text className="text-theme-neutrals-400 text-[12px] mt-0.5" numberOfLines={1}>
              @{username}
            </Text>
          )}
        </View>
        {timeStr ? (
          <Text className="text-theme-neutrals-500 text-[11px]">{timeStr}</Text>
        ) : null}
      </TouchableOpacity>

      {/* Message preview */}
      {previewText ? (
        <View className="px-4 pb-3">
          <View className="bg-theme-neutrals-700/50 rounded-xl px-3 py-2">
            <Text className="text-theme-neutrals-300 text-[13px]" numberOfLines={2}>
              {previewText}
            </Text>
          </View>
        </View>
      ) : null}

      <View className="h-[1px] bg-theme-neutrals-700/60" />

      {/* Actions */}
      <ActionRow icon="chatbubble-outline" label={t("dm.openChat")} onPress={handleOpen} />
      {onSelectMany && (
        <ActionRow icon="checkmark-circle-outline" label={t("chatBulk.select", { defaultValue: "Select" })} onPress={handleSelectMany} />
      )}
      {onAddToTab && (
        <ActionRow icon="folder-open-outline" label={t("chatTabs.addToTab", { defaultValue: "Add to tab" })} onPress={handleAddToTab} />
      )}
      {onTogglePin && (
        <ActionRow icon="pin-outline"
          label={pinned ? t("communities.unpin", { defaultValue: "Unpin" }) : t("communities.pin", { defaultValue: "Pin" })}
          onPress={() => { onClose(); onTogglePin(); }}
        />
      )}
      {onToggleArchive && (
        <ActionRow icon="archive-outline"
          label={archived ? t("editor.cloud.restore", { defaultValue: "Restore" }) : t("stores.archive", { defaultValue: "Archive" })}
          onPress={() => { onClose(); onToggleArchive(); }}
        />
      )}
      {onToggleMute && (
        <ActionRow
          icon={muted ? "notifications-outline" : "notifications-off-outline"}
          label={muted ? t("common.unmute", { defaultValue: "Unmute" }) : t("common.mute", { defaultValue: "Mute" })}
          onPress={handleToggleMute}
        />
      )}
      {isCreator && onToggleFreeAccess && (
        <ActionRow
          icon={peerHasFreeAccess ? "remove-circle-outline" : "shield-checkmark-outline"}
          label={peerHasFreeAccess ? t("dm.removeFreeAccess") : t("dm.grantFreeAccess")}
          onPress={handleToggleFreeAccess}
        />
      )}
      <ActionRow icon="ban-outline" label={t("dm.blockUser")} onPress={handleBlock} destructive />
      <ActionRow icon="trash-outline" label={t("dm.deleteConversation")} onPress={handleDelete} destructive />
    </>
  );
  if (Platform.OS === "android") {
    return (
      // The chats list sits under the floating tab bar: keep Block and Delete
      // above it (Requests cdaf2dac).
      <MessageActionLayer row={layout} keyboardInset="auto" onClose={onClose} radius={12}
        bottomInset={tabBarPillTop(insets.bottom, Platform.OS) + 8}>
        {contents}
      </MessageActionLayer>
    );
  }

  return (
    <Modal transparent={false} presentationStyle="fullScreen" animationType="none" statusBarTranslucent onRequestClose={onClose} navigationBarTranslucent>
      {/* Keep the thread covered from the first frame, including during menu animations. */}
      <Pressable style={{ flex: 1 }} onPress={onClose}>
        <MessageSurface material={false} />
      </Pressable>

      {/* Center card */}
      <Animated.View
        entering={FadeIn.duration(200)}
        exiting={FadeOut.duration(150)}
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          justifyContent: "center",
          alignItems: "center",
          paddingHorizontal: 24,
        }}
      >
        <Pressable>
          <View className="rounded-xl overflow-hidden w-full" style={{ minWidth: 280, maxWidth: 340 }}>
              <MessageSurface radius={12} />
            {contents}
          </View>
        </Pressable>
      </Animated.View>
    </Modal>
  );
};

export default memo(ConversationContextMenuComponent);
