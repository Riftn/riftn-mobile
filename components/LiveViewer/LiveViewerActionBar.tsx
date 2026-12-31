import { TOKEN_SPENDING_ENABLED, usePurchaseOfferVisible } from "../../config/storefront";
import { RIFT_TIP_PURCHASES_AVAILABLE } from "../../hooks/useRiftTipCredits";
import { useTranslation as _useCopy } from 'react-i18next';
import { useMentions } from "../../hooks/useMentions";
import { createChatRestorer } from "../../libs/chat-restore";
import MentionSuggestions from "../common/MentionSuggestions";
import { useDraftState } from '../../hooks/useDraftState';
/**
 * The live viewer's bottom bar: say something, or do something.
 *
 * One row — a capsule input that takes the width, then a circle per action —
 * instead of the two rows this used to be (a chat input bar, and under it a
 * separate strip of five emoji cells plus like and share). Two stacked rows of
 * controls ate a third of the picture, and the reactions were the only place
 * in the app where an emoji was a button.
 *
 * Hold the heart to open the reaction picker above the bar.
 *
 * Chrome comes from components/common/ViewerChrome: zinc-900 fills, white
 * icons, no hue. The like fills white when it is on, exactly as the shorts
 * action row does.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  View,
  Text,
  TextInput,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  type LayoutChangeEvent,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ZoomIn,
  ZoomOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useAppTheme } from "../../context/ThemeContext";
import { launchFlight } from "../../libs/liveChatFlight";
import { haptic } from "../../libs/haptics";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { HeartIcon } from "../ui/HeartIcon";
import { LIVE_REACTION_OPTIONS } from "../../libs/live-reaction-picker";
import type { ReactionType } from "../LiveProducer/ReactionOverlay";
import { formatCompactNumber } from "../../libs/numbers.util";
import { useComposerKeyboard } from "../../hooks/useComposerKeyboard";
import SmartImage from "../common/SmartImage";
import { pastedGif } from "../../libs/pasted-gif";
import GifPicker from "../DM/GifPicker";
import LiveChatEmojiButton from "../LiveChat/LiveChatEmojiButton";
import {
  ChromeFill,
  CHROME_GAP,
  CHROME_HIT_SLOP,
  CHROME_HAIRLINE,
  EDGE,
  TEXT_SHADOW,
} from "../common/ViewerChrome";

const CHAT_MAX_LENGTH = 500;

/** Fast enough for applause, slow enough that one press never sends two. */
const COOLDOWN_MS = 90;

/** The house ease: the box grows and the buttons fold on it (web uses the same). */
const EASE = Easing.bezier(0.25, 0.8, 0.25, 1);
const GROW_MS = 200;
/** Each round button's width, and the gap between them (styles.circle, styles.cluster). */
const CIRCLE_W = 44;
const CLUSTER_GAP = 8;
const FOLD_MS = 300;

/** The height of everything on the bottom row, and on the header above it. */
const BAR_SIZE = 44;

interface Props {
  viewportHeight: number;
  /** Chat */
  canSend: boolean;
  /** Why this viewer can't type here, when it isn't about being signed out. */
  blockedReason?: "banned" | "timedOut" | null;
  chatEnabled: boolean;
  isLive: boolean;
  isEnded: boolean;
  isScheduled: boolean;
  draftScope: string | null;
  onSendMessage: (content: string) => Promise<boolean>;
  onSendGif: (url: string) => void;
  /** Tells the room somebody is writing, or has stopped. */
  onTyping?: (typing: boolean) => void;
  /** The chat line a held Reply answers, shown over the box until sent or cleared. */
  replyingTo?: { id: string; name: string; content: string } | null;
  onCancelReply?: () => void;
  /** Your own line being edited: the box holds its words until saved or closed. */
  editing?: { id: string; content: string } | null;
  onSaveEdit?: (content: string) => Promise<boolean>;
  onCancelEdit?: () => void;
  /** Actions */
  onReact: (type: ReactionType) => void;
  postHeart: boolean;
  onLike: () => void;
  /** Takes the like (or held reaction) off. Only offered in the hold strip:
   *  a tap on the thumb always sends another. */
  onUnlike?: () => void;
  onShare: () => void;
  coStreamAction?: {
    label: string;
    icon: "Hand" | "X" | "Video";
    busy: boolean;
    onPress: () => void;
  } | null;
  onGiftPress: () => void;
  likeCount: number;
  isLiked: boolean;
  actionsDisabled: boolean;
  /** The creator's !commands, as tap buttons over the box when their chat bot is on. */
  commands?: string[];
}

