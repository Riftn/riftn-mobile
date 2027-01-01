import { useKidsModeLock } from "../../hooks/useKidsModeLock";
import { DM_PHOTO_BATCH_LIMIT } from "../../libs/dm-e2ee/media";
import { useNoteHold, type NoteGesture } from "./VideoNote";
import { usePerfProbe } from "../../libs/perfTrace";
import { useKeyboardSwap } from "../../hooks/useKeyboardSwap";
import { useTranslation as _useCopy } from 'react-i18next';
import { useDraftState } from '../../hooks/useDraftState';
import { DhbCoin } from "../common/DhbCoin";
import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Keyboard,
  AppState,
  Platform,
  ActivityIndicator,
  Pressable,
  ScrollView,
} from "react-native";
import SmartImage from "../common/SmartImage";
import Animated, { FadeIn, FadeOut, SlideInDown } from "react-native-reanimated";
import { useBackPress } from "../../hooks/useBackPress";
import { useComposerTray } from "../../hooks/useComposerTray";
import type { TrayLift } from "../../hooks/useKeyboardRide";
import MessageSurface from "./MessageSurface";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { sendAIChat } from "../../services/ai.service";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import { toastError, toastInfo } from "../../libs/toast";
import {
  formatAttachmentSize,
  getAttachmentLabel,
  validateAttachment,
} from "../../libs/attachments";
import { runWithPermissions } from "../../libs/permissions.util";
import { clipboardHasImage, clipboardImageFile } from "../../libs/clipboard-image";
import { cleanVideoOptions, type DmVideoOptions } from "../../libs/dm-video-options";
import { withReplay, type DmDestructChoice } from "../../libs/dm-destruct";
import DmVideoStudio, { type StudioStripItem } from "./DmVideoStudio";
import LockPriceRow from "./LockPriceRow";


/** Per-kind caps, matching the backend's DM limits. */
const DM_ATTACH_LIMITS = { image: 10 * 1024 * 1024, video: 50 * 1024 * 1024, audio: 20 * 1024 * 1024 } as const;
import { fileTooBigMessage, shrinkPickedPhoto } from "../../libs/photo-upload-prep";
import { pastedGif } from "../../libs/pasted-gif";
import { takeShare } from "../../libs/shared-in";
import GifPicker from "./GifPicker";
import ChatAttachSheet, { type ChatAttachOption } from "./ChatAttachSheet";
import WhenOpened from "../ui/WhenOpened";
import SmartReplyTray from "./SmartReplyTray";
import { useSmartReplies } from "../../hooks/useSmartReplies";
import { setAppPref, useAppPrefs } from "../../hooks/useAppPrefs";
import { useDraft } from "../../hooks/useDraft";
import type { SmartReplyTurn } from "../../services/ai.service";
import type { DmMessage, DmFee } from "../../services/dm/dm.types";
import { DM_TEXT_MAX_LENGTH } from "../../services/dm/dm.types";
import { haptic } from "../../libs/haptics";
import { useComposeTranslate } from "../../hooks/useComposeTranslate";
import LanguageSelectModal from "../Settings/LanguageSelectModal";
import MentionSuggestions from "../common/MentionSuggestions";
import { useMentions } from "../../hooks/useMentions";
import { optionalSkia } from "../../libs/skia";
import type { StudioResult } from "../Upload/PhotoStudio";
import type { StudioEdits } from "../Upload/studioPaint";
import { stripBold } from "../../libs/bold-markup";
import { localizeDmCallPreview } from "../../libs/callNote";
import { afterLateCommit, type SentText } from "../../libs/late-commit";
import { CF_ME, ColourfulComposerFrame, GradientFill, useColourful } from "./ColourfulChat";

// The post composer's photo editor (crop, looks, adjust, draw, text). Skia,
// so only on builds that carry it.
const PhotoStudio = optionalSkia(
  () => require("../Upload/PhotoStudio").default as typeof import("../Upload/PhotoStudio").default,
);


export type ChatMediaAttachment = {
  type: "image" | "video" | "audio" | "gif" | "file";
  uri: string;
  thumbnailUri?: string;
  mimeType?: string;
  /** Documents only — the picker's filename, needed for the upload and the bubble. */
  name?: string;
  /** Documents only — bytes, so the composer chip can show a size. */
  size?: number;
  /** Videos only — seconds, when the picker reports it. */
  duration?: number;
  /** Pay-to-unlock price (DHB) for a photo or video. */
  lockPrice?: number | null;
  /** Videos only — picked size, so the card and bubble keep the real shape. */
  width?: number;
  height?: number;
  /** Videos only — trim, cover, mirror, rotation and hide from the video sheet. */
  options?: DmVideoOptions;
  /** Self-destruct: gone after one view or a set time. */
  destruct?: DmDestructChoice | null;
  /** On-open timers: one replay allowed (sent folded into `destruct`). */
  destructReplay?: boolean;
  /** Photo editor: the untouched original and the edits over it. */
  editBaseUri?: string;
  studioEdits?: StudioEdits;
};

interface ChatInputBarProps {
  onSendText: (text: string) => Promise<boolean>;
  onSendPhotos?: (photos: ChatMediaAttachment[], caption?: string) => Promise<boolean>;
  onSendMedia: (attachment: ChatMediaAttachment, caption?: string) => Promise<boolean>;
  /** Offer "Lock photo" (pay to unlock) on a picked photo or video. 1:1 DMs only. */
  allowLock?: boolean;
  onSendGif: (url: string, caption?: string) => Promise<boolean>;
  onStartVoice: () => void;
  /** Voice + round video notes from one button: tap switches, hold records, slide up locks. */
  noteGesture?: NoteGesture;
  /** Holds the bar up over the drawer the + opens. */
  trayLift: TrayLift;
  onTypingChange?: (isTyping: boolean) => void;
  disabled?: boolean;
  disabledMessage?: string;
  dmFee?: DmFee | null;
  /** Message being replied to — shows preview strip. */
  replyTo?: DmMessage | null;
  onCancelReply?: () => void;
  mediaReplyRequest?: { onPicked: () => void } | null;
  onCloseMediaReply?: () => void;
  /** Message being edited — prefills input. */
  editingMessage?: DmMessage | null;
  onCancelEdit?: () => void;
  sending?: boolean;
  /** Current voluntary tip amount set by user (0 = no tip). */
  tipAmount?: number;
  /** Triggered when user taps the tip (💎) button to open the tip sheet. */
  onTipPress?: () => void;
  /** Clear the current voluntary tip. */
  onClearTip?: () => void;
  /** Current DHB balance of the user (for display & validation). */
  dhbBalance?: number | null;
  /**
   * The clock beside the tip gem: send this message later. Handed what is
   * typed and a way to empty the box once it has been scheduled. Left out,
   * there is no clock (paid chats, a chat that does not exist yet).
   */
  onSchedulePress?: (draft: { text: string; hasAttachment: boolean; clear: () => void }) => void;
  /** Messages already waiting in this chat; puts a dot on the clock. */
  scheduledCount?: number;
  /** Trigger poll creation sheet. */
  onPollPress?: () => void;
  /** Opens the Notes sheet (your 24-hour note). */
  onNotePress?: () => void;
  /** Pre-fill the text input on mount (e.g. shared post URL). */
  initialText?: string;
  /** Something shared from another app: its files and words wait in the box, unsent. */
  sharedIn?: string;
  /** Take the caret as soon as the box can be typed in (chat opened from New message). */
  autoFocus?: boolean;
  /**
   * Recent turns, oldest first. Supplying this turns on the reply orb; leave it
   * off and the composer is exactly what it was.
   */
  thread?: SmartReplyTurn[];
  /** Who the user is talking to — labels the other side for the drafter. */
  peerName?: string;
  /**
   * Scope this composer's text is saved under, so a half-typed message survives
   * backing out of the thread or the app being killed. MUST be stable for the
   * life of the conversation — pass the peer, never the conversation id, which
   * does not exist yet the first time you message someone (see libs/draft-cache).
   * Omit it and the composer behaves as before.
   */
  draftKey?: string | null;
}


