/**
 * CommentMediaPreview — Shows a preview of the selected media (image/GIF/voice note)
 * above the comment input bar before sending.
 *
 * - Image: compact thumbnail with overlay X (matches chat screen style)
 * - GIF: compact thumbnail with overlay X (matches chat screen style)
 * - Voice note: VoiceNotePlayer waveform with remove (trash) and send buttons
 */
import React, { memo, useCallback } from "react";
import { View, TouchableOpacity, ActivityIndicator } from "react-native";
import SmartImage from "../common/SmartImage";
import Icon from "../ui/Icon";
import VoiceNotePlayer from "./VoiceNotePlayer";
import { useTranslation } from "react-i18next";

export type MediaAttachment =
  | { type: "image"; uri: string }
  | { type: "gif"; url: string }
  | { type: "audio"; uri: string; durationMs: number }
  /** A video clip picked with the paperclip. */
  | { type: "video"; uri: string; mimeType?: string; thumbnailUri?: string }
  /** An audio FILE picked with the paperclip (not a recorded voice note). */
  | { type: "audiofile"; uri: string; mimeType: string; name?: string };

interface CommentMediaPreviewProps {
  media: MediaAttachment;
  onRemove: () => void;
  onSend: () => void;
  sending?: boolean;
  /** The text box below carries its own send button (photo + message). */
  hideSend?: boolean;
}

const CommentMediaPreviewComponent: React.FC<CommentMediaPreviewProps> = ({
  media,
  onRemove,
  onSend,
  sending = false,
  hideSend = false,
}) => {
  const { t } = useTranslation();
  const handleRemove = useCallback(() => onRemove(), [onRemove]);
  const handleSend = useCallback(() => onSend(), [onSend]);

  if (media.type === "audio" || media.type === "audiofile") {
    return (
      <View className="flex-row items-center px-4 py-2 bg-theme-neutrals-800/80">
        <TouchableOpacity
          onPress={handleRemove}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t("comments.removeVoiceNote")}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          className="mr-2 w-[34px] h-[34px] rounded-[9px] border border-white/10 bg-white/10 items-center justify-center"
        >
          <Icon name="Trash2" size={16} color="#F4F4F5" />
        </TouchableOpacity>

        <View className="flex-1">
          <VoiceNotePlayer
            audioUrl={media.uri}
            duration={media.type === "audio" ? media.durationMs / 1000 : undefined}
            compact
          />
        </View>

        <TouchableOpacity
          onPress={handleSend}
          activeOpacity={0.7}
          disabled={sending}
          accessibilityRole="button"
          accessibilityLabel={t("tip.send")}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          className="ml-2 w-[34px] h-[34px] rounded-[9px] bg-white items-center justify-center"
        >
          <Icon name="Send" size={16} color="#000" />
        </TouchableOpacity>
      </View>
    );
  }

  // Image or GIF preview — chat-screen style (compact thumbnail with overlay X)
  const uri = media.type === "image" ? media.uri : media.type === "video" ? media.thumbnailUri || "" : media.url;

  return (
    <View className="px-4 py-2 bg-theme-neutrals-800/80 flex-row items-center">
      {/* The X sits outside the clipped thumbnail and carries its own dark
          fill on an inner View, so no theme pass or rounded clip can hide it
          over a white picture. */}
      <View style={{ width: 64, height: 64, marginRight: 12 }}>
      <View className="w-16 h-16 rounded-lg overflow-hidden bg-theme-neutrals-700">
        <SmartImage
          source={{ uri }}
          recyclingKey={uri}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
        />
        {media.type === "video" && (
          <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
            <Icon name="CirclePlay" size={24} color="#FFFFFF" />
          </View>
        )}
      </View>
        <TouchableOpacity
          onPress={handleRemove}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={t("comments.removeMedia")}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={{ position: "absolute", top: -6, right: -6, zIndex: 2, elevation: 2 }}
          className="dark-surface"
        >
          <View style={REMOVE_CHIP}>
            <Icon name="X" size={14} color="#FFFFFF" />
          </View>
        </TouchableOpacity>
      </View>

      <View className="flex-1" />

      {!hideSend && <TouchableOpacity
        onPress={handleSend}
        activeOpacity={0.7}
        disabled={sending}
        accessibilityRole="button"
        accessibilityLabel={t("tip.send")}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        className="w-9 h-9 rounded-xl bg-white items-center justify-center"
      >
        {sending ? (
          <ActivityIndicator size="small" color="#000" />
        ) : (
          <Icon name="Send" size={16} color="#000" />
        )}
      </TouchableOpacity>}
    </View>
  );
};

const REMOVE_CHIP = {
  width: 24,
  height: 24,
  borderRadius: 7,
  backgroundColor: "hsla(0, 0%, 0%, 0.72)",
  borderWidth: 1,
  borderColor: "hsla(0, 0%, 100%, 0.85)",
  alignItems: "center" as const,
  justifyContent: "center" as const,
};

export const CommentMediaPreview = memo(CommentMediaPreviewComponent);
export default CommentMediaPreview;
