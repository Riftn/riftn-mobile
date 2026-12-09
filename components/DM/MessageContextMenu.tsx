import { openMessageReport } from "../common/MessageReportHost";
import MessageSurface from "../DM/MessageSurface";
import MessageActionLayer from "../Chat/MessageActionLayer";
import React, { memo, useCallback, useMemo, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
} from "react-native";
import SmartImage from "../common/SmartImage";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import PaymentBadge from "./PaymentBadge";
import { getAvatarUrl, buildCdnPath } from "../../libs/misc";
import { canLinkMessage, copyLinkLabel } from "../../libs/chatMessageLink";
import { copyToClipboard } from "../../libs/clipboard.utils";
import { formatChatTimeSmart } from "../../libs/date.util";
import type { DmMessage, DmUser, OptimisticMessage } from "../../services/dm/dm.types";
import { getSenderUser } from "../../services/dm/dm.types";
import { ReactionStrip, REACTION_STRIP_HEIGHT } from "./MessageReactions";
import { saveMessageFile, saveMessageImage } from "../../libs/saveMessageMedia";
import { saveToLibrary } from "../../libs/assistantMedia";
import { copyMessageMedia } from "../../libs/copyMessageMedia";
import { isPrivatePhoto } from "../../libs/dm-destruct";
import OpenedMarker from "./OpenedMarker";
import { canTranslateDm, getDmTranslation, toggleDmTranslation, translateOwnDm } from "../../libs/dm-translation-store";
import { openTranslateTo } from "./TranslateToHost";
import { stripBold } from "../../libs/bold-markup";
import { localizeDmCallPreview } from "../../libs/callNote";
import type { MessageLayout } from "../Chat/measureMessageRow";

/** iPhone fades the whole menu window in and out (see the Modal below). */
const IOS_WINDOW_FADE = Platform.OS === "ios";
export type { MessageLayout } from "../Chat/measureMessageRow";

interface MessageContextMenuProps {
  visible: boolean;
  keyboardInset: number;
  message: DmMessage | null;
  layout: MessageLayout | null;
  isMine: boolean;
  /** Peer user info for displaying avatar & name on the float */
  peerUser?: { displayName?: string; username?: string; avatarImageUrl?: string };
  /** Current user info for own messages */
  myUser?: { displayName?: string; username?: string; avatarImageUrl?: string };
  onClose: () => void;
  onReply?: () => void;
  onEdit?: () => void;
  onForward?: () => void;
  /** "Save message": puts this message in Saved messages. */
  onSaveMessage?: () => void;
  /** "Mark unread from here": the chat shows unread from this message on. */
  onMarkUnread?: (message: DmMessage) => void;
  /** Translate this message and every earlier one. Absent: translate just this one. */
  onTranslate?: () => void;
  /** Start picking several messages, this one first. */
  onSelect?: () => void;
  onDelete?: () => void;
  /** One-to-one chat: delete the other person's messages too, for both of you. */
  canDeleteAny?: boolean;
  onCopy?: () => void;
  /** "Copy link": a riftn.com link that opens this chat on this message, for people in it. */
  onCopyLink?: () => void;
  onPin?: () => void;
  onUnpin?: () => void;
  isPinned?: boolean;
  /** Toggle one of the quick emoji reactions on this message. */
  onReact?: (emoji: string) => void;
  /** Lowercase wallet address, to light the reactions that are already yours. */
  myAddress?: string;
  /** Who reacted: opens the people list for this message. */
  onShowReactors?: () => void;
  /** The arrow after the quick reactions: every emoji. */
  onMoreEmoji?: () => void;
}



const resolveMediaUrl = (path: string): string => {
  if (
    path.startsWith("file://") ||
    path.startsWith("/") ||
    path.startsWith("http://") ||
    path.startsWith("https://")
  ) {
    return path;
  }
  return buildCdnPath(path) ?? path;
};


