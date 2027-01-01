import { useKeyboardSwap } from "../../hooks/useKeyboardSwap";
import { useTranslation as _useCopy } from 'react-i18next';
import { useDraftState } from '../../hooks/useDraftState';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Keyboard,
  AppState,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { pastedGif } from "../../libs/pasted-gif";
import SmartImage from "../common/SmartImage";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import LiveChatAttachSheet from "./LiveChatAttachSheet";
import WhenOpened from "../ui/WhenOpened";
import EmojiSheet from "../Upload/EmojiSheet";
import MentionSuggestions from "../common/MentionSuggestions";
import { useMentions } from "../../hooks/useMentions";
import { sendAIChat } from "../../services/ai.service";
import { ASSISTANT_USERNAME, mentionsAssistant } from "../../libs/assistant";
import { resolveChatGif, gifCaption } from "../../libs/chat-gif";
import type { LiveChatMessageData } from "../../services/livechat.service";
import { uploadLiveChatVoice } from "../../services/livechat.service";
import { toastError, toastInfo } from "../../libs/toast";
import { afterLateCommit, type SentText } from "../../libs/late-commit";
import { aiConsentDeclinedMessage, ensureAiConsent, hasAiConsent } from "../../libs/ai-consent";
import { useVoiceRecorder, VoiceNoteRecordingOverlay } from "../Comments/VoiceNoteRecorder";
import type { VoiceNoteResult } from "../Comments/VoiceNoteRecorder";
import { useComposeTranslate } from "../../hooks/useComposeTranslate";
import LanguageSelectModal from "../Settings/LanguageSelectModal";


const WARN_THRESHOLD = 50;

/**
 * Composer metrics. Every control is one CONTROL-tall box and the field pads
 * to the same height, so a single line of text sits on the icons' centre line
 * instead of drifting a few pixels off it. The field carries all of its own
 * padding — the TextInput's own box is zeroed, including Android's font
 * padding, which is what used to make the text ride high inside the row.
 */
const CONTROL = 38;

const CONTROL_BOX = { width: CONTROL, height: CONTROL } as const;
const INPUT_BOX = { minHeight: 52, maxHeight: 128 } as const;
const INPUT_TEXT = {
  margin: 0,
  padding: 0,
  paddingTop: 4,
  minHeight: 52,
  maxHeight: 128,
  includeFontPadding: false,
  textAlignVertical: "top",
} as const;

interface LiveChatInputProps {
  onSend: (content: string, replyTo?: string, audioUrl?: string, audioDuration?: number) => Promise<boolean>;
  incomingLink?: string;
  onIncomingLinkApplied?: () => void;
  replyingTo: LiveChatMessageData | null;
  onCancelReply: () => void;
  editingMessage: LiveChatMessageData | null;
  onCancelEdit: () => void;
  isBanned: boolean;
  maxLength?: number;
  canSend: boolean;
  /** False while the chat is still connecting. Typing stays open; only send waits. */
  connected?: boolean;
  onTyping: (isTyping: boolean) => void;
  slowMode?: boolean;
  slowModeSeconds?: number;
  onGifPress?: () => void;
  /** Sends a GIF pasted into the box. Resolves false when it did not go out. */
  onSendGif?: (url: string) => Promise<boolean>;
  /** Opens the photo library. The screen owns the pick, upload and send. */
  onPickFile?: () => void;
  /** A gift for everyone in the room to share. */
  onPickGift?: () => void;
  attachmentName?: string;
  onPickImage?: () => void;
  /** Sends the copied picture on the clipboard, as the DM composer does. */
  onPasteImage?: () => void;
  /** A picture chosen but not yet sent, shown as a strip above the field. */
  attachmentUri?: string | null;
  onRemoveAttachment?: () => void;
  /** Opens crop & draw on that picture, as on Build. Left out when it cannot be edited. */
  onEditAttachment?: () => void;
  /** True while that picture is being uploaded, so send stays pressed-out. */
  attachmentBusy?: boolean;
}

