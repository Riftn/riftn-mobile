import React, { memo, useCallback, useMemo, useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import ConfirmModal from "../common/ConfirmModal";
import { resolveChatGif, gifCaption } from "../../libs/chat-gif";
import { linkWords } from "../../libs/link-words";
import type { LiveChatMessageData } from "../../services/livechat.service";

import { formatCount } from '../../libs/format-count';
interface PinnedMessagesBarProps {
  pinnedMessages: LiveChatMessageData[];
  onPinnedPress?: (msg: LiveChatMessageData) => void;
  onUnpin?: (msg: LiveChatMessageData) => void;
  isModerator?: boolean;
}

const PinnedMessagesBar: React.FC<PinnedMessagesBarProps> = ({
  pinnedMessages,
  onPinnedPress,
  onUnpin,
  isModerator,
}) => {
  const { t } = useTranslation();
  const [activeIndex, setActiveIndex] = useState(0);

  const count = pinnedMessages.length;
  const safeIndex = activeIndex >= count ? 0 : activeIndex;
  const current = pinnedMessages[safeIndex];

  const handlePress = useCallback(() => {
    if (count > 1) {
      // Cycle to next pinned message
      setActiveIndex((prev) => (prev + 1) % count);
    }
    if (current) onPinnedPress?.(current);
  }, [count, current, onPinnedPress]);

  const [unpinConfirmVisible, setUnpinConfirmVisible] = useState(false);

  const handleUnpin = useCallback(() => {
    if (!current || !onUnpin) return;
    setUnpinConfirmVisible(true);
  }, [current, onUnpin]);

  const confirmUnpin = useCallback(() => {
    setUnpinConfirmVisible(false);
    if (!current || !onUnpin) return;
    onUnpin(current);
    if (safeIndex >= count - 1 && count > 1) {
      setActiveIndex(0);
    }
  }, [current, onUnpin, safeIndex, count]);

  const senderName = useMemo(() => {
    if (!current?.sender) return t("liveChat.user");
    return current.sender.displayName || current.sender.username || t("liveChat.user");
  }, [current, t]);

  // A pin's one-line summary. Web posts a GIF with its URL as the body, so the
  // raw text would put an address here where every other kind gets a label.
  const preview = useMemo(() => {
    if (!current) return "";
    const gif = resolveChatGif(current);
    return (
      linkWords(gifCaption(current, gif)) ||
      (gif ? "GIF" : current.media?.length ? t("liveChat.photo") : t("liveChat.message"))
    );
  }, [current, t]);

  if (!current) return null;

  return (<>
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.7}
      className="flex-row items-center bg-theme-neutrals-900/95 border-b border-white/5 px-3 py-2.5"
    >
      <Icon name="Pin" size={15} color="#A1A1AA" />

      {/* Content */}
      <View className="flex-1 ml-3 mr-2">
        <View className="flex-row items-center gap-1.5">
          <Text className="text-theme-neutrals-300 text-[11px] font-semibold">
            {t("liveChat.pinnedMessage")}
          </Text>
          {count > 1 && (
            <Text className="text-white/40 text-[11px]">
              {safeIndex + 1}/{formatCount(count)}
            </Text>
          )}
        </View>
        <Text className="text-white/60 text-[12px] mt-0.5" numberOfLines={1}>
          {preview}
        </Text>
      </View>

      {/* Sender name */}
      <Text className="text-white/60 text-[11px] mr-2" numberOfLines={1}>
        {senderName}
      </Text>

      {/* Unpin button — mods only */}
      {isModerator && onUnpin && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("publicChat.unpin")}
          onPress={handleUnpin}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          activeOpacity={0.6}
          className="p-1"
        >
          <Icon name="X" size={16} color="rgba(255,255,255,0.35)" />
        </TouchableOpacity>
      )}
    </TouchableOpacity>

    <ConfirmModal
      visible={unpinConfirmVisible}
      title={t("liveChat.unpinTitle")}
      description={t("liveChat.unpinConfirm")}
      confirmText={t("liveChat.unpinMessage")}
      confirmKind="danger"
      onConfirm={confirmUnpin}
      onCancel={() => setUnpinConfirmVisible(false)}
    />
  </>);
};

export default memo(PinnedMessagesBar);