interface ActionRowProps {
  icon: import("../ui/Icon").IconName;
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
      <Icon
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



const FloatingMessage: React.FC<{
  message: DmMessage;
  isMine: boolean;
  senderInfo?: { displayName?: string; username?: string; avatarImageUrl?: string };
}> = ({ message, isMine, senderInfo }) => {
  const { t } = useTranslation();
  // Live window size, not a module-level snapshot: on iPad the width changes
  // on rotation and the float's image used to overflow the screen.
  const { width: SCREEN_WIDTH } = useWindowDimensions();
  const FLOAT_MAX_IMAGE_W = Math.round(SCREEN_WIDTH * 0.75 - 24);
  const ownPrivatePhoto = isMine && isPrivatePhoto(message);
  const hasMedia =
    !ownPrivatePhoto && ((message.mediaUrls && message.mediaUrls.length > 0) || message.msgType === "gif");
  const isVoice = message.msgType === "voice";
  const hasText = !!message.content?.trim() && message.msgType !== "gif";
  const fullDate = formatChatTimeSmart(message.createdAt, 0);
  const isStandaloneTip = message.msgType === "tip";

  const avatarUrl = getAvatarUrl(senderInfo?.avatarImageUrl);
  const name = senderInfo?.displayName || senderInfo?.username || t("dm.you");
  const usernameTag = senderInfo?.username;

  const isPaidMsg = !!(message.paymentTxHash || message.paymentStatus || message.tipAmount);
  const paymentAmount = message.tipAmount ?? null;
  const paymentSymbol = message.tipSymbol ?? "DHB";
  const isFailed = isPaidMsg && message.uploadStatus === "failed";
  const isMediaOnly = hasMedia && !hasText && !isVoice;

  // Media preview (first media item)
  const mediaUrl = useMemo(() => {
    if (ownPrivatePhoto) return null;
    if (message.msgType === "gif") {
      const gifMedia = message.mediaUrls?.find(
        (mu) => typeof mu === "object" && /gif/i.test(mu.mimeType || mu.type || ""),
      );
      if (gifMedia) {
        const raw = typeof gifMedia === "string" ? gifMedia : gifMedia.url;
        return resolveMediaUrl(raw);
      }
      // Legacy: content might be a URL for old messages
      if (message.content?.startsWith("http")) return message.content;
      return null;
    }
    // An encrypted attachment previews as its sender's blurred placeholder;
    // the CDN copy is ciphertext.
    if (message.encMedia) return message.encMedia.thumb || null;
    const first = message.mediaUrls?.[0];
    if (!first) return null;
    if (typeof first === "object" && first.encrypted) return null;
    const url = typeof first === "string" ? first : first.url;
    return resolveMediaUrl(url);
  }, [message, ownPrivatePhoto]);

  if (isStandaloneTip) {
    const tipSym = message.tipSymbol && message.tipSymbol !== "DHB" ? message.tipSymbol : null;
    const amountLabel = message.tipAmount
      ? tipSym
        ? `${Number(message.tipAmount).toLocaleString()} ${tipSym}`
        : t("dm.tokenAmount", { amount: Number(message.tipAmount).toLocaleString() })
      : tipSym || t("dm.tokensUnit");
    const label = isMine
      ? t("dm.youTipped", { amount: amountLabel })
      : t("dm.tippedYouAmount", { amount: amountLabel });
    return (
      <View className="items-center py-2 px-4">
        <View className="flex-row items-center bg-theme-neutrals-800/60 rounded-full px-3 py-1.5 gap-1.5">
          <Text className="text-[13px]">💎</Text>
          <Text className="text-theme-neutrals-300 text-[12px] font-medium">{label}</Text>
        </View>
        <Text className="text-[11px] text-theme-neutrals-500 mt-1">{fullDate}</Text>
      </View>
    );
  }

  const bubbleBg = isMine
    ? "bg-white/[0.11] rounded-xl rounded-br-sm"
    : "border border-white/[0.16] rounded-xl rounded-bl-sm";

  return (
    <View className="max-w-[75%]">
      {/* Sender info header */}
      <View
        className={`flex-row items-center mb-1.5 gap-2 ${
          isMine ? "justify-end" : "justify-start"
        }`}
      >
        <Avatar
          uri={avatarUrl && avatarUrl !== "default-avatar" ? avatarUrl : undefined}
          size={24}
          name={name}
        />
        <View className={`flex-shrink-1 ${isMine ? "items-end" : "items-start"}`}>
          <Text className="text-white text-[13px] font-semibold" numberOfLines={1}>
            {isMine ? t("dm.you") : name}
          </Text>
          {usernameTag && !isMine && usernameTag !== name && (
            <Text className="text-theme-neutrals-400 text-[10px]" numberOfLines={1}>
              @{usernameTag}
            </Text>
          )}
        </View>
      </View>

      {/* Message bubble */}
      <View
        className={`${bubbleBg} overflow-hidden`}
      >
        {message.isForwarded && (
          <View className="flex-row items-center gap-1 px-3 pt-1.5">
            <Icon name="Forward" size={10} color={isMine ? "rgba(255,255,255,0.5)" : "#A6A9AC"} />
            <Text className={`text-[10px] italic ${isMine ? "text-white/50" : "text-theme-neutrals-400"}`}>
              {t("dm.forwarded")}
            </Text>
          </View>
        )}

        {/* Reply-to preview */}
        {message.replyTo && (
          <View
            className={`mx-2 mt-2 rounded-lg overflow-hidden ${
              isMine ? "bg-white/10" : "bg-theme-neutrals-700"
            }`}
          >
            <View className="px-2.5 py-2">
              <Text
                className={`text-[11px] font-medium mb-0.5 ${
                  isMine ? "text-white/70" : "text-accent"
                }`}
                numberOfLines={1}
              >
                {message.replyTo.sender?.displayName ||
                  message.replyTo.sender?.username ||
                  t("settings.unknown")}
              </Text>
              <Text
                className={`text-[12px] ${
                  isMine ? "text-white/50" : "text-theme-neutrals-400"
                }`}
                numberOfLines={2}
              >
                {(localizeDmCallPreview(message.replyTo, t) ?? stripBold(message.replyTo.content)) ||
                  (message.replyTo.msgType === "voice" ? t("dm.voiceNoteEmoji") : t("dm.mediaEmoji"))}
              </Text>
            </View>
          </View>
        )}

        {/* Media */}
        {ownPrivatePhoto && (
          <OpenedMarker
            mine
            openedAt={message.destruct?.openedAt}
            deliveryStatus={message.destruct?.openedAt || message.destruct?.marker ? undefined : "sent"}
          />
        )}
        {mediaUrl && (
          <View className="bg-theme-neutrals-700">
            <SmartImage
              source={{ uri: mediaUrl }}
              recyclingKey={mediaUrl}
              blurRadius={message.encMedia ? 12 : undefined}
              style={{ width: FLOAT_MAX_IMAGE_W, height: Math.round(FLOAT_MAX_IMAGE_W / (4 / 3)) }}
              contentFit="cover"
            />
          </View>
        )}

        {/* Voice */}
        {isVoice && (
          <View className="flex-row items-center px-3 py-2.5 gap-2.5 min-w-[160px]">
            <View
              className={`w-8 h-8 rounded-xl items-center justify-center ${
                isMine ? "bg-white/15" : "bg-accent/20"
              }`}
            >
              <Icon name="Mic" size={16} color={isMine ? "#fff" : "#F4F4F5"} />
            </View>
            <View className="flex-1 h-1 rounded-full bg-white/20" />
            <Text
              className={`text-[11px] ${
                isMine ? "text-white/70" : "text-theme-neutrals-500"
              }`}
            >
              {message.voiceDuration
                ? `${Math.floor(message.voiceDuration / 60)}:${String(
                    Math.round(message.voiceDuration % 60),
                  ).padStart(2, "0")}`
                : "0:00"}
            </Text>
          </View>
        )}

        {/* Text */}
        {hasText && (
          <Text
            className={`px-3 ${
              hasMedia ? "pt-1.5 pb-0.5" : "pt-2.5 pb-0.5"
            } text-[15px] leading-5 ${
              isMine ? "text-white" : "text-theme-neutrals-100"
            }`}
          >
            {message.content}
          </Text>
        )}

        {/* Payment badge — for paid / tipped messages (not media-only) */}
        {isPaidMsg && !isMediaOnly && (
          <View className="px-3">
            <PaymentBadge
              amount={paymentAmount}
              symbol={paymentSymbol}
              status={message.paymentStatus}
              isMine={isMine}
              failed={isFailed}
            />
          </View>
        )}

        {/* Status + timestamp */}
        {isMediaOnly ? (
          <>
            {isPaidMsg && (
              <View className="px-2 pb-0.5">
                <PaymentBadge
                  amount={paymentAmount}
                  symbol={paymentSymbol}
                  status={message.paymentStatus}
                  isMine={isMine}
                  failed={isFailed}
                />
              </View>
            )}
            <View
              className={`${
                isPaidMsg ? "px-2 pb-1.5 justify-end" : "absolute bottom-1.5 right-2 dark-surface bg-black/50 rounded-full px-1.5 py-0.5"
              } flex-row items-center gap-1`}
            >
              <Text className="text-[10px] text-white/80">
                {formatChatTimeSmart(message.createdAt, 0).split(",").pop()?.trim() || ""}
              </Text>
              {isMine && message.whenOnline && !message.isRead ? (
                <Icon name="Hourglass" size={11} color="rgba(255,255,255,0.55)" />
              ) : null}
              {isMine && (
                <Icon
                  name={message.isRead ? "CheckCheck" : "Check"}
                  size={12}
                  color={message.isRead ? "#F4F4F5" : "rgba(255,255,255,0.6)"}
                />
              )}
            </View>
          </>
        ) : (
          <View
            className={`flex-row items-center gap-1 px-3 pb-1.5 ${
              isMine ? "justify-end" : "justify-start"
            }`}
          >
            <Text
              className={`text-[10px] ${
                isMine ? "text-white/50" : "text-theme-neutrals-500"
              }`}
            >
              {formatChatTimeSmart(message.createdAt, 0).split(",").pop()?.trim() || ""}
            </Text>
            {isMine && message.whenOnline && !message.isRead ? (
              <Icon name="Hourglass" size={11} color="rgba(255,255,255,0.45)" />
            ) : null}
            {isMine && (
              <Icon
                name={message.isRead ? "CheckCheck" : "Check"}
                size={12}
                color={message.isRead ? "#F4F4F5" : "rgba(255,255,255,0.4)"}
              />
            )}
          </View>
        )}
      </View>

      {/* Full date below bubble */}
      <Text
        className={`text-[11px] text-theme-neutrals-500 mt-1 ${
          isMine ? "text-right" : "text-left"
        }`}
      >
        {fullDate}
      </Text>
    </View>
  );
};


/** One ActionRow: 20px icon, py-3, plus the card's own py-1 once. */
const ACTION_ROW_HEIGHT = 45;
const ACTIONS_CARD_PADDING = 8;
const PADDING = 16;

const MessageContextMenuComponent: React.FC<MessageContextMenuProps> = ({
  visible,
  keyboardInset,
  message,
  layout,
  isMine,
  peerUser,
  myUser,
  onClose,
  onReply,
  onEdit,
  onForward,
  onSaveMessage,
  onMarkUnread,
  onCopyLink,
  onSelect,
  onTranslate,
  onDelete,
  canDeleteAny = false,
  onCopy,
  onPin,
  onUnpin,
  isPinned,
  onReact,
  myAddress = "",
  onShowReactors,
  onMoreEmoji,
}) => {
  const { t } = useTranslation();
  // Resolve sender info for the float header
  const senderInfo = useMemo(() => {
    if (isMine) return myUser || { displayName: t("dm.you") };
    return peerUser || { displayName: t("dm.user") };
  }, [isMine, myUser, peerUser, t]);


  // Android draws in this window, so the action and dismissal can commit
  // together. Only a native presentation needs time to let go of focus.
  const run = useCallback((action?: () => void, delay = 150) => {
    onClose();
    if (!action) return;
    if (Platform.OS === "android") action();
    else setTimeout(action, delay);
  }, [onClose]);

  const handleReply = useCallback(() => run(onReply), [run, onReply]);

  const handleCopy = useCallback(() => {
    // A line sent in their language copies the version on screen.
    const pair = message?.original?.content ? message.original : null;
    const shown = pair && message?._id ? getDmTranslation(message._id) : undefined;
    const text = pair
      ? (shown?.status === "shown" ? shown.text : isMine ? pair.content : message?.content)
      : message?.content;
    if (text) copyToClipboard(text);
    onClose();
  }, [message, onClose, isMine]);

  const handleEdit = useCallback(() => run(onEdit), [run, onEdit]);
  const handleForward = useCallback(() => run(onForward), [run, onForward]);
  const handleDelete = useCallback(() => run(onDelete, 100), [run, onDelete]);
  const handlePin = useCallback(() => run(onPin), [run, onPin]);
  const handleUnpin = useCallback(() => run(onUnpin), [run, onUnpin]);

  /**
   * The attachment this message can hand over: a plain photo, video or
   * document. Paid (locked) and end-to-end encrypted attachments are left
   * out; the first is a blurred preview, the second opens on tap.
   */
  const downloadable = useMemo(() => {
    if (!message || message.msgType !== "media" || message.lock || message.encMedia || (isMine && isPrivatePhoto(message))) return null;
    const entry = message.mediaUrls?.[0];
    if (!entry || entry.encrypted || !entry.url) return null;
    const url = resolveMediaUrl(entry.url);
    if (!/^(https?|file):/.test(url)) return null;
    const mime = entry.mimeType || "";
    const kind: "file" | "video" | "image" =
      entry.type === "file" ? "file"
        : entry.type === "video" || mime.startsWith("video/") ? "video"
          : entry.type === "audio" || mime.startsWith("audio/") ? "file"
            : "image";
    return { url, kind, name: entry.name, mime: mime || undefined };
  }, [message, isMine]);

  /** A photo, GIF or video this message can copy as itself (not paid or encrypted). */
  const copyableMedia = useMemo(() => {
    if (!message || message.lock || message.encMedia) return null;
    if (message.msgType === "gif") {
      const gif = message.mediaUrls?.find((mu) => typeof mu === "object" && /gif/i.test(mu.mimeType || mu.type || ""));
      const raw = gif && typeof gif === "object" ? gif.url : message.content?.startsWith("http") ? message.content : null;
      const url = raw ? resolveMediaUrl(raw) : null;
      return url && /^https?:/.test(url) ? { url, kind: "gif" as const } : null;
    }
    if (downloadable && downloadable.kind !== "file") {
      const kind = downloadable.mime === "image/gif" ? "gif" as const : downloadable.kind;
      return { url: downloadable.url, kind };
    }
    return null;
  }, [message, downloadable]);

  const handleCopyMedia = useCallback(() => {
    const target = copyableMedia;
    onClose();
    if (target) void copyMessageMedia(target.url, target.kind);
  }, [copyableMedia, onClose]);

  const handleDownload = useCallback(() => {
    const target = downloadable;
    onClose();
    if (!target) return;
    setTimeout(() => {
      if (target.kind === "image") void saveMessageImage(target.url);
      else if (target.kind === "video") void saveToLibrary(target.url, "video");
      else void saveMessageFile(target.url, target.name, target.mime);
    }, 150);
  }, [downloadable, onClose]);


  /**
   * The rows this message actually gets, resolved once so the card can be
   * placed against its real height. A fixed 280 was right for a six-row card
   * and wrong for every shorter one, which is what pushed the menu off the
   * bottom of a short thread.
   *
   * Everything that names a message to the server is held back until the
   * server has one to name: an unsent bubble still carries a local id, so an
   * edit, a delete or a pin aimed at it reached the API as an id it has never
   * seen and died there without a word. Copy needs no id, so it stays.
   */
  const actions = useMemo(() => {
    if (!message) return [] as ActionRowProps[];

    const optimistic = message as Partial<OptimisticMessage>;
    const unsent =
      !!optimistic._optimistic ||
      !!optimistic._tempId ||
      message.uploadStatus === "pending" ||
      message.uploadStatus === "failed";

    const isTextOnly =
      message.msgType === "msg" || (!message.msgType && !!message.content);
    const hasContent = !!message.content?.trim();
    const rows: ActionRowProps[] = [];

    if (onReply && !unsent)
      rows.push({ icon: "MessageCircle", label: t("dm.reply"), onPress: handleReply });
    if (isMine && isTextOnly && !unsent && onEdit)
      rows.push({ icon: "Pencil", label: t("common.edit"), onPress: handleEdit });
    if (onPin && !isPinned && !unsent)
      rows.push({ icon: "Pin", label: t("dm.pinMessage"), onPress: handlePin });
    if (onUnpin && isPinned && !unsent)
      rows.push({ icon: "Pin", label: t("dm.unpinMessage"), onPress: handleUnpin });
    if (hasContent) rows.push({ icon: "Copy", label: t("common.copy"), onPress: handleCopy });
    if (onCopyLink && !unsent && canLinkMessage(message._id))
      rows.push({ icon: "Link", label: copyLinkLabel(), onPress: () => { onClose(); onCopyLink(); } });
    if (copyableMedia && !unsent)
      rows.push({ icon: "Images", label: t("dm.copyMedia", { defaultValue: "Copy media" }), onPress: handleCopyMedia });
    // Translate the other person's words, the same as web. Shows the
    // translation in the bubble; held again it offers the original back.
    if (message.original?.content && message._id && !unsent) {
      // Sent in their language: both versions are already here, so this
      // only flips between them.
      const shown = getDmTranslation(message._id)?.status === "shown";
      rows.push({
        icon: "Languages",
        label: isMine
          ? (shown
            ? t("dmTranslateOut.showMine", { defaultValue: "Show what I wrote" })
            : t("dmTranslateOut.showTheirs", { defaultValue: "Show what they see" }))
          : (shown
            ? t("dmTranslateOut.showTranslation", { defaultValue: "Show translation" })
            : t("common.showOriginal")),
        onPress: () => {
          const id = message._id;
          onClose();
          void toggleDmTranslation(id, message.content);
        },
      });
    } else if (isMine && !unsent && message._id && canTranslateDm(message.content)) {
      // Your own line: into your language (or your composer language when
      // it already reads in yours). Only you see it.
      const shown = getDmTranslation(message._id)?.status === "shown";
      rows.push({
        icon: shown ? "RotateCcw" : "Languages",
        label: shown ? t("common.showOriginal") : t("common.translate"),
        onPress: () => {
          const id = message._id;
          const content = message.content;
          onClose();
          void translateOwnDm(id, content);
        },
      });
    } else if (!isMine && !unsent && message._id && canTranslateDm(message.content)) {
      const shown = getDmTranslation(message._id)?.status === "shown";
      rows.push({
        icon: shown ? "RotateCcw" : "Languages",
        label: shown ? t("common.showOriginal") : t("common.translate"),
        onPress: () => {
          const id = message._id;
          const content = message.content;
          onClose();
          // Translating one line translates the ones above it too; showing
          // the original back only ever touches this one.
          if (!shown && onTranslate) onTranslate();
          else void toggleDmTranslation(id, content);
        },
      });
    }
    // Any line, yours or theirs, into any language: the language sheet.
    if (!unsent && message._id && canTranslateDm(message.content)) {
      const id = message._id;
      const content = message.content;
      rows.push({
        icon: "Globe",
        label: t("dmTranslateTo.menu", { defaultValue: "Translate to…" }),
        onPress: () => {
          onClose();
          setTimeout(() => openTranslateTo({ id, content }), 150);
        },
      });
    }
    if (onForward && !unsent && !isPrivatePhoto(message))
      rows.push({ icon: "Forward", label: t("dm.forwardMessage"), onPress: handleForward });
    if (onSaveMessage && !unsent && !isPrivatePhoto(message) && !message.destruct && /^[a-f0-9]{24}$/i.test(String(message._id)))
      rows.push({ icon: "Bookmark", label: t("msgMenu.saveMessage", { defaultValue: "Save message" }), onPress: () => run(onSaveMessage) });
    if (onMarkUnread && !unsent && message._id) {
      const picked = message;
      rows.push({
        icon: "Mail",
        label: t("msgMenu.markUnreadFromHere", { defaultValue: "Mark unread from here" }),
        onPress: () => run(() => onMarkUnread(picked)),
      });
    }
    if (downloadable && !unsent)
      rows.push({ icon: "Download", label: t("dm.download", { defaultValue: "Download" }), onPress: handleDownload });
    if ((isMine || canDeleteAny) && onDelete && !unsent)
      rows.push({ icon: "Trash2", label: t("common.delete"), onPress: handleDelete, destructive: true });
    if (onSelect && !unsent && message._id)
      rows.push({
        icon: "CircleCheck",
        label: t("chatBulk.select", { defaultValue: "Select" }),
        onPress: () => run(onSelect),
      });
    // Anyone can report a message they were sent (App Review 1.2).
    if (!isMine && !unsent && message._id) {
      const sender = message.sender as unknown;
      const senderId = sender && typeof sender === "object"
        ? String((sender as { address?: string; username?: string }).address || (sender as { username?: string }).username || "")
        : String(sender || "");
      if (senderId) {
        rows.push({
          icon: "Flag",
          label: t("dm.reportMessage", { defaultValue: "Report message" }),
          destructive: true,
          onPress: () => {
            onClose();
            openMessageReport({
              userId: senderId,
              userName: peerUser?.displayName || peerUser?.username,
              where: "Direct message",
              messageId: String(message._id),
              text: message.content,
            });
          },
        });
      }
    }

    return rows;
  }, [
    message,
    isMine,
    isPinned,
    onReply,
    onForward,
    onSaveMessage,
    onMarkUnread,
    onCopyLink,
    onSelect,
    onTranslate,
    onEdit,
    onPin,
    onUnpin,
    onDelete,
    canDeleteAny,
    run,
    handleReply,
    handleCopy,
    copyableMedia,
    handleCopyMedia,
    handleForward,
    handleEdit,
    handlePin,
    handleUnpin,
    handleDelete,
    downloadable,
    handleDownload,
    onClose,
    peerUser,
    t,
  ]);

  // Reacting names the message to the server too, so an unsent bubble (still
  // on its local id) gets no emoji row, same as Reply and Pin above.
  const canReact = useMemo(() => {
    if (!message || !onReact) return false;
    const optimistic = message as Partial<OptimisticMessage>;
    return !(
      optimistic._optimistic ||
      optimistic._tempId ||
      message.uploadStatus === "pending" ||
      message.uploadStatus === "failed"
    );
  }, [message, onReact]);

  const handleReact = useCallback(
    (emoji: string) => {
      onClose();
      onReact?.(emoji);
    },
    [onClose, onReact],
  );

  // Who reacted, Telegram style: the reactions and how many people, one tap from the list.
  const reacted = useMemo(
    () => Object.entries(message?.reactions ?? {}).filter(([, who]) => (who?.length ?? 0) > 0).sort((a, b) => b[1].length - a[1].length),
    [message?.reactions],
  );
  const reactorPeople = useMemo(() => new Set(reacted.flatMap(([, who]) => who.map((a) => a.toLowerCase()))).size, [reacted]);
  const showReactors = !!onShowReactors && reactorPeople > 0;

  if (!visible || !message) return null;

  const card = (
    <View className="rounded-xl overflow-hidden py-1">
      {Platform.OS !== "android" && <MessageSurface radius={12} />}
      {canReact && (
        <View className="border-b border-theme-neutrals-800">
          <ReactionStrip
            reactions={message.reactions}
            myAddress={myAddress}
            onPick={handleReact}
            onMore={onMoreEmoji ? () => run(onMoreEmoji, 300) : undefined}
          />
        </View>
      )}
      {showReactors && (
        <TouchableOpacity
          onPress={() => run(onShowReactors, 300)}
          activeOpacity={0.6}
          accessibilityRole="button"
          className="flex-row items-center px-4 py-3 border-b border-theme-neutrals-800"
        >
          <View className="flex-row items-center" style={{ gap: 1 }}>
            {reacted.slice(0, 3).map(([emoji]) => (
              <Text key={emoji} style={{ fontSize: 15 }}>{emoji}</Text>
            ))}
          </View>
          <Text className="ml-2.5 flex-1 text-[15px] text-theme-neutrals-100" numberOfLines={1}>
            {t("reactions.count", { count: reactorPeople })}
          </Text>
          <Icon name="ChevronRight" size={16} color="#8B8D90" />
        </TouchableOpacity>
      )}
      {actions.map((action) => (
        <ActionRow key={action.label} {...action} />
      ))}
      {Platform.OS === "android" && (
        <Text className="px-4 py-2 text-[11px] text-theme-neutrals-400" numberOfLines={1}>
          {formatChatTimeSmart(message.createdAt, 0)}
        </Text>
      )}
    </View>
  );

  if (Platform.OS === "android") {
    return (
      <MessageActionLayer row={layout} keyboardInset={keyboardInset} onClose={onClose} side={isMine ? "right" : "left"} radius={12}>
        {card}
      </MessageActionLayer>
    );
  }

  const estimatedActionsHeight =
    actions.length * ACTION_ROW_HEIGHT + ACTIONS_CARD_PADDING +
    (canReact ? REACTION_STRIP_HEIGHT : 0) + (showReactors ? ACTION_ROW_HEIGHT + 1 : 0);

  return (
    <FloatingMenu message={message} layout={layout} isMine={isMine} senderInfo={senderInfo}
      onClose={onClose} estimatedActionsHeight={estimatedActionsHeight}>
      {card}
    </FloatingMenu>
  );
};

function FloatingMenu({ message, layout, isMine, senderInfo, onClose, estimatedActionsHeight, children }: {
  message: DmMessage;
  layout: MessageLayout | null;
  isMine: boolean;
  senderInfo: MessageContextMenuProps["peerUser"];
  onClose: () => void;
  estimatedActionsHeight: number;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  // Live window size (including iPad rotation). A module-level
  // Dimensions snapshot put the Reply/Copy/Delete card off-screen.
  const { height: SCREEN_HEIGHT, width: SCREEN_WIDTH } = useWindowDimensions();

  // Real heights, once drawn. Larger text sizes, long translations and
  // wrapped labels make the rows taller than the estimate, and a long
  // message makes the lifted bubble taller than the screen, which is what
  // pushed the card off the bottom.
  const [measuredActionsH, setMeasuredActionsH] = useState(0);
  const [measuredMsgH, setMeasuredMsgH] = useState(0);
  const actionsCardHeight = measuredActionsH > 0 ? measuredActionsH : estimatedActionsHeight;

  const { messageTop, actionsTop, messageMaxHeight } = useMemo(() => {
    if (!layout)
      return {
        messageTop: SCREEN_HEIGHT * 0.3,
        actionsTop: SCREEN_HEIGHT * 0.5,
        messageMaxHeight: undefined as number | undefined,
      };

    const safeTop = insets.top + 16;
    const safeBottom = SCREEN_HEIGHT - insets.bottom - 16;
    const room = safeBottom - safeTop;
    // Float includes sender header (~36px) + date below bubble (~24px)
    const FLOAT_EXTRA = 60;
    const naturalMsgH = measuredMsgH > 0 ? measuredMsgH : layout.height + FLOAT_EXTRA;
    const actionsH = Math.min(actionsCardHeight, room);
    const gap = 8;

    // The menu always fits whole: a message too tall to sit beside it is
    // trimmed to the space left (the full text is still in the chat).
    const msgRoom = Math.max(0, room - gap - actionsH);
    const msgH = Math.min(naturalMsgH, msgRoom);
    const maxH = naturalMsgH > msgRoom ? msgRoom : undefined;

    let mTop = layout.y - 36; // offset up to account for sender header above bubble
    let below = true;

    // Clamp top so sender header is visible
    if (mTop < safeTop) mTop = safeTop;

    // Try placing actions below the message
    if (mTop + msgH + gap + actionsH > safeBottom) {
      // Try above instead
      if (mTop - gap - actionsH >= safeTop && mTop + msgH <= safeBottom) {
        below = false;
      } else {
        // Push the message up enough to fit both
        mTop = safeBottom - msgH - gap - actionsH;
        if (mTop < safeTop) mTop = safeTop;
      }
    }

    let aTop = below ? mTop + msgH + gap : mTop - gap - actionsH;
    // Last guard: the card never leaves the screen.
    aTop = Math.max(safeTop, Math.min(aTop, safeBottom - actionsH));
    return { messageTop: mTop, actionsTop: aTop, messageMaxHeight: maxH };
  }, [layout, insets, SCREEN_HEIGHT, actionsCardHeight, measuredMsgH]);

  return (
    <Modal
      presentationStyle="fullScreen"
      transparent={false}
      // iPhone: the window fades in and out as one piece. A hard cut to the
      // menu, then its parts fading in a frame later, read as a flash.
      animationType={IOS_WINDOW_FADE ? "fade" : "none"}
      statusBarTranslucent
      onRequestClose={onClose}
      navigationBarTranslucent
    >
      {/* Keep the thread covered from the first frame, including during menu animations. */}
      <Pressable style={{ flex: 1 }} onPress={onClose}>
        <MessageSurface material={false} />
      </Pressable>

      {/* Floating message — aligned to original position */}
      <Animated.View
        entering={IOS_WINDOW_FADE ? undefined : FadeIn.duration(200)}
        exiting={IOS_WINDOW_FADE ? undefined : FadeOut.duration(120)}
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: messageTop,
          left: isMine ? undefined : PADDING,
          right: isMine ? PADDING : undefined,
          maxWidth: SCREEN_WIDTH - PADDING * 2,
          maxHeight: messageMaxHeight,
          overflow: messageMaxHeight !== undefined ? "hidden" : undefined,
        }}
      >
        <Pressable
          onPress={onClose}
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && h !== measuredMsgH) setMeasuredMsgH(h);
          }}
        >
          <FloatingMessage message={message} isMine={isMine} senderInfo={senderInfo} />
        </Pressable>
      </Animated.View>

      {/* Actions card — aligned same side as message */}
      <Animated.View
        entering={IOS_WINDOW_FADE ? undefined : FadeIn.duration(180).delay(60)}
        exiting={IOS_WINDOW_FADE ? undefined : FadeOut.duration(120)}
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: actionsTop,
          left: isMine ? undefined : PADDING,
          right: isMine ? PADDING : undefined,
          width: SCREEN_WIDTH * 0.65,
          maxWidth: 280,
        }}
      >
        <ScrollView
          style={{ maxHeight: Math.max(1, SCREEN_HEIGHT - insets.top - insets.bottom - 32), borderRadius: 12 }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={(_width, height) => {
            const h = Math.ceil(height);
            if (h > 0 && h !== measuredActionsH) setMeasuredActionsH(h);
          }}
        >
          {children}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

export const MessageContextMenu = memo(MessageContextMenuComponent);
export default MessageContextMenu;