const LiveChatInput: React.FC<LiveChatInputProps> = ({
  onSend,
  incomingLink,
  onIncomingLinkApplied,
  replyingTo,
  onCancelReply,
  editingMessage,
  onCancelEdit,
  isBanned,
  maxLength = 500,
  canSend,
  connected = true,
  onTyping,
  slowMode,
  slowModeSeconds = 5,
  onGifPress,
  onSendGif,
  onPickFile,
  onPickGift,
  attachmentName,
  onPickImage,
  onPasteImage,
  attachmentUri,
  onRemoveAttachment,
  onEditAttachment,
  attachmentBusy,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  // Dark values in every theme: System Light turns greys around as they
  // render (libs/jsx/tone.js), so a light-only ink here came out near-white.
  const composerIconColor = '#A1A1AA';
  const composerActiveColor = '#F4F4F5';
  const [text, setText] = useDraftState(editingMessage ? `public:edit:${editingMessage._id}` : "public:composer", editingMessage?.content ?? "");
  useEffect(() => {
    if (!incomingLink || editingMessage) return;
    setText(previous => previous.split(/\s+/).includes(incomingLink)
      ? previous
      : previous.trim() ? `${previous.trimEnd()}\n${incomingLink}` : incomingLink);
    onIncomingLinkApplied?.();
  }, [editingMessage, incomingLink, onIncomingLinkApplied, setText]);
  const [attachOpen, setAttachOpen] = useState(false);
  // A copied screenshot or picture: offered as "Paste image" while typing,
  // since iOS text fields can't paste pictures (same as DMs).
  const [clipImage, setClipImage] = useState(false);
  const [focused, setFocused] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshClipImage = useCallback(() => {
    if (!onPasteImage) return;
    // Loaded on use: expo-clipboard's native module isn't there in tests.
    const { clipboardHasImage } = require("../../libs/clipboard-image") as typeof import("../../libs/clipboard-image");
    void clipboardHasImage().then(setClipImage);
  }, [onPasteImage]);
  useEffect(() => {
    const sub = onPasteImage
      ? AppState.addEventListener("change", (state) => { if (state === "active") refreshClipImage(); })
      : null;
    return () => {
      sub?.remove();
      if (blurTimer.current) clearTimeout(blurTimer.current);
    };
  }, [onPasteImage, refreshClipImage]);
  const handlePasteImage = useCallback(() => {
    setClipImage(false);
    onPasteImage?.();
  }, [onPasteImage]);
  const [emojiSheetOpen, setEmojiSheetOpen] = useState(false);
  const mentions = useMentions(text, setText);
  const translator = useComposeTranslate(text, setText, undefined, 'chat');
  const [cooldown, setCooldown] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const keyboardSwap = useKeyboardSwap(inputRef);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Leaving the chat mid slow-mode: drop the timer with the box.
  useEffect(() => () => {
    if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
  }, []);

  const handleVoiceRecordingComplete = useCallback(
    async (result: VoiceNoteResult) => {
      try {
        setUploadingVoice(true);
        const fileName = result.uri.split("/").pop() || "voice_note.m4a";
        const mimeType = result.mimeType || (Platform.OS === "ios" ? "audio/m4a" : "audio/mp4");

        const uploadRes = await uploadLiveChatVoice(result.uri, mimeType, fileName);
        if (uploadRes?.url) {
          const sent = await onSend(
            "",
            replyingTo?._id,
            uploadRes.url,
            uploadRes.duration || Math.round(result.durationMs / 1000)
          );
          if (sent) onCancelReply();
        }
      } catch (e) {
        console.error("[LiveChatInput] failed to upload voice", e);
        toastError(t("liveChat.voiceUploadFailed"));
      } finally {
        setUploadingVoice(false);
      }
    },
    [onSend, replyingTo, onCancelReply, t]
  );

  const recorder = useVoiceRecorder({
    onRecordingComplete: handleVoiceRecordingComplete,
    onCancel: () => {},
    holdAtLimit: true,
  });

  const handleStartRecording = useCallback(() => {
    Keyboard.dismiss();
    recorder.startRecording();
  }, [recorder]);

  // Reply puts the caret in the box with the keyboard up, straight away.
  const replyId = replyingTo?._id;
  useEffect(() => {
    if (!replyId) return;
    const id = setTimeout(() => inputRef.current?.focus(), 16);
    return () => clearTimeout(id);
  }, [replyId]);

  useEffect(() => {
    if (editingMessage) {
      setText.initialize(editingMessage.content || "");
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [editingMessage, setText]);

  const remaining = maxLength - text.length;
  const showCounter = remaining <= WARN_THRESHOLD;
  const isOverLimit = remaining < 0;

  // A pasted GIF, shown above the box until it is sent.
  const [gifUrl, setGifUrl] = useState<string | null>(null);
  const canSubmit = (!!text.trim() || !!attachmentUri || !!gifUrl) && !attachmentBusy;
  const sendDisabled = isBanned || !canSend || !connected || !canSubmit || cooldown || isOverLimit || enhancing;
  const sendInFlight = useRef(false);
  // The message that just left, in case the keyboard reports it once more.
  const sentText = useRef<SentText | null>(null);
  const handleSend = useCallback(async () => {
    const trimmed = text.trim();
    // A picture on its own is a message; only a wholly empty composer is not.
    if (sendInFlight.current || sendDisabled) return;
    // Reserve the send before consent can yield. A keyboard submit and a tap
    // on Send may arrive while that prompt is still open.
    sendInFlight.current = true;
    if (gifUrl && onSendGif && !editingMessage) {
      // A GIF has no caption: whatever is typed stays in the box.
      try { if (await onSendGif(gifUrl)) setGifUrl(null); } finally { sendInFlight.current = false; }
      return;
    }
    // Tagging @assistant sends the chat to an AI provider.
    if (mentionsAssistant(trimmed) && !hasAiConsent()) {
      if (!(await ensureAiConsent().catch(() => false))) {
        sendInFlight.current = false;
        toastInfo(aiConsentDeclinedMessage());
        return;
      }
    }
    // A new message leaves the box at once; waiting for the server's echo left
    // the sent words in it for the whole round trip. An edit keeps its text
    // until it is confirmed.
    const typed = text;
    if (!editingMessage) {
      sentText.current = { text: typed, at: Date.now() };
      setText("");
      inputRef.current?.clear();
    }
    let sent = false;
    try { sent = await onSend(trimmed, replyingTo?._id); } catch { sent = false; } finally { sendInFlight.current = false; }
    if (!sent) {
      // Put the words back unless something new has been typed since.
      sentText.current = null;
      if (!editingMessage) setText((current) => (current.trim() ? current : typed));
      return;
    }
    if (editingMessage && !setText.complete(text, "")) return;
    // Clear the native buffer too: multiline TextInput can retain its last
    // measured content height for one render after the controlled value clears.
    if (editingMessage) inputRef.current?.clear();
    mentions.reset();
    onCancelReply();
    if (editingMessage) onCancelEdit();

    if (slowMode && !editingMessage) {
      setCooldown(true);
      cooldownTimerRef.current = setTimeout(() => {
        setCooldown(false);
      }, (slowModeSeconds || 5) * 1000);
    }
  }, [text, gifUrl, onSendGif, sendDisabled, onSend, replyingTo, onCancelReply, slowMode, slowModeSeconds, editingMessage, onCancelEdit, setText]);

  /**
   * Appended rather than inserted at the caret: the field is multiline with a
   * mention tracker on its selection, and moving the caret out from under that
   * is how the suggestion list starts matching the wrong word.
   */
  const handlePickEmoji = useCallback((emoji: string) => {
    setText((prev) => prev + emoji);
  }, [setText]);

  const handlePickImage = useCallback(() => {
    setAttachOpen(false);
    onPickImage?.();
  }, [onPickImage]);

  const handlePickGif = useCallback(() => {
    setAttachOpen(false);
    keyboardSwap.swapTo(() => onGifPress?.());
  }, [onGifPress, keyboardSwap]);

  const handleEnhance = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed || enhancing) return;
    setEnhancing(true);
    try {
      const res = await sendAIChat({
        messages: [
          {
            role: "user" as const,
            content: `Enhance this message to be more engaging, clear, and well-written while keeping the same meaning and tone. Return ONLY the enhanced message text, nothing else.\n\nMessage: ${trimmed}`,
          },
        ],
      });
      if (res?.response) setText(res.response.trim());
    } catch (e) {
      console.error("[LiveChatInput] enhance error", e);
    } finally {
      setEnhancing(false);
    }
  }, [text, enhancing, setText]);

  const handleChangeText = useCallback(
    (typed: string) => {
      const kept = afterLateCommit(sentText.current, typed);
      if (kept === "") {
        setText("");
        inputRef.current?.clear();
        return;
      }
      const val = kept ?? typed;
      const gif = onSendGif && !editingMessage ? pastedGif(text, val) : null;
      if (gif) { setGifUrl(gif); return; }
      mentions.handleChangeText(val);
      if (val.length > 0) onTyping(true);
    },
    [mentions, onTyping, onSendGif, editingMessage, text, setText],
  );

  const disabled = isBanned || !canSend || !connected;
  // On a slow connection the room can take a while to join. Let people write
  // in the meantime; the send button waits for the connection instead.
  const typingLocked = isBanned || (connected && !canSend);
  const placeholder = isBanned
    ? t("liveChat.banned")
    : cooldown
    ? t("liveChat.slowMode", { seconds: slowModeSeconds })
    : replyingTo && !editingMessage
    ? t("governance.discussion.writeReply")
    : t("communities.typeMessage");

  // Web posts a GIF with its URL as the body, so quoting the body verbatim puts
  // an address in the composer where a photo or a voice note gets a label.
  const replyPreview = useMemo(() => {
    if (!replyingTo) return "";
    const gif = resolveChatGif(replyingTo);
    return (
      gifCaption(replyingTo, gif) ||
      (gif ? "GIF" : replyingTo.media?.length ? t("liveChat.photo") : "")
    );
  }, [replyingTo, t]);

  return (
    <View className="border-t border-white/25">
      {editingMessage && !recorder.isRecording && !uploadingVoice && (
        <View className="flex-row items-center px-4 py-2 bg-white/5 mx-3 mt-2 rounded-lg">
          <View className="flex-1 mr-2">
            <Text className="text-white text-[11px] font-medium">{t("liveChat.editingMessage")}</Text>
            <Text className="text-white/40 text-xs" numberOfLines={1}>
              {editingMessage.content}
            </Text>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.cancel")}
            onPress={() => { onCancelEdit(); setText.complete(text, ""); }}
            hitSlop={8}
          >
            <Icon name="X" size={18} color="#A6A9AC" />
          </TouchableOpacity>
        </View>
      )}

      {/* One slim line on the composer: an accent bar, Replying to <name>,
          the quoted text, and X. The line itself stays outlined in the chat. */}
      {replyingTo && !editingMessage && !recorder.isRecording && !uploadingVoice && (
        <Animated.View
          entering={FadeIn.duration(180)}
          style={{ flexDirection: "row", alignItems: "center", marginHorizontal: 12, marginTop: 10, borderRadius: 16, paddingVertical: 8, paddingLeft: 10, paddingRight: 10, borderWidth: 1, borderColor: "rgba(244,244,245,0.14)", backgroundColor: "rgba(244,244,245,0.06)" }}
        >
          <View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: "rgba(244,244,245,0.75)", marginRight: 10 }} />
          <Icon name="Reply" size={16} color={composerActiveColor} />
          <View className="flex-1 mx-2.5">
            <Text className="text-white text-[13px] font-semibold" numberOfLines={1}>
              {_copy("copy.3d393bf19a86", { defaultValue: "Replying to " })}{replyingTo.sender?.displayName || replyingTo.sender?.username || _copy("copy.04f8996da763", { defaultValue: "user" })}
            </Text>
            {!!replyPreview && (
              <Text className="text-white/55 text-xs" style={{ lineHeight: 16 }} numberOfLines={2}>
                {replyPreview}
              </Text>
            )}
          </View>
          <TouchableOpacity onPress={onCancelReply} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("common.close")}>
            <Icon name="X" size={18} color="#A6A9AC" />
          </TouchableOpacity>
        </Animated.View>
      )}

      <MentionSuggestions
        visible={mentions.showSuggestions}
        suggestions={mentions.suggestions}
        onSelect={mentions.selectMention}
        loading={mentions.loading}
      />

      {/* Only a confirmation now. The tag is discoverable through the mention
          list, so the composer does not carry a standing advert for it. */}
      {!disabled &&
        !editingMessage &&
        !recorder.isRecording &&
        !uploadingVoice &&
        mentionsAssistant(text) && (
          <View className="flex-row items-center gap-1 px-3 pt-1.5">
            <Icon name="Sparkles" size={11} color="#A6A9AC" />
            <Text className="text-white/50 text-[11px]">
              {ASSISTANT_USERNAME}{_copy("copy.77af58cd3096", { defaultValue: " will reply in chat" })}</Text>
          </View>
        )}

      {gifUrl && !editingMessage && !recorder.isRecording && !uploadingVoice && (
        <View className="px-4 pt-2">
          <View style={styles.photoThumb} className="bg-theme-neutrals-800">
            <SmartImage source={{ uri: gifUrl }} recyclingKey={gifUrl} style={styles.photoFill} contentFit="cover" />
            <TouchableOpacity className="dark-surface" style={styles.photoRemove} hitSlop={8} onPress={() => setGifUrl(null)}
              accessibilityRole="button" accessibilityLabel={t('liveChat.removeAttachment', 'Remove attachment')}>
              <View style={styles.photoChip}><Icon name="X" size={13} color="#FFFFFF" strokeWidth={2.4} /></View>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {attachmentUri && !recorder.isRecording && !uploadingVoice && (
        <View className="px-4 pt-2">
          {attachmentName ? (
          <View className="h-16 rounded-xl overflow-hidden bg-theme-neutrals-800" style={{ width: "100%" }}>
            <Text numberOfLines={2} className="px-4 py-2 text-white">{attachmentName}</Text>
            {attachmentBusy && (
              <View className="absolute inset-0 items-center justify-center dark-surface bg-black/50">
                <ActivityIndicator size="small" color="#F4F4F5" />
              </View>
            )}
            <TouchableOpacity
              onPress={onRemoveAttachment}
              className="absolute -top-1.5 -right-1.5 bg-white rounded-full w-5 h-5 items-center justify-center"
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t('liveChat.removeAttachment', 'Remove attachment')}
            >
              <Icon name="X" size={12} color="#09090B" />
            </TouchableOpacity>
          </View>
          ) : (
          // Same thumbnail as "Attach images" on Build: remove top right, crop & draw top left.
          <View style={styles.photoThumb} className="bg-theme-neutrals-800">
            <SmartImage source={{ uri: attachmentUri }} recyclingKey={attachmentUri} style={styles.photoFill} contentFit="cover" />
            {attachmentBusy && (
              <View className="absolute inset-0 items-center justify-center dark-surface bg-black/50" accessibilityRole="progressbar" accessibilityLabel={t('chat.photoUploading')}>
                <ActivityIndicator size="small" color="#F4F4F5" />
              </View>
            )}
            <TouchableOpacity className="dark-surface" style={styles.photoRemove} hitSlop={8} onPress={onRemoveAttachment}
              accessibilityRole="button" accessibilityLabel={t('liveChat.removeAttachment', 'Remove attachment')}>
              <View style={styles.photoChip}><Icon name="X" size={13} color="#FFFFFF" strokeWidth={2.4} /></View>
            </TouchableOpacity>
            {onEditAttachment && !attachmentBusy && (
              <TouchableOpacity className="dark-surface" style={styles.photoEdit} hitSlop={8} onPress={onEditAttachment}
                accessibilityRole="button" accessibilityLabel={t('upload.cropRotate')}>
                <View style={styles.photoChip}><Icon name="Crop" size={13} color="#FFFFFF" strokeWidth={2.2} /></View>
              </TouchableOpacity>
            )}
          </View>
          )}
        </View>
      )}

      {onPasteImage && focused && clipImage && !attachmentUri && !editingMessage && !disabled && !recorder.isRecording && !uploadingVoice && (
        <Animated.View entering={FadeIn.duration(150)} className="mx-3 mt-2 flex-row">
          <TouchableOpacity
            onPress={handlePasteImage}
            activeOpacity={0.7}
            className="flex-row items-center rounded-lg px-3 py-1.5 bg-theme-neutrals-800"
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("dm.pasteImage", { defaultValue: "Paste image" })}
          >
            <Icon name="ClipboardPaste" size={14} color="#D4D4D8" />
            <Text className="ml-1.5 text-[13px] font-semibold text-white">{t("dm.pasteImage", { defaultValue: "Paste image" })}</Text>
          </TouchableOpacity>
        </Animated.View>
      )}

      {uploadingVoice ? (
        <View className="flex-row items-center justify-center py-4 bg-theme-neutrals-800 rounded-xl mx-2 my-1.5">
          <ActivityIndicator size="small" color={composerActiveColor} />
          <Text className="text-white/70 text-sm ml-2">{t("liveChat.uploadingVoice")}</Text>
        </View>
      ) : recorder.isRecording ? (
        <VoiceNoteRecordingOverlay recorder={recorder} />
      ) : (
        <View>
          <View className="mx-3 mt-3" style={INPUT_BOX}>
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={handleChangeText}
              onSelectionChange={mentions.handleSelectionChange}
              onFocus={() => {
                if (blurTimer.current) clearTimeout(blurTimer.current);
                setFocused(true);
                refreshClipImage();
              }}
              onBlur={() => {
                // A beat late, so tapping "Paste image" (which blurs the
                // field) still lands on the chip.
                blurTimer.current = setTimeout(() => setFocused(false), 250);
              }}
              placeholder={placeholder}
              placeholderTextColor="#8B8D90"
              multiline
              returnKeyType={Platform.OS === "ios" ? "send" : undefined}
              submitBehavior={Platform.OS === "ios" ? "submit" : "newline"}
              onSubmitEditing={Platform.OS === "ios" ? handleSend : undefined}
              maxLength={maxLength}
              editable={!typingLocked && !enhancing}
              className="text-white text-[14px] leading-5"
              style={INPUT_TEXT}
            />
          </View>

        <View className="flex-row items-center justify-between px-2 pb-2 pt-1">
          {/* In place before the room connects, so the buttons beside it never move. */}
          {!typingLocked && (
            <TouchableOpacity
              disabled={disabled}
              onPress={() => keyboardSwap.swapTo(() => setAttachOpen(true))}
              className="items-center justify-center"
              hitSlop={4}
              activeOpacity={0.6}
              style={CONTROL_BOX}
              accessibilityRole="button"
              accessibilityLabel={t('liveChat.attach', 'Add a photo, GIF or emoji')}
            >
              <Icon name="Plus" size={22} color="#A6A9AC" />
            </TouchableOpacity>
          )}

          {showCounter && (
            <View className="items-center justify-center px-1" style={{ height: CONTROL }}>
              <Text
                className={`text-[11px] font-medium ${
                  isOverLimit ? "text-white/80" : remaining <= 20 ? "text-amber-400" : "text-white/30"
                }`}
              >
                {remaining}
              </Text>
            </View>
          )}

          <TouchableOpacity onPress={handlePickGif} disabled={disabled} style={CONTROL_BOX} className="items-center justify-center" accessibilityRole="button" accessibilityLabel={t("liveChat.attachGif")}><Icon name="Smile" size={20} color={composerIconColor} /></TouchableOpacity>
          <TouchableOpacity onPress={handlePickImage} disabled={disabled || attachmentBusy} style={CONTROL_BOX} className="items-center justify-center" accessibilityRole="button" accessibilityLabel={t("dm.attachPhotoOrVideo")}><Icon name="Image" size={20} color={composerIconColor} /></TouchableOpacity>
          <TouchableOpacity delayLongPress={380} onLongPress={handleStartRecording} onAccessibilityTap={handleStartRecording} disabled={disabled} style={CONTROL_BOX} className="items-center justify-center" accessibilityRole="button" accessibilityLabel={t("liveChat.recordVoice")}><Icon name="Mic" size={20} color={composerIconColor} /></TouchableOpacity>
          <TouchableOpacity
            onPress={() => void translator.translate()}
            onLongPress={translator.openPicker}
            disabled={disabled || translator.busy || !text.trim()}
            style={CONTROL_BOX}
            className="items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel={t("common.translate")}
          >
            {translator.busy ? <ActivityIndicator size={18} color={composerActiveColor} /> : <Icon name="Languages" size={20} color={text.trim() ? composerIconColor : "#52525B"} />}
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleEnhance}
            className="items-center justify-center"
            hitSlop={4}
            activeOpacity={0.6}
            style={CONTROL_BOX}
            disabled={!text.trim() || enhancing}
            accessibilityRole="button"
            accessibilityLabel={t("liveChat.enhanceMessage")}
            accessibilityState={{ disabled: !text.trim() || enhancing }}
          >
            {enhancing ? (
              <ActivityIndicator size={18} color={composerActiveColor} />
            ) : (
              <Icon
                name="Sparkles"
                size={22}
                color={text.trim() ? composerActiveColor : "#52525B"}
              />
            )}
          </TouchableOpacity>

            <TouchableOpacity
              onPress={handleSend}
              disabled={sendDisabled}
              className="items-center justify-center"
              hitSlop={4}
              style={CONTROL_BOX}
              accessibilityRole="button"
              accessibilityLabel={t("liveChat.sendMessage")}
              accessibilityState={{
                disabled: sendDisabled,
              }}
            >
              {attachmentBusy ? (
                <ActivityIndicator size={18} color={composerActiveColor} />
              ) : (
                <Icon
                  name={editingMessage ? "Check" : "Send"}
                  size={22}
                  color={canSubmit && !disabled && !cooldown && !isOverLimit ? composerActiveColor : "#52525B"}
                />
              )}
            </TouchableOpacity>

        </View>
        </View>
      )}

      <WhenOpened open={attachOpen}>
        {() => (
          <LiveChatAttachSheet
            visible={attachOpen}
            onClose={() => {
              setAttachOpen(false);
              keyboardSwap.restore();
            }}
            onPickFile={onPickFile && (() => {
              setAttachOpen(false);
              setTimeout(onPickFile, 250);
            })}
            onPickGift={onPickGift && (() => {
              setAttachOpen(false);
              setTimeout(onPickGift, 250);
            })}
            onPickImage={handlePickImage}
            onPickGif={handlePickGif}
            onPickEmoji={handlePickEmoji}
            onMoreEmoji={() => {
              // One modal at a time: let the attach sheet finish closing first.
              setAttachOpen(false);
              setTimeout(() => setEmojiSheetOpen(true), 250);
            }}
          />
        )}
      </WhenOpened>
      <WhenOpened open={translator.pickerOpen}>
        {() => (
          <LanguageSelectModal
            visible={translator.pickerOpen}
            onClose={translator.closePicker}
            onSelect={translator.choose}
            selected={translator.lang}
            title={t("common.translate")}
            subtitle=""
          />
        )}
      </WhenOpened>
      <WhenOpened open={emojiSheetOpen}>
        {() => (
          <EmojiSheet
            visible={emojiSheetOpen}
            onClose={() => {
              setEmojiSheetOpen(false);
              keyboardSwap.restore();
            }}
            onSelect={handlePickEmoji}
            keepOpen
          />
        )}
      </WhenOpened>
    </View>
  );
};

// Build's composer thumbnail and chips (FeatureRequestsScreen promptThumbnail / pickChip).
const styles = {
  photoThumb: { width: 112, height: 80, borderRadius: 10, overflow: "hidden" },
  photoFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  photoEdit: { position: "absolute", top: 4, left: 4, width: 26, height: 26 },
  photoRemove: { position: "absolute", top: 4, right: 4, width: 26, height: 26 },
  photoChip: {
    flex: 1,
    borderRadius: 13,
    backgroundColor: "hsla(0,0%,0%,0.78)",
    borderWidth: 1,
    borderColor: "hsla(0,0%,100%,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
} as const;

export default memo(LiveChatInput);