const TYPING_IDLE_MS = 5000;
const TYPING_HEARTBEAT_MS = 2000;

/* Composer metrics. The TextInput's own box is zeroed, Android font padding
 * included, or the text rides high in the field. */
/* Same metrics as the Public Chat composer (LiveChatInput): every tool is
 * one CONTROL-tall box and the field sits above them. */
const CONTROL = 38;
const CONTROL_BOX = { width: CONTROL, height: CONTROL } as const;
const INPUT_BOX = { minHeight: 52, maxHeight: 128 } as const;
/** Colourful's send key: the violet gradient, button corners, a soft glow. */
const ICON_ABOVE = { zIndex: 1 } as const;
const CF_SEND_KEY = { position: "absolute" as const, top: 3, left: 3, right: 3, bottom: 3, borderRadius: 10, overflow: "hidden" as const, boxShadow: "0px 0px 12px rgba(139,92,255,0.55)" };
/* Dark values in every theme: System Light's tone pass turns greys around. */
const ICON = "#A1A1AA";
const ICON_ACTIVE = "#F4F4F5";
const ICON_OFF = "#52525B";
/* The drawer + opens: four squared tiles a row, each with its name. */
const TRAY = { position: "absolute", top: "100%", left: 0, right: 0, flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, paddingTop: 6, paddingBottom: 10, rowGap: 12 } as const;
const TRAY_CELL = { width: "25%", alignItems: "center" } as const;
const TRAY_TILE = { width: 54, height: 54, borderRadius: 13, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" } as const;
const TRAY_LABEL = { marginTop: 6, fontSize: 11.5, fontWeight: "600", textAlign: "center", lineHeight: 14, paddingHorizontal: 2 } as const;
const INPUT_TEXT = {
  margin: 0,
  padding: 0,
  paddingTop: 4,
  minHeight: 52,
  maxHeight: 128,
  includeFontPadding: false,
  textAlignVertical: "top",
} as const;
/* One shared "nothing chosen yet", so a pick with no edits hands the edit
 * screen the same object on every render. Never written to. */
const NO_VIDEO_OPTIONS: DmVideoOptions = {};

const ChatInputBarComponent: React.FC<ChatInputBarProps> = ({
  onSendText,
  onSendMedia,
  onSendPhotos,
  allowLock = false,
  onSendGif,
  onStartVoice,
  noteGesture,
  trayLift,
  onTypingChange,
  disabled = false,
  disabledMessage,
  dmFee,
  replyTo,
  onCancelReply,
  mediaReplyRequest,
  onCloseMediaReply,
  editingMessage,
  onCancelEdit,
  sending = false,
  tipAmount = 0,
  onTipPress,
  onClearTip,
  dhbBalance,
  onSchedulePress,
  scheduledCount = 0,
  onPollPress,
  onNotePress,
  initialText,
  sharedIn,
  autoFocus = false,
  thread,
  peerName,
  draftKey,
}) => {
  usePerfProbe("ChatInputBar");
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  // Colourful: the composer is one rounded glass bar with a lit send key.
  const colourful = useColourful();
  const inputRef = useRef<TextInput>(null);
  const keyboardSwap = useKeyboardSwap(inputRef);
  // Once, the first time the box is typeable: a new chat starts disabled
  // while it is being created, so focusing on mount alone can miss it.
  const autoFocused = useRef(false);
  useEffect(() => {
    if (!autoFocus || disabled || autoFocused.current) return;
    autoFocused.current = true;
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [autoFocus, disabled]);
  const [ordinaryText, setOrdinaryText] = useDraft(draftKey);
  const [editText, setEditText] = useDraftState(editingMessage && draftKey ? `${draftKey}:edit:${editingMessage._id}` : null, editingMessage?.original?.content || editingMessage?.content || "");
  const text = editingMessage ? editText : ordinaryText;
  const setText = editingMessage ? setEditText : setOrdinaryText;
  const [media, setMedia] = useState<ChatMediaAttachment | null>(null);
  // Photos and videos picked for the edit screen; it is open while any are here.
  const [studio, setStudio] = useState<ChatMediaAttachment[]>([]);
  const [studioActive, setStudioActive] = useState(0);
  // The edit screen opens on a pick; Confirm brings the picks back here as a
  // row above the box. X drops only what was picked since it opened.
  const [studioOpen, setStudioOpen] = useState(false);
  const [photoEditing, setPhotoEditing] = useState(false);
  const studioOpenRef = useRef(false);
  studioOpenRef.current = studioOpen;
  const studioBase = useRef(0);
  const [gifUrl, setGifUrl] = useState<string | null>(null);
  const packsAllowed = !useKidsModeLock();
  const [startOnStickers, setStartOnStickers] = useState(false);
  const [gifPickerVisible, setGifPickerVisible] = useState(false);
  const tray = useComposerTray(trayLift);
  const trayOpen = tray.open;
  // Back puts the drawer away. Without this it left the whole chat.
  useBackPress(tray.close, trayOpen);
  // The paperclip: one button, then "photo or video" (gallery) or "file or
  // audio" (anything else on the phone).
  const [composerFocused, setComposerFocused] = useState(false);
  // A copied screenshot or picture: offered as "Paste image" while typing
  // and in the attach sheet, since iOS text fields can't paste pictures.
  const [clipImage, setClipImage] = useState(false);
  const refreshClipImage = useCallback(() => {
    void clipboardHasImage().then(setClipImage);
  }, []);
  // Screenshot taken in another app, then back here with the field still open.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") refreshClipImage(); });
    return () => sub.remove();
  }, [refreshClipImage]);
  const [enhancing, setEnhancing] = useState(false);
  // Down for THIS message only - the send handler drops the tray whose
  // drafts the send just invalidated. Switching the feature off is a
  // separate thing, and lives in the smartReplies preference.
  const [trayDismissed, setTrayDismissed] = useState(false);
  const lastTypingPulse = useRef<number | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const smartRepliesEnabled = useAppPrefs().smartReplies;
  const smartReplies = useSmartReplies(thread ?? [], peerName);
  const hasThread = !!thread && thread.length > 0;

  // A suggested reply answers an INCOMING message. When the user holds the last
  // word there is nothing to reply to, so the tray stands down rather than
  // drafting follow-ups to oneself — and no model call is spent on it either.
  const awaitingReply = hasThread && thread![thread!.length - 1]?.from === "them";


  // Thread tail a draft has already been spent on. One model call per message,
  // whichever side sent it: re-rendering and re-showing the tray must never
  // re-spend it. A new message changes the key, which re-arms it.
  const draftedFor = useRef<string | null>(null);

  // Read through a ref so the effect below can depend on the one thing that
  // should actually retrigger it — the newest message — instead of re-running
  // on every keystroke and every render of the hook.
  const latest = useRef({ smartReplies, text, hasThread });
  latest.current = { smartReplies, text, hasThread };

  /**
   * The tray is up with a socket and two empty slots, so waiting for a tap
   * into the composer before drafting would leave it showing nothing in the
   * one moment it is being looked at. Spend the call when the thread tail
   * changes instead — held back only when the user has already started typing,
   * because then they know what to say.
   *
   * Only an incoming tail is drafted against: once the user has replied, the
   * tray is gone until the other side speaks again. Mirrors dehubweb's
   * ChatInput.
   */
  useEffect(() => {
    // Switched off is switched off: no tray, and no model call behind it.
    if (!hasThread || !awaitingReply || !smartRepliesEnabled) return;
    const { smartReplies: sr, text: draft } = latest.current;
    if (draft.trim()) return;
    if (draftedFor.current === sr.tailKey) return;
    draftedFor.current = sr.tailKey;
    // 'error' as well as 'idle': the hook only rewinds itself to idle when a
    // SUCCESSFUL draft goes stale, so a single failure would otherwise leave
    // the tray showing that failure for every message after it.
    if (sr.status === "idle" || sr.status === "error") sr.generate();
  }, [hasThread, awaitingReply, smartRepliesEnabled, smartReplies.tailKey]);

  // A new message re-arms the per-message stand-down. It does NOT reopen a
  // tray the user switched off — that is what the preference is for.
  useEffect(() => {
    setTrayDismissed(false);
  }, [smartReplies.tailKey]);

  // The x switches the feature off, in every thread, until it is switched
  // back on. There is no orb anywhere else to press once it is down, so the
  // toast has to say where the switch lives — otherwise this is a control
  // that makes a feature disappear with no way back.
  const handleDismissTray = useCallback(() => {
    setAppPref("smartReplies", false);
    toastInfo(t("messages.smartRepliesOff", "Suggested replies turned off"), {
      description: t(
        "messages.smartRepliesOffWhere",
        "Turn them back on in Settings → Messages.",
      ),
      actionLabel: t("messages.smartRepliesUndo", "Undo"),
      onActionPress: () => setAppPref("smartReplies", true),
    });
  }, [t]);

  /**
   * Drop a suggestion into the composer rather than sending it. The user still
   * owns the send — a drafted line that fires on one tap is how the wrong
   * thing gets sent to the wrong person.
   */
  const handlePickSuggestion = useCallback((suggestion: string) => {
    setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${suggestion}` : suggestion));
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [setText]);

  // Pre-fill with shared text on mount — but only into an empty box, so a
  // draft left in this thread days ago is not overwritten by a share.
  useEffect(() => {
    if (!initialText) return;
    let adopted = false;
    setText((prev) => {
      if (prev) return prev;
      adopted = true;
      return initialText;
    });
    if (adopted) requestAnimationFrame(() => inputRef.current?.focus());
    // Only run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setText]);

  // Pre-fill when editing
  useEffect(() => {
    if (editingMessage) {
      setEditText.initialize(editingMessage.original?.content || editingMessage.content || "");
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [editingMessage, setEditText]);


  const stopTyping = useCallback(() => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (lastTypingPulse.current === null) return;
    lastTypingPulse.current = null;
    onTypingChange?.(false);
  }, [onTypingChange]);

  const handleTextChange = useCallback(
    (val: string) => {
      if (val.length > DM_TEXT_MAX_LENGTH) return;
      setText(val);
      if (!onTypingChange || editingMessage || !val.trim()) {
        stopTyping();
        return;
      }
      const now = Date.now();
      if (lastTypingPulse.current === null || now - lastTypingPulse.current >= TYPING_HEARTBEAT_MS) {
        lastTypingPulse.current = now;
        onTypingChange(true);
      }
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(stopTyping, TYPING_IDLE_MS);
    },
    [editingMessage, onTypingChange, setText, stopTyping],
  );

  const mentions = useMentions(text, handleTextChange);

  const handleInputChange = (typed: string) => {
    const kept = afterLateCommit(sentText.current, typed);
    if (kept === "") {
      setOrdinaryText("");
      inputRef.current?.clear();
      return;
    }
    const next = kept ?? typed;
    const gif = editingMessage ? null : pastedGif(text, next);
    if (!gif) { mentions.handleChangeText(next); return; }
    // The words already typed stay as they are; the GIF goes above them.
    setMedia(null);
    setStudio([]);
    setGifUrl(gif);
  };

  const askAssistant = () => {
    const { start, end } = mentions.selectionRef.current;
    const before = text.slice(0, start);
    const insertion = before && !/\s$/.test(before) ? " @assistant " : "@assistant ";
    const next = before + insertion + text.slice(end);
    if (!text.toLowerCase().includes("@assistant") && next.length <= DM_TEXT_MAX_LENGTH) {
      mentions.handleChangeText(next);
      const caret = before.length + insertion.length;
      requestAnimationFrame(() => inputRef.current?.setNativeProps({ selection: { start: caret, end: caret } }));
    }
    inputRef.current?.focus();
  };

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") stopTyping();
    });
    return () => {
      sub.remove();
      stopTyping();
    };
  }, [stopTyping]);


  const sendInFlight = useRef(false);
  // The message that just left, in case the keyboard reports it once more.
  const sentText = useRef<SentText | null>(null);
  // A plain line (no attachment, tip, reply or edit) goes to the send queue,
  // which keeps the order, so the next one need not wait for the server to
  // confirm it. Sending held the box until then, and a second message typed
  // fast was dropped on Send. The same text is never taken twice: a double tap
  // lands before the box has redrawn empty.
  const plainTaken = useRef<string | null>(null);
  if (plainTaken.current !== null && plainTaken.current !== text) plainTaken.current = null;
  const handleSend = useCallback(async () => {
    if (sending || sendInFlight.current) return;
    const plain = !gifUrl && !studio.length && !media && !editingMessage && !tipAmount && !replyTo;
    if (plain) {
      if (!text.trim() || plainTaken.current === text) return;
      plainTaken.current = text;
    } else {
      sendInFlight.current = true;
    }
    stopTyping();
    try {
    haptic.tap();

    // Whatever is in the tray was drafted against a thread that no longer ends
    // where it did, so it goes down with the send and comes back up on the next
    // tail — as follow-ups, since the user now holds the last word.
    setTrayDismissed(true);

    // GIF with optional caption
    if (gifUrl) {
      const caption = text.trim() || undefined;
      if (!(await onSendGif(gifUrl, caption))) return;
      setGifUrl(null);
      setText.complete(text, "");
      return;
    }

    // Send in order and put the caption on the first message.
    if (studio.length) {
      const queue = [...studio];
      const caption = text.trim() || undefined;
      setStudioOpen(false);
      setStudio([]);
      setStudioActive(0);
      setText.complete(text, "");
      const ordinaryPhoto = (item: ChatMediaAttachment) => item.type === "image" && !item.destruct && !item.lockPrice;
      for (let i = 0; i < queue.length;) {
        const m = queue[i];
        let end = i + 1;
        if (onSendPhotos && ordinaryPhoto(m)) {
          while (end < queue.length && end - i < DM_PHOTO_BATCH_LIMIT && ordinaryPhoto(queue[end])) end++;
        }
        const base = m.type === "video" ? { ...m, options: cleanVideoOptions(m.options, m.duration) } : m;
        const out = m.destruct ? { ...base, destruct: withReplay(m.destruct, m.destructReplay) ?? null } : base;
        const mediaCaption = i === 0 ? caption : undefined;
        const grouped = onSendPhotos && end - i > 1;
        const sent = grouped
          ? await onSendPhotos(queue.slice(i, end), mediaCaption)
          : await onSendMedia(out, mediaCaption);
        if (!sent) {
          setStudio(queue.slice(i));
          if (i === 0 && caption) setText(caption);
          return;
        }
        i = end;
      }
      return;
    }

    // Audio or a document, with optional caption
    if (media) {
      const caption = text.trim() || undefined;
      const out = media.type === "video" ? { ...media, options: cleanVideoOptions(media.options, media.duration) } : media;
      if (!(await onSendMedia(out, caption))) return;
      setMedia(null);
      setText.complete(text, "");
      return;
    }

    // Text only (or tip-only with no content)
    const trimmed = text.trim();
    // Allow sending if there's text OR if a tip is attached (tip-only send)
    if (!trimmed && !tipAmount) return;
    if (!editingMessage) {
      sentText.current = { text, at: Date.now() };
      setOrdinaryText('');
      inputRef.current?.clear();
    }
    let sent = false;
    try { sent = await onSendText(trimmed); } catch { sent = false; }
    if (!sent) {
      sentText.current = null;
      if (!editingMessage) setOrdinaryText(current => current.trim() ? current : text);
      return;
    }
    if (editingMessage) setEditText.complete(text, "");
    } finally {
      if (plain) plainTaken.current = null;
      else sendInFlight.current = false;
    }
  }, [text, media, studio, gifUrl, sending, onSendText, onSendMedia, onSendPhotos, onSendGif, stopTyping, tipAmount, setText, editingMessage, setEditText, setOrdinaryText, replyTo]);


  /** Picked photos/videos join the edit screen, which opens on the newest. */
  const addToStudio = useCallback((items: ChatMediaAttachment[]) => {
    if (!items.length) return;
    Keyboard.dismiss();
    setGifUrl(null);
    setMedia(null);
    setStudio((prev) => {
      if (!studioOpenRef.current) { studioBase.current = prev.length; studioOpenRef.current = true; }
      setStudioActive(prev.length);
      return [...prev, ...items];
    });
    setStudioOpen(true);
  }, []);
  const openStudioAt = useCallback((i: number) => {
    Keyboard.dismiss();
    studioBase.current = studio.length;
    setStudioActive(i);
    setStudioOpen(true);
  }, [studio.length]);
  const cancelStudio = useCallback(() => {
    setStudioOpen(false);
    setStudio((prev) => prev.slice(0, studioBase.current));
    setStudioActive(0);
  }, []);
  const patchStudio = useCallback((patch: Partial<ChatMediaAttachment>) => {
    setStudio((prev) => prev.map((m, i) => (i === studioActive ? { ...m, ...patch } : m)));
  }, [studioActive]);
  const removeStudioAt = useCallback((at: number) => {
    setStudio((prev) => {
      const next = prev.filter((_, i) => i !== at);
      if (at < studioBase.current) studioBase.current -= 1;
      if (!next.length) setStudioOpen(false);
      setStudioActive((a) => Math.max(0, Math.min(a > at ? a - 1 : a, next.length - 1)));
      return next;
    });
  }, []);
  const removeStudioItem = useCallback(() => removeStudioAt(studioActive), [removeStudioAt, studioActive]);

  /** Photos AND videos from the gallery in one picker. */
  const handlePickGallery = useCallback(async (onPicked?: () => void) => {
    await runWithPermissions(["photos"], async () => {
      try {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.All,
          allowsMultipleSelection: true,
          selectionLimit: 10,
          quality: 0.85,
          videoMaxDuration: 600,
          // iPhone photos come back as JPEG rather than HEIC.
          preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        });
        if (result.canceled || !result.assets?.length) return;
        const picked: ChatMediaAttachment[] = [];
        for (const asset of result.assets) {
          if (asset.type === "video" || (asset.mimeType || "").startsWith("video/")) {
            if (asset.fileSize && asset.fileSize > DM_ATTACH_LIMITS.video) {
              toastError(fileTooBigMessage(DM_ATTACH_LIMITS.video));
              continue;
            }
            let thumb: string | undefined;
            try {
              thumb = (await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 500 })).uri;
            } catch {
              /* ignore */
            }
            picked.push({
              type: "video",
              uri: asset.uri,
              thumbnailUri: thumb,
              mimeType: asset.mimeType,
              // expo-image-picker reports milliseconds.
              duration: asset.duration ? asset.duration / 1000 : undefined,
              width: asset.width || undefined,
              height: asset.height || undefined,
              size: asset.fileSize || undefined,
            });
            continue;
          }
          if (asset.fileSize && asset.fileSize > DM_ATTACH_LIMITS.image) {
            // Too big as picked: shrink it the way post photos are, and only
            // refuse it if it is still over the cap after that.
            const small = await shrinkPickedPhoto({ uri: asset.uri, width: asset.width, height: asset.height, mimeType: asset.mimeType, fileName: asset.fileName, fileSize: asset.fileSize });
            if (small.uri === asset.uri || (small.fileSize && small.fileSize > DM_ATTACH_LIMITS.image)) {
              toastError(fileTooBigMessage(DM_ATTACH_LIMITS.image));
              continue;
            }
            picked.push({ type: "image", uri: small.uri, mimeType: small.mimeType || "image/jpeg", width: small.width || undefined, height: small.height || undefined, size: small.fileSize || undefined });
            continue;
          }
          picked.push({ type: "image", uri: asset.uri, mimeType: asset.mimeType || "image/jpeg", width: asset.width || undefined, height: asset.height || undefined, size: asset.fileSize || undefined });
        }
        if (!picked.length) return;
        onPicked?.();
        addToStudio(picked);
      } catch (e: unknown) {
        const err = e as { code?: string };
        if (err?.code !== "E_PICKER_CANCELLED") console.error("[ChatInputBar] gallery picker error", e);
      }
    });
  }, [addToStudio]);

  const handleCamera = useCallback(async (onPicked: () => void) => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        toastError(t("stories.cameraOff", { defaultValue: "Camera access is off. Turn it on in Settings, or pick from Photos." }));
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images", "videos"], quality: 0.85, videoMaxDuration: 60 });
      const asset = result.assets?.[0];
      if (result.canceled || !asset) return;
      if (asset.type === "video" || (asset.mimeType || "").startsWith("video/")) {
        let thumb: string | undefined;
        try {
          thumb = (await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 500 })).uri;
        } catch {
          /* ignore */
        }
        onPicked();
        addToStudio([{
          type: "video",
          uri: asset.uri,
          thumbnailUri: thumb,
          mimeType: asset.mimeType || "video/mp4",
          duration: asset.duration ? asset.duration / 1000 : undefined,
          width: asset.width || undefined,
          height: asset.height || undefined,
          size: asset.fileSize || undefined,
        }]);
        return;
      }
      onPicked();
      addToStudio([{ type: "image", uri: asset.uri, mimeType: asset.mimeType || "image/jpeg", width: asset.width || undefined, height: asset.height || undefined, size: asset.fileSize || undefined }]);
    } catch (e) {
      console.error("[ChatInputBar] camera error", e);
    }
  }, [addToStudio, t]);

  const handlePasteImage = useCallback(async () => {
    try {
      const file = await clipboardImageFile();
      setClipImage(false);
      if (!file) return;
      let photo = { uri: file.uri, width: file.width, height: file.height, size: file.size };
      if (file.size && file.size > DM_ATTACH_LIMITS.image) {
        const small = await shrinkPickedPhoto({ uri: file.uri, width: file.width, height: file.height, mimeType: "image/jpeg", fileSize: file.size });
        if (small.uri === file.uri || (small.fileSize && small.fileSize > DM_ATTACH_LIMITS.image)) {
          toastError(fileTooBigMessage(DM_ATTACH_LIMITS.image));
          return;
        }
        photo = { uri: small.uri, width: small.width, height: small.height, size: small.fileSize ?? undefined };
      }
      haptic.tap();
      addToStudio([{ type: "image", uri: photo.uri, mimeType: "image/jpeg", width: photo.width, height: photo.height, size: photo.size }]);
    } catch (e) {
      console.error("[ChatInputBar] paste image error", e);
    }
  }, [addToStudio]);

  /** A file from the phone as an attachment, or null (with a toast) when a chat can't take it. */
  const readFile = useCallback(async (asset: { uri: string; name?: string; mimeType?: string; size?: number }): Promise<ChatMediaAttachment | null> => {
    const mime = asset.mimeType || "";
    const top = mime.split("/")[0];
    const size = asset.size ?? 0;
    if (top === "image" || top === "video" || top === "audio") {
      const cap = DM_ATTACH_LIMITS[top];
      // A HEIC photo is redrawn whatever its size: most phones can't show one.
      const redraw = top === "image" && mime !== "image/gif" && (size > cap || /hei[cf]/i.test(mime));
      if (redraw) {
        const small = await shrinkPickedPhoto({ uri: asset.uri, mimeType: mime, fileName: asset.name, fileSize: size, width: 0, height: 0 });
        if (small.uri !== asset.uri && small.fileSize && small.fileSize <= cap) {
          return { type: "image", uri: small.uri, mimeType: small.mimeType || "image/jpeg", width: small.width || undefined, height: small.height || undefined, size: small.fileSize };
        }
      }
      if (size > cap) {
        toastError(fileTooBigMessage(cap));
        return null;
      }
      if (top === "audio") return { type: top, uri: asset.uri, mimeType: mime, name: asset.name || undefined, size };
      let thumb: string | undefined;
      if (top === "video") {
        try {
          thumb = (await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 500 })).uri;
        } catch {
          /* ignore */
        }
      }
      return { type: top, uri: asset.uri, mimeType: mime, name: asset.name || undefined, size, thumbnailUri: thumb };
    }
    const picked = { uri: asset.uri, name: asset.name || "file", mimeType: mime || "application/octet-stream", size };
    const check = validateAttachment(picked);
    if (!check.ok) {
      toastError(check.error!);
      return null;
    }
    return { type: "file", ...picked };
  }, []);

  /** Any file on the phone: audio, video, a photo or a document. */
  const handlePickAnyFile = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true, multiple: true });
      if (result.canceled || !result.assets?.[0]) return;
      const file = await readFile(result.assets[0]);
      if (!file) return;
      if (file.type === "image" || file.type === "video") {
        const items: ChatMediaAttachment[] = [file];
        for (const asset of result.assets.slice(1, 10)) {
          const item = await readFile(asset);
          if (item?.type === "image" || item?.type === "video") items.push(item);
        }
        if (items.length < result.assets.length) toastInfo(t("shareIn.onlyFirst"));
        addToStudio(items);
        return;
      }
      if (result.assets.length > 1) toastInfo(t("shareIn.onlyFirst"));
      setGifUrl(null);
      setStudio([]);
      setMedia(file);
    } catch (e) {
      console.error("[ChatInputBar] file picker error", e);
      toastError(t("dm.attachFailed"));
    }
  }, [addToStudio, readFile, t]);

  // Shared from another app into this chat: everything lands in the box, ready
  // to look over, and nothing goes out until Send.
  useEffect(() => {
    const share = takeShare(sharedIn);
    if (!share) return;
    if (share.text) {
      const words = share.text;
      setOrdinaryText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${words}` : words));
    }
    void (async () => {
      const files: ChatMediaAttachment[] = [];
      for (const file of share.files) {
        const read = await readFile(file).catch(() => null);
        if (read) files.push(read);
      }
      const pictures = files.filter((f) => f.type === "image" || f.type === "video");
      setGifUrl(null);
      if (pictures.length) {
        setMedia(null);
        setStudio((prev) => [...prev, ...pictures]);
      } else if (files[0]) {
        setStudio([]);
        setMedia(files[0]);
      }
      if (files.length > (pictures.length || 1)) toastInfo(t("shareIn.onlyFirst"));
    })();
  }, [sharedIn, readFile, setOrdinaryText, t]);


  const handleGifPicked = useCallback((url: string) => {
    setGifPickerVisible(false);
    setMedia(null); // clear media if any
    setGifUrl(url);
    keyboardSwap.restore();
  }, [keyboardSwap]);

  const handleRemoveMedia = useCallback(() => {
    setMedia(null);
    setGifUrl(null);
  }, []);

  const handleCancelReply = useCallback(() => {
    onCancelReply?.();
  }, [onCancelReply]);

  const handleCancelEdit = useCallback(() => {
    setEditText.clear();
    onCancelEdit?.();
  }, [onCancelEdit, setEditText]);


  const translator = useComposeTranslate(text, setText, undefined, 'chat');

  const handleEnhance = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed || enhancing) return;
    setEnhancing(true);
    try {
      const res = await sendAIChat({
        messages: [
          {
            role: 'user',
            content: `Enhance this message to be more engaging, clear, and well-written while keeping the same meaning and tone. Return ONLY the enhanced message text, nothing else.\n\nMessage: ${trimmed}`,
          },
        ],
      });
      if (res.response) setText(res.response);
    } catch (e) {
      console.error('[ChatInputBar] enhance error', e);
    } finally {
      setEnhancing(false);
    }
  }, [text, enhancing, setText]);

  const hasContent = text.trim().length > 0 || !!media || !!gifUrl || studio.length > 0;
  // Show send button when there's content OR a tip is attached (tip-only send)
  const showSendButton = hasContent || tipAmount > 0;
  // The tray is up in every thread whose last word belongs to the other side —
  // the only moment a suggested reply means anything. Whether the drafter found
  // something to say is still a question the tray ANSWERS, with the orb there to
  // press; that check must never gate the mount. Anything the user has already
  // started (text, an attachment, an edit) takes the space back.
  const showTray =
    hasThread && awaitingReply && smartRepliesEnabled && !trayDismissed && !hasContent && !editingMessage && !composerFocused;
  const hasMediaOrGif = !!media || !!gifUrl || studio.length > 0;
  const placeholder = hasMediaOrGif ? t("dm.addCaption") : t("communities.typeMessage");

  // Fee / tip display logic
  const feeRequired = !!dmFee?.required && !dmFee?.hasFreeAccess;
  const hasFreeAccess = !!dmFee?.hasFreeAccess && (dmFee?.fee ?? 0) > 0;
  const effectiveFee = feeRequired ? (dmFee?.fee ?? 0) : 0;
  // When tip covers the fee (tip >= fee), total = tip only (single on-chain tx)
  // Otherwise total = fee (no tip) or just tip (no fee)
  const totalCost =
    tipAmount > 0 && feeRequired
      ? tipAmount // tip covers the fee — single payment
      : effectiveFee + tipAmount;
  const showCostOnSend = totalCost > 0;
  const showMic = !showSendButton && !editingMessage && !sending;
  const canAddTip = true; // Tips allowed even with per-message fee (tip must cover the fee)
  // When fee required, tip must be >= fee to cover it
  const tipBelowFee = feeRequired && tipAmount > 0 && tipAmount < effectiveFee;
  const insufficientBalance =
    showCostOnSend && dhbBalance != null && dhbBalance < totalCost;

  // + drops the keyboard and opens the drawer in its place; tapping the
  // field (or + again) closes it.
  const toggleTray = () => {
    haptic.tap();
    if (trayOpen) {
      tray.close();
      return;
    }
    refreshClipImage();
    tray.show();
  };
  // Scheduling is for a new message, so the clock steps aside during an edit.
  const canSchedule = !!onSchedulePress && !editingMessage;
  const handleSchedule = () => {
    haptic.tap();
    onSchedulePress?.({
      text: text.trim(),
      hasAttachment: !!(media || studio.length || gifUrl),
      clear: () => setText.complete(text, ""),
    });
  };
  // What the row under the field has no room for, behind the +. Each tile
  // runs exactly what its old button ran; one a chat doesn't allow (tips,
  // polls, schedule while editing) is left out.
  // Built only while the drawer is open: closed, this ran on every key typed.
  const trayOptions: (ChatAttachOption & { onLongPress?: () => void })[] = !tray.drawn ? [] : [
    { key: "any", icon: "Paperclip", label: t("dm.attachFileOrAudio", { defaultValue: "File or audio" }), onPress: () => { void handlePickAnyFile(); } },
    ...(packsAllowed ? [{ key: "stickers", icon: "Smile" as const, label: t("creatorPacks.tabStickers", "Stickers"), onPress: () => { setStartOnStickers(true); setGifPickerVisible(true); } }] : []),
    ...(canAddTip && onTipPress
      ? [{ key: "tip", icon: "Gem" as const, label: t("dm.trayTip", { defaultValue: "Tip" }), onPress: onTipPress }]
      : []),
    ...(onPollPress
      ? [{ key: "poll", icon: "ChartColumn" as const, label: t("dm.trayPoll", { defaultValue: "Poll" }), onPress: onPollPress }]
      : []),
    ...(canSchedule
      ? [{ key: "schedule", icon: "Clock" as const, label: t("dm.traySchedule", { defaultValue: "Schedule" }), onPress: handleSchedule }]
      : []),
    ...(onNotePress
      ? [{ key: "note", icon: "Quote" as const, label: t("notes.yourNote", { defaultValue: "Your note" }), onPress: onNotePress }]
      : []),
    { key: "ask", icon: "Sparkles", label: t("dm.trayAsk"), onPress: askAssistant },
    ...(clipImage
      ? [{ key: "paste", icon: "ClipboardPaste" as const, label: t("dm.pasteImage", { defaultValue: "Paste image" }), onPress: () => { void handlePasteImage(); } }]
      : []),
  ];

  // The edit screen stays mounted (closed) while its picks sit above the box.
  // It is memoised, so what it is handed stays the same between keys and a
  // caption can be typed without redrawing it each time.
  const studioStrip = useMemo<StudioStripItem[]>(
    () => studio.map((m, i) => ({ key: `${i}:${m.uri}`, uri: m.thumbnailUri || m.uri, kind: m.type === "video" ? "video" : "image", locked: m.lockPrice != null })),
    [studio],
  );
  const confirmStudio = useCallback(() => { setStudioOpen(false); setTimeout(() => inputRef.current?.focus(), 350); }, []);
  const addMoreToStudio = useCallback(() => { void handlePickGallery(); }, [handlePickGallery]);
  const setStudioOptions = useCallback((o: DmVideoOptions) => patchStudio({ options: o }), [patchStudio]);
  const setStudioDestruct = useCallback((c: DmDestructChoice | null) => patchStudio({ destruct: c }), [patchStudio]);
  const setStudioDestructReplay = useCallback((on: boolean) => patchStudio({ destructReplay: on }), [patchStudio]);
  const setStudioCover = useCallback((uri: string) => patchStudio({ thumbnailUri: uri }), [patchStudio]);
  const setStudioLockPrice = useCallback((price: number | null) => patchStudio({ lockPrice: price }), [patchStudio]);
  const editStudioPhoto = useCallback(() => {
    setStudioOpen(false);
    setTimeout(() => setPhotoEditing(true), 300);
  }, []);
  // Formatted once per balance, not on every key typed in a paid chat.
  const balanceLabel = useMemo(
    () => (showCostOnSend && dhbBalance != null ? Number(dhbBalance).toLocaleString() : ""),
    [showCostOnSend, dhbBalance],
  );

  if (disabled) {
    return (
      <View className="px-4 py-3 bg-theme-neutrals-900 border-t border-theme-neutrals-800">
        <Text className="text-theme-neutrals-500 text-center text-sm">
          {disabledMessage || t("dm.messagingUnavailable")}
        </Text>
      </View>
    );
  }

  return (
    <>
      <View className={colourful ? undefined : "border-t border-white/25"}>
        {/* Reply-to preview */}
        {replyTo && (
          <Animated.View
            entering={Platform.OS === "ios" ? FadeIn.duration(200) : SlideInDown.duration(200)}
            exiting={FadeOut.duration(100)}
            className="flex-row items-center px-4 py-2 bg-theme-neutrals-800/50 mx-3 mt-2 rounded-lg"
          >
            <View className="flex-1 mr-2">
              <Text className="text-[11px] text-accent font-medium">
                {t("dm.replyingTo")}
              </Text>
              <Text
                className="text-[13px] text-theme-neutrals-400 mt-0.5"
                numberOfLines={1}
              >
                {(localizeDmCallPreview(replyTo, t) ?? stripBold(replyTo.content)) ||
                  (replyTo.msgType === "voice" ? t("dm.voiceNoteEmoji") : t("dm.mediaEmoji"))}
              </Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.cancel")} onPress={handleCancelReply} hitSlop={8}>
              <Icon name="X" size={18} color="#A6A9AC" />
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* Edit-mode indicator */}
        {editingMessage && (
          <Animated.View
            entering={SlideInDown.duration(200)}
            exiting={FadeOut.duration(100)}
            className="flex-row items-center px-4 py-2 bg-theme-neutrals-800/50 mx-3 mt-2 rounded-lg"
          >
            <Icon name="Pencil" size={14} color="#D4D4D8" />
            <View className="flex-1 ml-2">
              <Text className="text-[11px] text-white/80 font-medium">
                {t("dm.editingMessage")}
              </Text>
              <Text
                className="text-[13px] text-theme-neutrals-400 mt-0.5"
                numberOfLines={1}
              >
                {editingMessage.original?.content || editingMessage.content}
              </Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.cancel")} onPress={handleCancelEdit} hitSlop={8}>
              <Icon name="X" size={18} color="#A6A9AC" />
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* Voluntary tip badge */}
        {tipAmount > 0 && (
          <Animated.View
            entering={FadeIn.duration(150)}
            exiting={FadeOut.duration(100)}
            className="flex-row items-center mx-3 mt-2 px-3 py-1.5 bg-white/10 rounded-lg self-start"
          >
            <Icon name="Gem" size={12} color="#D4D4D8" />
            <Text className="text-[11px] text-white font-medium ml-1">{_copy("copy.b74733d38668", { defaultValue: "Tip: " })}{tipAmount} <DhbCoin />
            </Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("tip.removeTip")}
              onPress={onClearTip}
              hitSlop={8}
              className="ml-2"
            >
              <Icon name="CircleX" size={14} color="#A6A9AC" />
            </TouchableOpacity>
          </Animated.View>
        )}

        {/* Balance / validation indicator — shown when a cost is involved */}
        {showCostOnSend && (tipBelowFee || dhbBalance != null) && (
          <Animated.View
            entering={FadeIn.duration(150)}
            className={`flex-row items-center mx-3 mt-1.5 px-3 py-1 rounded-lg self-start ${
              tipBelowFee || insufficientBalance ? "bg-white/10" : "bg-white/5"
            }`}
          >
            <Icon
              name={tipBelowFee ? "CircleAlert" : "Wallet"}
              size={11}
              color={tipBelowFee || insufficientBalance ? "#F4F4F5" : "#A6A9AC"}
            />
            <Text
              className={`text-[12px] font-medium ml-1 ${
                tipBelowFee || insufficientBalance ? "text-white/80" : "text-theme-neutrals-400"
              }`}
            >
              {tipBelowFee
                ? t("dm.tipBelowFee", { amount: effectiveFee })
                : insufficientBalance
                ? t("dm.insufficientTokenBalance", { amount: balanceLabel })
                : t("dm.tokenBalance", { amount: balanceLabel })}
            </Text>
          </Animated.View>
        )}

        {/* Photos and videos open straight into the edit screen. */}
        {studio.length > 0 && (() => {
          const cur = studio[Math.min(studioActive, studio.length - 1)];
          return (
            <DmVideoStudio
              visible={studioOpen}
              onClose={cancelStudio}
              onConfirm={confirmStudio}
              uri={cur.uri}
              kind={cur.type === "video" ? "video" : "image"}
              strip={studioStrip}
              active={studioActive}
              onSelect={setStudioActive}
              onAddMore={addMoreToStudio}
              onRemove={removeStudioItem}
              duration={cur.duration}
              width={cur.width}
              height={cur.height}
              size={cur.size}
              options={cur.options ?? NO_VIDEO_OPTIONS}
              onOptionsChange={setStudioOptions}
              destruct={cur.destruct ?? null}
              onDestructChange={setStudioDestruct}
              destructReplay={!!cur.destructReplay}
              onDestructReplayChange={setStudioDestructReplay}
              onCoverFrame={setStudioCover}
              lockPrice={allowLock ? cur.lockPrice ?? null : null}
              onLockPriceChange={allowLock ? setStudioLockPrice : undefined}
              onEditPhoto={PhotoStudio && cur.type === "image" && !/gif/i.test(cur.mimeType || "") ? editStudioPhoto : undefined}
            />
          );
        })()}
        {PhotoStudio && photoEditing && studio.length > 0 && (() => {
          const cur = studio[Math.min(studioActive, studio.length - 1)];
          const back = () => { setPhotoEditing(false); setTimeout(() => setStudioOpen(true), 300); };
          return (
            <PhotoStudio
              photos={[{ baseUri: cur.editBaseUri ?? cur.uri, mimeType: cur.mimeType, edits: cur.studioEdits }]}
              startIndex={0}
              startTab="crop"
              onClose={back}
              onDone={(results: StudioResult[]) => {
                const r = results[0];
                if (r) {
                  patchStudio({
                    editBaseUri: cur.editBaseUri ?? cur.uri,
                    studioEdits: r.edits,
                    uri: r.uri,
                    thumbnailUri: undefined,
                    width: r.width,
                    height: r.height,
                    mimeType: r.mimeType,
                    name: r.fileName,
                    size: undefined,
                  });
                }
                back();
              }}
            />
          );
        })()}
        {studio.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 12, paddingTop: 12 }}>
            {studio.map((m, i) => {
              const veiled = m.lockPrice != null || m.options?.hidden === "reveal";
              return (
                <View key={`${i}:${m.uri}`}>
                  <Pressable onPress={() => openStudioAt(i)} accessibilityRole="button"
                    accessibilityLabel={_copy("dmVideo.editItem", { defaultValue: "Edit item {{value1}}", value1: i + 1 })}
                    style={{ width: 64, height: 64, borderRadius: 10, overflow: "hidden" }} className="bg-theme-neutrals-800">
                    <SmartImage source={{ uri: m.thumbnailUri || m.uri }} recyclingKey={m.thumbnailUri || m.uri} blurRadius={veiled ? 12 : undefined} contentFit="cover" style={{ width: 64, height: 64 }} />
                    <View pointerEvents="none" style={{ position: "absolute", left: 4, bottom: 4, flexDirection: "row", gap: 3 }}>
                      {m.type === "video" && <Icon name="Play" size={11} color="#fff" fill="#fff" />}
                      {m.lockPrice != null && <Icon name="Lock" size={11} color="#fff" />}
                      {m.options?.hidden === "reveal" && <Icon name="EyeOff" size={11} color="#fff" />}
                      {m.destruct ? <Icon name="Timer" size={11} color="#fff" /> : null}
                    </View>
                  </Pressable>
                  <TouchableOpacity onPress={() => removeStudioAt(i)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("dm.removeAttachment")}
                    style={{ position: "absolute", right: -6, top: -6, width: 20, height: 20, borderRadius: 6, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}>
                    <Icon name="X" size={11} color="#09090B" />
                  </TouchableOpacity>
                </View>
              );
            })}
            <Pressable onPress={() => { void handlePickGallery(); }} accessibilityRole="button"
              accessibilityLabel={_copy("dmVideo.addMore", { defaultValue: "Add photos or videos" })}
              style={{ width: 64, height: 64, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", alignItems: "center", justifyContent: "center" }} className="border-theme-neutrals-600">
              <Icon name="Plus" size={20} color="#A1A1AA" />
            </Pressable>
          </ScrollView>
        )}

        {/* Selected media / GIF preview */}
        {(media || gifUrl) && (
          <Animated.View
            entering={FadeIn.duration(150)}
            className="px-3 pt-2"
          >
            <View className="relative self-start">
              {media?.type === "file" || media?.type === "audio" ? (
                /* A document has no thumbnail to show, so the chip carries the
                   name and size instead of an 80×80 Image of nothing. */
                <View className="flex-row items-center bg-theme-neutrals-800 border border-theme-neutrals-700 rounded-xl px-3 py-2 max-w-[260px]">
                  <View className="mr-2.5">
                    <Icon name={media.type === "audio" ? "Music" : "FileText"} size={20} color="#fff" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-white text-[13px] font-medium" numberOfLines={1}>
                      {media.name}
                    </Text>
                    <Text className="text-theme-neutrals-400 text-[11px] mt-0.5">
                      {getAttachmentLabel(media.name || "")}
                      {media.size ? ` · ${formatAttachmentSize(media.size)}` : ""}
                    </Text>
                  </View>
                </View>
              ) : (
                // expo-image takes no className, so the backdrop lives on a wrapper.
                <View className="bg-theme-neutrals-700" style={{ width: 80, height: 80, borderRadius: 12 }}>
                  <SmartImage
                    source={{ uri: media?.thumbnailUri || media?.uri || gifUrl || "" }}
                    style={{ width: 80, height: 80, borderRadius: 12 }}
                    contentFit="cover"
                  />
                </View>
              )}
              {gifUrl && (
                <View className="absolute bottom-1 left-1 dark-surface bg-black/60 rounded px-1">
                  <Text className="text-[11px] text-white font-bold">GIF</Text>
                </View>
              )}
              <TouchableOpacity
                onPress={handleRemoveMedia}
                className="absolute -top-1.5 -right-1.5 bg-white rounded-full w-5 h-5 items-center justify-center"
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={t("dm.removeAttachment")}
              >
                <Icon name="X" size={12} color="#09090B" />
              </TouchableOpacity>
            </View>
            {/* A document can go out locked too: they pay to download it. */}
            {allowLock && media?.type === "file" && (
              <View className="mt-2">
                <LockPriceRow
                  kind="file"
                  value={media.lockPrice ?? null}
                  onChange={(price) => setMedia((m) => (m ? { ...m, lockPrice: price } : m))}
                />
              </View>
            )}
          </Animated.View>
        )}

          {/* @ in a message: people, communities and pages, like web's
              composer. A community or page types its link, which the
              message shows as a card. */}
          {mentions.showSuggestions && (
            <View className="mx-3 mt-2">
              <MentionSuggestions
                visible={mentions.showSuggestions}
                suggestions={mentions.suggestions}
                onSelect={mentions.selectMention}
                loading={mentions.loading}
              />
            </View>
          )}
          {composerFocused && clipImage && !studio.length && !media && !gifUrl && !editingMessage && (
            <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} className="mx-3 mt-2 flex-row">
              <TouchableOpacity
                onPress={() => void handlePasteImage()}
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
          {/* The Public Chat composer, line for line: the words on top, one
              row of tools under them (+, emoji, photo, translate, AI, mic or
              send). What a DM has on top of that (files, tip, poll, schedule,
              note) lives in the drawer the + opens. */}
          <ColourfulComposerFrame>
          <View className="mx-3 mt-3" style={INPUT_BOX}>
            <TextInput
              // A fresh field per edit: iOS keeps the old content height
              // when a long message is dropped into a field it has already
              // sized, so a second edit opened one line tall.
              key={editingMessage ? `edit:${editingMessage._id}` : "compose"}
              ref={inputRef}
              value={text}
              onChangeText={handleInputChange}
              onSelectionChange={mentions.handleSelectionChange}
              onFocus={() => { setComposerFocused(true); if (tray.drawn) tray.closeForKeys(); refreshClipImage(); }}
              onBlur={() => {
                setComposerFocused(false);
                stopTyping();
              }}
              placeholder={placeholder}
              placeholderTextColor="#8B8D90"
              multiline
              // The web build's textarea starts two rows tall; one, like the phones.
              {...(Platform.OS === "web" ? { numberOfLines: 1 } : null)}
              maxLength={DM_TEXT_MAX_LENGTH}
              editable={!enhancing}
              className="text-white text-[14px] leading-5"
              style={INPUT_TEXT}
            />
          </View>
          <View className="flex-row items-center justify-between px-2 pb-2 pt-1">
            <TouchableOpacity
              onPress={toggleTray}
              hitSlop={4}
              activeOpacity={0.6}
              disabled={enhancing}
              style={CONTROL_BOX}
              className="items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={t("liveChat.attachTitle")}
              accessibilityState={{ expanded: trayOpen, disabled: enhancing }}
              testID="dm-plus"
            >
              <Icon name={trayOpen ? "X" : "Plus"} size={22} color={trayOpen ? ICON_ACTIVE : "#A6A9AC"} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setStartOnStickers(false); setGifPickerVisible(true); }} disabled={enhancing} style={CONTROL_BOX} className="items-center justify-center" accessibilityRole="button" accessibilityLabel={t("dm.trayGif", { defaultValue: "GIF & emoji" })} testID="dm-emoji">
              <Icon name="Smile" size={20} color={ICON} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { void handlePickGallery(); }} disabled={enhancing} style={CONTROL_BOX} className="items-center justify-center" accessibilityRole="button" accessibilityLabel={t("dm.attachPhotoOrVideo", { defaultValue: "Photo or video" })} testID="dm-photo">
              <Icon name="Image" size={20} color={ICON} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void translator.translate()}
              onLongPress={translator.openPicker}
              disabled={enhancing || translator.busy || !text.trim()}
              style={CONTROL_BOX}
              className="items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={t("common.translate")}
              testID="dm-translate"
            >
              {translator.busy ? <ActivityIndicator size={18} color={ICON_ACTIVE} /> : <Icon name="Languages" size={20} color={text.trim() ? ICON : ICON_OFF} />}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void handleEnhance()}
              disabled={!text.trim() || enhancing}
              hitSlop={4}
              activeOpacity={0.6}
              style={CONTROL_BOX}
              className="items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={t("liveChat.enhanceMessage")}
              accessibilityState={{ disabled: !text.trim() || enhancing }}
              testID="dm-enhance"
            >
              {enhancing ? <ActivityIndicator size={18} color={ICON_ACTIVE} /> : <Icon name="Sparkles" size={22} color={text.trim() ? ICON_ACTIVE : ICON_OFF} />}
            </TouchableOpacity>
            {/* One place for both, like every messenger: the mic while the box is
                empty, Send as soon as there is something to send. */}
            {showMic ? (
              <Animated.View key="mic" entering={FadeIn.duration(120)}>
                {noteGesture ? (
                  <NoteButton gesture={noteGesture} disabled={enhancing || insufficientBalance} />
                ) : (
                  <TouchableOpacity
                    delayLongPress={380} onLongPress={onStartVoice} onAccessibilityTap={onStartVoice}
                    disabled={enhancing || insufficientBalance}
                    style={CONTROL_BOX}
                    className="items-center justify-center"
                    accessibilityRole="button"
                    accessibilityLabel={t("dm.trayVoice", { defaultValue: "Voice note" })}
                    accessibilityState={{ disabled: enhancing || insufficientBalance }}
                  >
                    <Icon name="Mic" size={22} color={ICON} />
                  </TouchableOpacity>
                )}
              </Animated.View>
            ) : showCostOnSend ? (
              <TouchableOpacity
                onPress={handleSend}
                disabled={!showSendButton || sending || enhancing || insufficientBalance || tipBelowFee}
                activeOpacity={0.7}
                hitSlop={2}
                accessibilityRole="button"
                accessibilityLabel={t("dm.sendMessage")}
                accessibilityState={{ disabled: !showSendButton || sending || enhancing || insufficientBalance || tipBelowFee }}
                style={{ height: 30, maxWidth: 88, flexShrink: 1 }}
                className={`flex-row items-center justify-center rounded-[12px] px-2.5 ${
                  insufficientBalance || tipBelowFee
                    ? "bg-theme-neutrals-700"
                    : "bg-white/10 border border-white/20"
                }`}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Icon name="Send" size={14} color={insufficientBalance || tipBelowFee ? "#666" : "#fff"} />
                    <Text className={`text-[11px] font-semibold ml-1 flex-shrink ${insufficientBalance || tipBelowFee ? "text-theme-neutrals-500" : "text-white"}`}>
                      {totalCost} <DhbCoin />
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={handleSend}
                disabled={!showSendButton || sending || enhancing}
                hitSlop={4}
                style={CONTROL_BOX}
                className="items-center justify-center"
                accessibilityRole="button"
                accessibilityLabel={t("dm.sendMessage")}
                accessibilityState={{ disabled: !showSendButton || sending || enhancing }}
                testID="dm-send"
              >
                {colourful && showSendButton && !sending ? (
                  <View pointerEvents="none" style={CF_SEND_KEY}><GradientFill colors={CF_ME} /></View>
                ) : null}
                {sending ? (
                  <ActivityIndicator size={18} color={ICON_ACTIVE} />
                ) : (
                  <View style={ICON_ABOVE}>
                    <Icon name={editingMessage ? "Check" : "Send"} size={colourful && showSendButton ? 18 : 22} color={showSendButton ? ICON_ACTIVE : ICON_OFF} />
                  </View>
                )}
              </TouchableOpacity>
            )}
          </View>
          </ColourfulComposerFrame>
        {/* Up whenever the other side spoke last and the composer is empty,
            beneath the tools row, and stands down while the keyboard owns
            focus. Whether
            there is anything to draft is a question the tray ANSWERS, with the
            orb still there to press, not one that decides whether it exists:
            gating the mount on that check is what made the feature vanish for
            the rest of every conversation. Stands down once there is typed
            text, and on send. */}
        {showTray && (
          <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)}>
            <SmartReplyTray
              status={smartReplies.status}
              suggestions={smartReplies.suggestions}
              error={smartReplies.error}
              onGenerate={() => smartReplies.generate()}
              onPick={handlePickSuggestion}
              onDismiss={handleDismissTray}
              dismissLabel={t("messages.turnOffSmartReplies", "Turn off suggested replies")}
            />
          </Animated.View>
        )}
        {/* Hangs under the box, not in it: the box and the lines are lifted
            over it the way they are over the keys. */}
        {tray.drawn ? (
          <View style={TRAY} onLayout={tray.onLayout} testID="dm-tray">
            <MessageSurface material={false} edge={false} />
            {trayOptions.map((o) => (
              <TouchableOpacity
                key={o.key}
                onPress={() => { haptic.tap(); tray.close(); o.onPress(); }}
                onLongPress={o.onLongPress}
                disabled={o.disabled || enhancing}
                activeOpacity={0.7}
                style={TRAY_CELL}
                accessibilityRole="button"
                accessibilityLabel={o.label}
                accessibilityState={{ disabled: !!o.disabled || enhancing }}
                testID={`dm-tray-${o.key}`}
              >
                <View style={[TRAY_TILE, o.disabled || enhancing ? { opacity: 0.4 } : null]}>
                  <Icon name={o.icon} size={23} color="#F4F4F5" />
                </View>
                <Text numberOfLines={2} className="text-white" style={[TRAY_LABEL, o.disabled || enhancing ? { opacity: 0.5 } : null]}>{o.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

      </View>

      {/* Each of these is built only once it has been opened: closed, they
          were drawn again on every key typed into the box above. */}
      {onCloseMediaReply && (
        <WhenOpened open={!!mediaReplyRequest}>
          {() => (
            <ChatAttachSheet
              visible={!!mediaReplyRequest}
              onClose={onCloseMediaReply}
              options={[
                {
                  key: "camera",
                  icon: "Camera",
                  label: t("dm.opened.camera", "Camera"),
                  onPress: () => { if (mediaReplyRequest) void handleCamera(mediaReplyRequest.onPicked); },
                },
                {
                  key: "gallery",
                  icon: "Image",
                  label: t("dm.opened.gallery", "Gallery"),
                  onPress: () => { if (mediaReplyRequest) void handlePickGallery(mediaReplyRequest.onPicked); },
                },
              ]}
            />
          )}
        </WhenOpened>
      )}
      <WhenOpened open={gifPickerVisible}>
        {() => (
          <GifPicker
            startOnStickers={startOnStickers}
            visible={gifPickerVisible}
            onPick={handleGifPicked}
            onClose={() => {
              setGifPickerVisible(false);
              keyboardSwap.restore();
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
    </>
  );
};

export default memo(ChatInputBarComponent);

/** The mic / camera button for notes: tap switches, hold records, slide up locks. */
const NoteButton: React.FC<{ gesture: NoteGesture; disabled?: boolean }> = ({ gesture, disabled }) => {
  const { t } = useTranslation();
  const handlers = useNoteHold(gesture, disabled);
  const video = gesture.mode === "video";
  return (
    <View
      {...handlers}
      hitSlop={8}
      accessible
      accessibilityRole="button"
      accessibilityLabel={video
        ? t("dm.videoNoteButton", { defaultValue: "Video note. Hold to record, tap for voice" })
        : t("dm.voiceNoteButton", { defaultValue: "Voice note. Hold to record, tap for video" })}
      accessibilityState={{ disabled: !!disabled }}
      style={{ opacity: disabled ? 0.35 : 1 }}
    >
      <View className="items-center justify-center" style={CONTROL_BOX}>
        <Icon name={video ? "Video" : "Mic"} size={22} color={ICON} />
      </View>
    </View>
  );
};