const LiveViewerActionBar: React.FC<Props> = ({
  viewportHeight,
  canSend,
  blockedReason,
  chatEnabled,
  isLive,
  isEnded,
  isScheduled,
  draftScope,
  onSendMessage,
  onSendGif,
  onTyping,
  replyingTo,
  onCancelReply,
  editing = null,
  onSaveEdit,
  onCancelEdit,
  onReact,
  postHeart,
  onLike,
  onUnlike,
  onShare,
  coStreamAction,
  onGiftPress,
  likeCount,
  isLiked,
  actionsDisabled,
  commands,
}) => {
  // On iPhone tips go through Apple: tip credits, where the App Store build
  // has them (the same switch as posts and comments).
  const showPurchaseOffer = usePurchaseOfferVisible() || TOKEN_SPENDING_ENABLED || RIFT_TIP_PURCHASES_AVAILABLE;
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const [draft, setDraft] = useDraftState(draftScope, "");
  // Editing your own line (like a Requests comment): the box holds that line's
  // words under their own draft, so a half-typed new message is not lost.
  const [editText, setEditText] = useDraftState(editing && draftScope ? `${draftScope}:edit:${editing.id}` : null, editing?.content ?? "");
  const message = editing ? editText : draft;
  const setMessage = (editing ? setEditText : setDraft) as typeof setDraft;
  // @tagging: typing @ offers people, picking one fills in "@username ".
  const mentions = useMentions(message, setMessage as (t: string) => void, undefined, false);
  const savingEdit = useRef(false);
  // Held only until the box has emptied, so a double tap is one line. Waiting
  // for the server instead froze Send for as long as the last line took.
  const handedOver = useRef(false);
  useEffect(() => { handedOver.current = false; }, [message]);
  const restore = useRef(createChatRestorer()).current;
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [gifPickerVisible, setGifPickerVisible] = useState(false);
  // A pasted GIF, shown inside the box until it is sent.
  const [gifUrl, setGifUrl] = useState<string | null>(null);
  // While the box is focused the row stays in its typing layout, so the
  // first letter (and deleting the last one) no longer swaps the buttons in
  // and out and makes the box jump under your thumb.
  const [focused, setFocused] = useState(false);
  const lastTapRef = useRef(0);
  const composerKeyboard = useComposerKeyboard(viewportHeight);
  const inputRef = useRef<TextInput>(null);
  const reduceMotion = useReducedMotion();
  const { skin, accent } = useAppTheme();
  // The send key: the theme's own colour on the deep themes, else white with
  // dark ink (this row always sits on the picture).
  const keyFill = skin ? `rgb(${accent[0]},${accent[1]},${accent[2]})` : "#fff";
  const keyInk = skin ? "#fff" : "#0b0b0c";
  // Reply puts the caret straight in the box, keyboard up.
  const replyId = replyingTo?.id;
  useEffect(() => {
    if (!replyId) return;
    const id = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(id);
  }, [replyId]);
  // Edit does the same, with the line's words already in the box.
  const editId = editing?.id;
  useEffect(() => {
    if (!editId) return;
    setEditText.initialize(editing?.content ?? "");
    const id = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  const inputDisabled = !canSend || !chatEnabled || isScheduled;

  const placeholderText = isEnded
    ? _copy("copy.a5813ef6159a", { defaultValue: "Stream ended" })
    : isScheduled
      ? _copy("copy.e8df30b3017f", { defaultValue: "Chat will open when live" })
      : !isLive
        ? _copy("copy.489ef3352bdf", { defaultValue: "Waiting for stream…" })
        : !chatEnabled
          ? _copy("copy.7acfdcb49adf", { defaultValue: "Chat is disabled" })
          : blockedReason === "banned"
            ? t("liveViewer.bannedHere", { defaultValue: "You are banned from chatting in this live stream" })
            : blockedReason === "timedOut"
              ? t("liveViewer.timedOutHere", { defaultValue: "You are timed out from this chat for now" })
              : !canSend
                ? _copy("copy.048ff525a56b", { defaultValue: "Sign in to chat" })
                : t("liveViewer.saySomething", { defaultValue: "Say something…" });

  const writing = !editing && !!message.trim();
  useEffect(() => { if (!writing) onTyping?.(false); }, [writing, onTyping]);

  const handleSend = useCallback(async () => {
    if (gifUrl && !editing) {
      if (inputDisabled) return;
      // A GIF has no caption: whatever is typed stays in the box.
      setGifUrl(null);
      onSendGif(gifUrl);
      return;
    }
    const content = message.trim();
    if (!content || inputDisabled) return;
    if (editing) {
      if (savingEdit.current) return;
      if (content === editing.content.trim()) { setEditText.clear(); onCancelEdit?.(); return; }
      savingEdit.current = true;
      // The words stay in the box until the edit is confirmed.
      let ok = false;
      try { ok = !!(await onSaveEdit?.(content)); } catch { ok = false; } finally { savingEdit.current = false; }
      if (!ok || !setEditText.complete(message, "")) return;
      mentions.reset();
      onCancelEdit?.();
      return;
    }
    if (handedOver.current) return;
    handedOver.current = true;
    // Empty the box as the line goes out; waiting for the server's echo left
    // the sent words in it for the whole round trip. A failed send puts them
    // back unless something new has been typed since.
    const sent = message;
    // Your words leave the box and fly into their line (LiveChatFlyer).
    if (!reduceMotion) {
      inputRef.current?.measureInWindow((x, y) => launchFlight(content, { x: x + 2, y: y + 4 }));
    }
    setMessage("");
    mentions.reset();
    const delivered = await onSendMessage(content).catch(() => false);
    if (!delivered) setMessage((current) => restore(current, sent));
  }, [message, gifUrl, onSendGif, inputDisabled, onSendMessage, setMessage, mentions, editing, onSaveEdit, onCancelEdit, setEditText, reduceMotion, restore]);

  const handleReact = useCallback(
    (type: ReactionType) => {
      const now = Date.now();
      if (now - lastTapRef.current < COOLDOWN_MS) return;
      lastTapRef.current = now;
      // The strip stays up, so each tap is another one, like the thumb.
      // A tap anywhere else closes it.
      haptic.tap();
      onReact(type);
    },
    [onReact]
  );

  const openReactions = useCallback(() => setReactionsOpen(true), []);
  const closeReactions = useCallback(() => setReactionsOpen(false), []);

  const canSubmit = (!!message.trim() || (!!gifUrl && !editing)) && !inputDisabled;
  // Only focus counts: a saved draft used to keep the buttons folded away
  // after the keyboard went, with no way to get them back.
  const typing = focused && !inputDisabled;
  // Android keeps the box focused when the keyboard is closed with Back, so
  // the buttons stayed hidden. Closing the keyboard puts the box down.
  useEffect(() => {
    if (!focused) return;
    const sub = Keyboard.addListener("keyboardDidHide", () => inputRef.current?.blur());
    return () => sub.remove();
  }, [focused]);

  // While typing the whole row is the box: the buttons fold into its end
  // (width to nothing, sliding and shrinking toward the box) and unfold
  // when the keyboard goes down and the box is empty.
  // The buttons' full width comes from how many there are, never from a
  // measure: a measure taken mid-fold read the clipped width and kept them
  // hidden after the keyboard went down.
  const buttonCount = 2 + (isLive && showPurchaseOffer ? 1 : 0)
    + (coStreamAction ? 1 : 0);
  const fullWidth = buttonCount * CIRCLE_W + (buttonCount - 1) * CLUSTER_GAP;
  const fold = useSharedValue(0);
  const clusterW = useSharedValue(fullWidth);
  useEffect(() => { clusterW.value = fullWidth; }, [fullWidth, clusterW]);
  useEffect(() => {
    fold.value = reduceMotion ? (typing ? 1 : 0) : withTiming(typing ? 1 : 0, { duration: FOLD_MS, easing: EASE });
  }, [typing, fold, reduceMotion]);
  const clusterStyle = useAnimatedStyle(() => ({ width: clusterW.value * (1 - fold.value), marginLeft: -CLUSTER_GAP * fold.value }));
  const clusterInnerStyle = useAnimatedStyle(() => ({
    opacity: 1 - fold.value,
    transform: [{ translateX: -28 * fold.value }, { scale: 1 - 0.4 * fold.value }],
  }));

  // The box grows with its words (up to four lines) instead of snapping a
  // line at a time: its height eases to whatever its contents measure.
  const boxH = useSharedValue(BAR_SIZE);
  const boxMeasured = useRef(false);
  const onBoxContentLayout = useCallback((e: LayoutChangeEvent) => {
    const next = Math.max(BAR_SIZE, Math.ceil(e.nativeEvent.layout.height));
    if (!boxMeasured.current || reduceMotion) { boxMeasured.current = true; boxH.value = next; return; }
    boxH.value = withTiming(next, { duration: GROW_MS, easing: EASE });
  }, [boxH, reduceMotion]);
  const boxStyle = useAnimatedStyle(() => ({ height: boxH.value }));
  const likePop = useSharedValue(1);
  const likePopStyle = useAnimatedStyle(() => ({ transform: [{ scale: likePop.value }] }));
  const handleLikePress = useCallback(() => {
    if (!reduceMotion) {
      // Restarts from wherever the last pop is, so rapid taps read as a
      // beat rather than a stutter back to rest each time.
      likePop.value = withSequence(
        withTiming(1.22, { duration: 80, easing: Easing.out(Easing.quad) }),
        withSpring(1, { damping: 12, stiffness: 320, mass: 0.6 }),
      );
    }
    haptic.tap();
    onLike();
  }, [onLike, reduceMotion, likePop]);
  const quote = editing && !inputDisabled
    ? { icon: "Pencil" as const, title: t("liveChat.editingMessage"), body: editing.content, close: () => { setEditText.clear(); onCancelEdit?.(); } }
    : replyingTo && !inputDisabled
      ? { icon: "Reply" as const, title: `${t("dm.replyingTo")} ${replyingTo.name}`, body: replyingTo.content, close: () => onCancelReply?.() }
      : null;

  return (
    <View ref={composerKeyboard.ref} collapsable={false} onLayout={composerKeyboard.onLayout}
      style={{ marginBottom: composerKeyboard.lift }} pointerEvents="box-none">
      {reactionsOpen && isLive ? (
        /* A tap anywhere else closes the strip, like the keyboard. It sits
           first so the strip and the bar draw over it; it reaches up over
           the whole player (overflow is visible, so it still takes touches). */
        <Pressable
          testID="live-reactions-dismiss"
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={closeReactions}
          style={{ position: "absolute", left: -2000, right: -2000, bottom: -400, top: -Math.max(viewportHeight, 2000) }}
        />
      ) : null}
      {reactionsOpen && isLive ? (
        <Pressable style={styles.reactionStrip} onPress={closeReactions}>
          <ChromeFill glass />
          {LIVE_REACTION_OPTIONS.map((opt) => (
            <Pressable
              key={opt.type}
              onPress={() => handleReact(opt.type)}
              disabled={actionsDisabled}
              accessibilityRole="button"
              /* The glyph is the label: a screen reader announces an emoji by its
                 own name, in the reader's language, which no key of ours would. */
              accessibilityLabel={opt.emoji}
              style={[styles.reactionCell, actionsDisabled ? styles.dim : null]}
            >
              <Text style={styles.glyph}>{opt.emoji}</Text>
            </Pressable>
          ))}
          {isLiked && onUnlike ? (
            <>
              <View style={styles.stripDivider} />
              <Pressable
                testID="live-reactions-unlike"
                onPress={() => { haptic.select(); setReactionsOpen(false); onUnlike(); }}
                disabled={actionsDisabled}
                accessibilityRole="button"
                accessibilityLabel={_copy("copy.eaa881c359cf", { defaultValue: "Unlike" })}
                style={[styles.unlikeCell, actionsDisabled ? styles.dim : null]}
              >
                <Icon name="X" size={14} color="#fff" strokeWidth={2} />
                <Text style={styles.unlikeText}>{_copy("copy.eaa881c359cf", { defaultValue: "Unlike" })}</Text>
              </Pressable>
            </>
          ) : null}
        </Pressable>
      ) : null}

      {!inputDisabled ? (
        <View style={styles.mentionWrap}>
          <MentionSuggestions
            visible={mentions.showSuggestions}
            suggestions={mentions.suggestions}
            onSelect={mentions.selectMention}
            loading={mentions.loading}
          />
        </View>
      ) : null}

      {commands && commands.length > 0 && !inputDisabled && !editing && !typing ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          accessibilityLabel={t("liveStudio.bot.commandsLabel")}
          style={styles.commandStrip}
          contentContainerStyle={styles.commandStripContent}
        >
          {commands.map((command) => (
            <Pressable
              key={command}
              onPress={() => void onSendMessage(command)}
              accessibilityRole="button"
              accessibilityLabel={command}
              style={styles.commandChip}
            >
              <ChromeFill glass />
              <Text style={styles.commandText}>{command}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <View style={styles.row} pointerEvents="box-none">
        <Animated.View style={[styles.inputWrap, boxStyle]}>
          <ChromeFill glass />
          {/* Drawn from the bottom and free to take its own height; the box
              around it eases to that height, so it rises rather than jumps. */}
          <View style={styles.boxContent} onLayout={onBoxContentLayout}>
            {quote ? (
              /* What you're answering (or fixing) sits inside the box, above
                 your words, and goes with them when they're sent. */
              <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(180)}
                exiting={reduceMotion ? undefined : FadeOut.duration(120)} style={styles.quote}>
                <Icon name={quote.icon} size={13} color="rgba(255,255,255,0.75)" strokeWidth={1.8} />
                <Text numberOfLines={1} style={styles.quoteText}>
                  <Text style={{ fontWeight: "700" }}>{quote.title}</Text>
                  {quote.body ? `  ${quote.body}` : ""}
                </Text>
                <Pressable onPress={quote.close} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("common.close")}>
                  <Icon name="X" size={15} color="rgba(255,255,255,0.75)" />
                </Pressable>
              </Animated.View>
            ) : null}
            {gifUrl && !editing ? (
              <View style={styles.gifPreview}>
                <SmartImage source={{ uri: gifUrl }} recyclingKey={gifUrl} style={styles.gifPreviewImage} contentFit="contain" />
                <Pressable onPress={() => setGifUrl(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("liveChat.removeAttachment")}>
                  <Icon name="X" size={15} color="rgba(255,255,255,0.75)" />
                </Pressable>
              </View>
            ) : null}
            <View style={styles.inputLine}>
              <TextInput
                ref={inputRef}
                value={message}
                onChangeText={(next) => {
                  const gif = editing ? null : pastedGif(message, next);
                  if (gif) setGifUrl(gif);
                  else mentions.handleChangeText(next);
                  if (!editing && !gif && next.trim()) onTyping?.(true);
                }}
                onSelectionChange={mentions.handleSelectionChange}
                placeholder={placeholderText}
                placeholderTextColor="rgba(255,255,255,0.45)"
                // Put down, a draft shows one line so the buttons fit beside it.
                style={[styles.input, !focused && styles.inputResting]}
                editable={!inputDisabled}
                maxLength={CHAT_MAX_LENGTH}
                // Grows to four lines so the whole message stays readable; a
                // one-line box scrolled the start of anything longer out of view.
                multiline
                submitBehavior="submit"
                returnKeyType="send"
                onSubmitEditing={handleSend}
                onFocus={() => { setFocused(true); setReactionsOpen(false); }}
                onBlur={() => setFocused(false)}
              />
              {typing && isLive && !inputDisabled ? (
                <Pressable onPress={() => setGifPickerVisible(true)} hitSlop={6}
                  accessibilityRole="button" accessibilityLabel={t("comments.addGif")} style={{ height: 27, justifyContent: "center" }}>
                  <Text style={styles.gifLabel}>GIF</Text>
                </Pressable>
              ) : null}
              {isLive && !inputDisabled ? (
                <LiveChatEmojiButton
                  inputRef={inputRef}
                  onSelect={(emoji) => {
                    setMessage((draft) => draft.length + emoji.length <= CHAT_MAX_LENGTH ? draft + emoji : draft);
                    mentions.reset();
                  }}
                />
              ) : null}
              {typing || canSubmit ? (
                /* The send key comes in where the buttons fold away. */
                <Animated.View
                  entering={reduceMotion ? undefined : ZoomIn.duration(200).easing(EASE)}
                  exiting={reduceMotion ? undefined : ZoomOut.duration(150)}
                >
                  <Pressable
                    onPress={handleSend}
                    disabled={!canSubmit}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t("tip.send", { defaultValue: "Send" })}
                    style={[styles.sendButton, { backgroundColor: keyFill }, canSubmit ? null : styles.keyOff]}
                  >
                    <Icon name={editing ? "Check" : "ArrowUp"} size={17} color={keyInk} strokeWidth={2.2} />
                  </Pressable>
                </Animated.View>
              ) : null}
            </View>
          </View>
        </Animated.View>

        {/* While you type the buttons fold into the
            box's end (one smooth motion, never a swap), and come back out
            when the keyboard goes down with the box empty. */}
        <Animated.View style={[styles.clusterClip, clusterStyle]} pointerEvents={typing ? "none" : "box-none"}
          accessibilityElementsHidden={typing} importantForAccessibility={typing ? "no-hide-descendants" : "auto"}>
        <Animated.View style={[styles.cluster, clusterInnerStyle]} pointerEvents="box-none">
          <View style={styles.touchFloor} collapsable={false} />
          {coStreamAction && (
            <Pressable
              onPress={coStreamAction.onPress}
              disabled={coStreamAction.busy}
              hitSlop={CHROME_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={coStreamAction.label}
              accessibilityState={{ busy: coStreamAction.busy, disabled: coStreamAction.busy }}
              style={styles.circle}
            >
              <View style={styles.circleFill} pointerEvents="none" />
              {coStreamAction.busy ? <ActivityIndicator size="small" color="#fff" />
                : <Icon name={coStreamAction.icon} size={19} color="#fff" strokeWidth={1.8} />}
            </Pressable>
          )}
          {isLive && showPurchaseOffer ? (
            <Pressable
              onPress={onGiftPress}
              hitSlop={CHROME_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={t("postOptions.sendTip", { defaultValue: "Send tip" })}
              style={styles.circle}
            >
              <View style={styles.circleFill} pointerEvents="none" />
              <Icon name="Gem" size={20} color="#fff" strokeWidth={1.8} />
            </Pressable>
          ) : null}

          <Pressable
            onPress={onShare}
            hitSlop={CHROME_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={t("postOptions.share", { defaultValue: "Share" })}
            style={styles.circle}
          >
            <View style={styles.circleFill} pointerEvents="none" />
            <Icon name="Share2" size={19} color="#fff" strokeWidth={1.8} />
          </Pressable>

          <Pressable
            onPress={handleLikePress}
            onLongPress={isLive ? () => { haptic.press(); openReactions(); } : undefined}
            delayLongPress={400}
            hitSlop={CHROME_HIT_SLOP}
            accessibilityRole="button"
            /* A tap always sends another like; hold for the strip (and Unlike). */
            accessibilityLabel={postHeart ? t("reactionInfo.labels.love", { defaultValue: "Love" }) : _copy("copy.64f915cb8bfc", { defaultValue: "Like" })}
            accessibilityHint={isLive ? t("liveViewer.likeHint", { defaultValue: "Hold for more reactions" }) : undefined}
            accessibilityState={{ selected: isLiked }}
            style={styles.circle}
          >
            <View style={styles.circleFill} pointerEvents="none" />
            {/* Every tap is a like that floats up; the heart stays filled
                once yours is in, so it never reads as not liked. */}
            <Animated.View style={likePopStyle}>
              {postHeart ? <HeartIcon liked={isLiked} size={19} color="#fff" /> : <Icon name="ThumbsUp" size={19} color="#fff" strokeWidth={1.8} fill={isLiked ? "#fff" : "none"} />}
            </Animated.View>
            {/* No tally. The icon is the control, and a number hung off
                each of three buttons is three more figures on somebody
                else's broadcast — the counts live on the post. */}
          </Pressable>
        </Animated.View>
        </Animated.View>
      </View>
      <GifPicker visible={gifPickerVisible} onClose={() => setGifPickerVisible(false)}
        onPick={(url) => { setGifPickerVisible(false); onSendGif(url); }} />
    </View>
  );
};


const styles = StyleSheet.create({
  mentionWrap: { marginHorizontal: 10, marginBottom: 6 },
  commandStrip: { flexGrow: 0, marginBottom: 8 },
  commandStripContent: { paddingHorizontal: EDGE, gap: 6 },
  commandChip: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: CHROME_HAIRLINE,
    overflow: "hidden",
    justifyContent: "center",
  },
  commandText: { color: "#fff", fontSize: 12, fontWeight: "600", ...TEXT_SHADOW },
  row: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: EDGE,
    gap: 8,
  },
  /** Clips the buttons as they fold; its width eases to nothing while typing. */
  clusterClip: {
    flexDirection: "row",
    height: BAR_SIZE,
    overflow: "hidden",
  },
  cluster: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: CLUSTER_GAP,
  },
  /**
   * On Android a press on these see-through keys also reached the picture
   * behind them, so holding the heart opened the picture's options instead of
   * the reactions. Only a view with a fill stops a press there, so this one
   * has the faintest fill there is.
   */
  touchFloor: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.01)" },
  /**
   * 48 with a hairline, matching the buttons beside it and the header
   * above it. This row sits on the picture rather than on the bottom
   * scrim, so unlike the header's chrome it carries its own contrast —
   * the same black/40 and white/15 the web viewer gives the composer.
   */
  inputWrap: {
    flex: 1,
    borderWidth: 1,
    borderColor: CHROME_HAIRLINE,
    borderRadius: 12,
    backgroundColor: "rgba(15,15,18,0.7)",
    overflow: "hidden",
  },
  /** Bottom-anchored, so the box rises from the row as it grows. One line
   *  (27) sits in the middle of the 42 inside the hairline. */
  boxContent: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 7.5,
    paddingBottom: 7.5,
    paddingLeft: 12,
    paddingRight: 7,
  },
  inputLine: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 6,
  },
  quote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingRight: 6,
    marginBottom: 6,
  },
  gifPreview: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 8 },
  gifPreviewImage: { width: 96, height: 68, borderRadius: 8 },
  quoteText: { flex: 1, color: "rgba(255,255,255,0.8)", fontSize: 12, ...TEXT_SHADOW },
  input: {
    flex: 1,
    color: "#fff",
    fontSize: 15,
    lineHeight: 19,
    // Explicit top/bottom (iOS multiline ignores paddingVertical and adds its
    // own top inset) and no Android font padding, so the words and the
    // placeholder sit in the middle of the box.
    paddingTop: 4,
    paddingBottom: 4,
    includeFontPadding: false,
    maxHeight: 19 * 4 + 8,
    textAlignVertical: "center",
  },
  /** Centred on the last line (27): 32 inside the box's 42 leaves 5 a side,
   *  and the negative margins keep it from making a one-line box taller. */
  sendButton: {
    width: 32,
    height: 32,
    marginVertical: -2.5,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  keyOff: { opacity: 0.4 },
  inputResting: { maxHeight: 19 + 8 },
  // Owner 12-18: the live row's buttons are 44 round dark keys with a
  // hairline, matching the message box beside them (the flowing chat look).
  circle: {
    width: CIRCLE_W,
    height: BAR_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  // The fill sits on an inner view: Pressable fills get repainted by the
  // control tone pass (libs/jsx/controls.js).
  circleFill: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    borderRadius: BAR_SIZE / 2,
    borderWidth: 1,
    borderColor: CHROME_HAIRLINE,
    backgroundColor: "rgba(15,15,18,0.7)",
  },
  gifLabel: { color: "#fff", fontSize: 12, fontWeight: "800" },
  /**
   * The count rides the circle rather than sitting under it, so the row keeps
   * one height whether or not a stream has any likes yet.
   */
  reactionStrip: {
    alignSelf: "flex-end",
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "center",
    width: 6 * BAR_SIZE + 10, // six cells plus padding and border
    maxWidth: "95%",
    borderWidth: 1,
    borderColor: CHROME_HAIRLINE,
    borderRadius: BAR_SIZE / 2,
    marginRight: EDGE,
    marginBottom: 8,
    paddingHorizontal: 4,
    overflow: "hidden",
  },
  stripDivider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
    marginHorizontal: 4,
    backgroundColor: "rgba(255,255,255,0.25)",
  },
  unlikeCell: {
    height: BAR_SIZE,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
  },
  unlikeText: { color: "#fff", fontSize: 12, fontWeight: "700", ...TEXT_SHADOW },
  reactionCell: {
    width: BAR_SIZE,
    height: BAR_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  dim: {
    opacity: 0.35,
  },
  glyph: {
    fontSize: 20,
    lineHeight: 26,
    textAlign: "center",
  },
});

