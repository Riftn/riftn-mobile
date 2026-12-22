/**
 * CommentMediaPreview — Shows a preview of the selected media (image/GIF/voice note)
 * above the comment input bar before sending.
 *
 * - Image: compact thumbnail with overlay X (matches chat screen style)
 * - GIF: compact thumbnail with overlay X (matches chat screen style)
 * - Voice note: VoiceNotePlayer waveform with remove (trash) and send buttons
 */
import React, { memo, useCallback, useState } from "react";
import { View, TouchableOpacity, ActivityIndicator } from "react-native";
import SmartImage from "../common/SmartImage";
import Icon from "../ui/Icon";
import VoiceNotePlayer from "./VoiceNotePlayer";
import { COMPOSER } from "./composerLayout";
import { useTranslation } from "react-i18next";
import { optionalSkia } from "../../libs/skia";
import type { StudioResult } from "../Upload/PhotoStudio";
import type { StudioEdits } from "../Upload/studioPaint";

/** The message photo editor; null on builds without Skia. */
const PhotoStudio = optionalSkia(
  () => require("../Upload/PhotoStudio").default as typeof import("../Upload/PhotoStudio").default,
);

export type MediaAttachment =
  /** editBaseUri + studioEdits: the untouched photo and its edits, so the editor reopens as it was left. */
  | { type: "image"; uri: string; mimeType?: string; editBaseUri?: string; studioEdits?: StudioEdits }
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
  /** With this, tapping a photo opens the photo editor and hands back the edited photo. */
  onChange?: (media: MediaAttachment) => void;
  /** Just the tile and its X, for a row of several photos (no band, no send). */
  bare?: boolean;
  /** Audio only: sits above the player inside the same box, who the reply is to. */
  header?: React.ReactNode;
}

const CommentMediaPreviewComponent: React.FC<CommentMediaPreviewProps> = ({
  media,
  onRemove,
  onSend,
  sending = false,
  hideSend = false,
  onChange,
  bare = false,
  header,
}) => {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const handleRemove = useCallback(() => onRemove(), [onRemove]);
  const handleSend = useCallback(() => onSend(), [onSend]);

  if (media.type === "audio" || media.type === "audiofile") {
    return (
      // The same box the recording sat in, so stopping a take only swaps its row.
      <View
        style={{
          margin: COMPOSER.gutter,
          paddingLeft: 5,
          paddingRight: 5,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.08)",
          backgroundColor: "rgba(255,255,255,0.08)",
        }}
      >
        {header ? <View style={{ paddingTop: 10, paddingHorizontal: 7 }}>{header}</View> : null}
        <View className="flex-row items-center" style={{ minHeight: 44 }}>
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
      </View>
    );
  }

  // Image or GIF preview — chat-screen style (compact thumbnail with overlay X)
  const uri = media.type === "image" ? media.uri : media.type === "video" ? media.thumbnailUri || "" : media.url;
  const editable = !!PhotoStudio && !!onChange && media.type === "image"
    && media.mimeType !== "image/gif" && !/\.gif(\?|$)/i.test(media.uri);

  return (
    <View className={bare ? "flex-row items-center" : "px-4 py-2 bg-theme-neutrals-800/80 flex-row items-center"}>
      {/* The X sits outside the clipped thumbnail and carries its own dark
          fill on an inner View, so no theme pass or rounded clip can hide it
          over a white picture. */}
      <View style={{ width: PHOTO_TILE_SIZE, height: PHOTO_TILE_SIZE, marginRight: bare ? 0 : 12 }}>
      <TouchableOpacity
        disabled={!editable}
        onPress={() => setEditing(true)}
        activeOpacity={0.85}
        accessibilityRole={editable ? "button" : undefined}
        accessibilityLabel={editable ? t("upload.studio.title") : undefined}
        testID="comment-photo-edit"
        style={{ width: 64, height: 64 }}
      >
      <View className="w-16 h-16 rounded-lg overflow-hidden bg-theme-neutrals-700" style={TILE_CLIP}>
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
        {editable && (
          <View pointerEvents="none" className="dark-surface" style={EDIT_CHIP}>
            <Icon name="Pencil" size={12} color="#FFFFFF" strokeWidth={2.2} />
          </View>
        )}
      </View>
      </TouchableOpacity>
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

      {!bare && <View className="flex-1" />}

      {!hideSend && !bare && <TouchableOpacity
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
      {editing && PhotoStudio && media.type === "image" && (
        <PhotoStudio
          photos={[{ baseUri: media.editBaseUri ?? media.uri, mimeType: media.mimeType, edits: media.studioEdits }]}
          startIndex={0}
          startTab="crop"
          onClose={() => setEditing(false)}
          onDone={(results: StudioResult[]) => {
            setEditing(false);
            const r = results[0];
            if (!r) return;
            onChange?.({
              type: "image",
              uri: r.uri,
              mimeType: r.mimeType,
              editBaseUri: media.editBaseUri ?? media.uri,
              studioEdits: r.edits,
            });
          }}
        />
      )}
    </View>
  );
};

const TILE_CLIP = { borderRadius: 8, overflow: "hidden" as const };

const EDIT_CHIP = {
  position: "absolute" as const,
  left: 4,
  bottom: 4,
  width: 22,
  height: 22,
  borderRadius: 7,
  backgroundColor: "hsla(0, 0%, 0%, 0.6)",
  alignItems: "center" as const,
  justifyContent: "center" as const,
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

/** One preview tile's size; the Requests photo row uses it for every tile. */
export const PHOTO_TILE_SIZE = 64;

/**
 * A queued photo in a row of several: the same 64pt tile and corner X as the
 * first photo's preview, so every photo in the row matches.
 */
export const CommentPhotoTile = memo(function CommentPhotoTile({ uri, onRemove }: { uri: string; onRemove: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ width: PHOTO_TILE_SIZE, height: PHOTO_TILE_SIZE }}>
      <View className="w-16 h-16 rounded-lg overflow-hidden bg-theme-neutrals-700" style={TILE_CLIP}>
        <SmartImage source={{ uri }} recyclingKey={uri} style={{ width: "100%", height: "100%" }} contentFit="cover" />
      </View>
      <TouchableOpacity
        onPress={onRemove}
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
  );
});

export const CommentMediaPreview = memo(CommentMediaPreviewComponent);
export default CommentMediaPreview;
