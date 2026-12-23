import { openMessageReport } from "../common/MessageReportHost";
import ReplyTarget, { MoreActions } from "../Chat/ReplyTarget";
import MessageActionLayer from "../Chat/MessageActionLayer";
import React, { memo, useCallback, useMemo } from "react";
import {
  View,
  Text,
  TouchableOpacity,
} from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { buildCdnPath } from "../../libs/misc";
import { canLinkMessage, copyLinkLabel } from "../../libs/chatMessageLink";
import { copyToClipboard } from "../../libs/clipboard.utils";
import type { DmMessage, OptimisticMessage } from "../../services/dm/dm.types";
import { ReactionStrip } from "./MessageReactions";
import { saveMessageFile, saveMessageImage } from "../../libs/saveMessageMedia";
import { saveToLibrary } from "../../libs/assistantMedia";
import { copyMessageMedia } from "../../libs/copyMessageMedia";
import { useSaveGifAction } from "../../hooks/useSaveGifAction";
import { isPlayOnceNote, isPrivatePhoto } from "../../libs/dm-destruct";
import { canTranslateDm, dmLineInReaderLanguage, getDmTranslation, toggleDmTranslation, translateOwnDm } from "../../libs/dm-translation-store";
import { openTranslateTo } from "./TranslateToHost";
import { stripBold } from "../../libs/bold-markup";
import { localizeDmCallPreview } from "../../libs/callNote";
import type { MessageLayout } from "../Chat/measureMessageRow";

export type { MessageLayout } from "../Chat/measureMessageRow";

interface MessageContextMenuProps {
  visible: boolean;
  keyboardInset: number;
  message: DmMessage | null;
  layout: MessageLayout | null;
  isMine: boolean;
  /** Sender of an incoming message */
  peerUser?: { displayName?: string; username?: string; avatarImageUrl?: string };
  /** Current user info for own messages */
  myUser?: { displayName?: string; username?: string; avatarImageUrl?: string };
  onClose: () => void;
  onReply?: () => void;
  onEdit?: () => void;
  /** Your own messages: pick this chat's bubble colour. */
  onBubbleColor?: () => void;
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



const MessageContextMenuComponent: React.FC<MessageContextMenuProps> = ({
  visible,
  keyboardInset,
  message,
  isMine,
  peerUser,
  onClose,
  onReply,
  onEdit,
  onBubbleColor,
  onForward,
  onSaveMessage,
  onMarkUnread,
  onCopyLink,
  onSelect,
  onTranslate,
  onDelete,
  canDeleteAny = false,
  onPin,
  onUnpin,
  isPinned,
  onReact,
  myAddress = "",
  onShowReactors,
  onMoreEmoji,
}) => {
  const { t } = useTranslation();
  const saveGifAction = useSaveGifAction();
  const run = useCallback((action?: () => void) => {
    onClose();
    if (!action) return;
    action();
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
  const handleDelete = useCallback(() => run(onDelete), [run, onDelete]);
  const handlePin = useCallback(() => run(onPin), [run, onPin]);
  const handleUnpin = useCallback(() => run(onUnpin), [run, onUnpin]);

  /**
   * The attachment this message can hand over: a plain photo, video or
   * document. Paid (locked) and end-to-end encrypted attachments are left
   * out; the first is a blurred preview, the second opens on tap.
   */
  const downloadable = useMemo(() => {
    if (!message || message.msgType !== "media" || message.lock || message.encMedia || (isMine && isPrivatePhoto(message)) || isPlayOnceNote(message)) return null;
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
    const saveGif = copyableMedia?.kind === "gif" && !unsent && !isPrivatePhoto(message) ? saveGifAction(copyableMedia.url) : null;
    if (saveGif) rows.push({ ...saveGif, onPress: () => { onClose(); saveGif.onPress(); } });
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
    } else if (!isMine && !unsent && message._id && canTranslateDm(message.content)
      && (getDmTranslation(message._id)?.status === "shown" || !dmLineInReaderLanguage(message.content))) {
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
    if (onForward && !unsent && !isPrivatePhoto(message) && !isPlayOnceNote(message))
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
    if (isMine && onBubbleColor && !unsent)
      rows.push({ icon: "Palette", label: t("chatBubble.title"), onPress: () => run(onBubbleColor) });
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
    onBubbleColor,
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

  const sender = typeof message.sender === "object" ? message.sender : undefined;
  const protectedMedia = isPrivatePhoto(message) || message.destruct || message.lock || message.undecryptable;
  const image = !protectedMedia && downloadable?.kind === "image" && downloadable.mime !== "image/gif"
    ? downloadable.url : undefined;
  const text = protectedMedia ? t("dm.mediaEmoji")
    : message.msgType === "voice" ? [t("dm.voiceNote"), message.voiceDuration ? Math.round(message.voiceDuration) + "s" : null].filter(Boolean).join(" · ")
    : message.msgType === "gif" ? "GIF"
    : downloadable?.kind === "video" ? t("dm.video")
    : downloadable?.kind === "file" ? downloadable.name
    : image ? t("dm.photo")
    : message.msgType === "media" ? t("dm.mediaEmoji")
    : localizeDmCallPreview(message, t) ?? stripBold(message.content || "");
  const reply = actions.find(action => action.onPress === handleReply);
  const remaining = actions.filter(action => action !== reply).map(action => <ActionRow key={action.label} {...action} />);

  return (
    <MessageActionLayer replyDrawer keyboardInset={keyboardInset} onClose={onClose}>
      <View style={{ padding: 14 }}>
        <ReplyTarget sender={isMine ? t("dm.you") : sender?.displayName || sender?.username || peerUser?.displayName || peerUser?.username}
          text={text} image={image} close={onClose} />
        {canReact && (
          <View className="border-b border-theme-neutrals-800">
            <ReactionStrip
              reactions={message.reactions}
              myAddress={myAddress}
              onPick={handleReact}
              onMore={onMoreEmoji ? () => run(onMoreEmoji) : undefined}
            />
          </View>
        )}
        {showReactors && (
          <TouchableOpacity
            onPress={() => run(onShowReactors)}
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
        {reply && (
          <TouchableOpacity onPress={handleReply} accessibilityRole="button"
            className="bg-theme-neutrals-100 rounded-2xl items-center justify-center mt-3" style={{ minHeight: 48 }}>
            <Text className="text-theme-neutrals-900 font-semibold">{reply.label}</Text>
          </TouchableOpacity>
        )}
        {reply && remaining.length ? <MoreActions key={message._id}>{remaining}</MoreActions> : remaining}
      </View>
    </MessageActionLayer>
  );
};

export const MessageContextMenu = memo(MessageContextMenuComponent);
export default MessageContextMenu;