const MemoActionBar = memo(LiveViewerActionBar);

/**
 * The player re-renders on every chat line and like. From it the two cancel
 * handlers arrive as new functions each time, the co-stream button as a new
 * object, and the like tally (which this bar no longer draws) moves with every
 * like, so the whole bar, text box included, was redrawn along with the chat.
 * Each is held steady here and changes only when what it shows does; the
 * handlers always call the newest function they were given.
 */
const LiveViewerActionBarShell: React.FC<Props> = (props) => {
  const { onCancelReply, onCancelEdit, coStreamAction } = props;
  const latest = useRef({ onCancelReply, onCancelEdit, coStreamPress: coStreamAction?.onPress });
  latest.current = { onCancelReply, onCancelEdit, coStreamPress: coStreamAction?.onPress };
  const cancelReply = useCallback(() => latest.current.onCancelReply?.(), []);
  const cancelEdit = useCallback(() => latest.current.onCancelEdit?.(), []);
  const coStreamPress = useCallback(() => latest.current.coStreamPress?.(), []);
  const hasCoStream = !!coStreamAction;
  const coStreamLabel = coStreamAction?.label;
  const coStreamIcon = coStreamAction?.icon;
  const coStreamBusy = !!coStreamAction?.busy;
  const steadyCoStream = useMemo(
    () =>
      hasCoStream && coStreamLabel != null && coStreamIcon
        ? { label: coStreamLabel, icon: coStreamIcon, busy: coStreamBusy, onPress: coStreamPress }
        : null,
    [hasCoStream, coStreamLabel, coStreamIcon, coStreamBusy, coStreamPress],
  );
  return (
    <MemoActionBar
      {...props}
      onCancelReply={onCancelReply ? cancelReply : undefined}
      onCancelEdit={onCancelEdit ? cancelEdit : undefined}
      coStreamAction={steadyCoStream}
      likeCount={0}
    />
  );
};

export default LiveViewerActionBarShell;
