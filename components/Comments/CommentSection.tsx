import { updateCommentCount } from '../../libs/comment-count-store';
import { deliverReply, replyIdOf } from '../../libs/reply-delivery';
import { useDraftState } from '../../hooks/useDraftState';
import { usePerfProbe } from '../../libs/perfTrace';
import React, { memo, useCallback, useEffect, useMemo, useState, useRef } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  Keyboard,
  Platform,
  StyleSheet,
  ScrollView,
  Alert,
} from "react-native";
import { FlatList } from "react-native-gesture-handler";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import Icon from "../ui/Icon";
import { COMPOSER } from "./composerLayout";
import { useGrowingTextInput } from "../../hooks/useGrowingTextInput";
import { useKeyboardSwap } from "../../hooks/useKeyboardSwap";
import { isContentModerator } from "../../libs/content-moderator";
import CommentItem from "./CommentItem";
import type { TranslateToggle } from "../ui/TranslateButton";
import CommentMenuHost, { useCommentMenu } from "./CommentMenuHost";
import CommentLikersSheet from "./CommentLikersSheet";
import { useHoldLift } from "../ui/HoldSheet";
import Animated, { FadeIn, FadeOut, LinearTransition, type SharedValue } from "react-native-reanimated";
import CommentMediaPreview from "./CommentMediaPreview";
import type { MediaAttachment } from "./CommentMediaPreview";
import {
  commentDraftKey,
  loadCommentDraft,
  saveCommentDraft,
  clearCommentDraft,
  type CommentDraft,
} from "../../libs/comment-draft-cache";
import { useVoiceRecorder, VoiceNoteRecordingOverlay } from "./VoiceNoteRecorder";
import type { VoiceNoteResult } from "./VoiceNoteRecorder";
import { useVoiceReplyLimit } from "../../hooks/useVoiceReplyLimit";
import { useKeepScreenOn } from "../../libs/keepAwake";
import { gifAttachment } from "../../libs/gif-attachment";
import { pastedGif } from "../../libs/pasted-gif";
import GifPicker from "../DM/GifPicker";
import WhenOpened from "../ui/WhenOpened";
import EmojiSheet from "../Upload/EmojiSheet";
import GlassTipSheet from "../Tip/GlassTipSheet";
import ReportModal from "../common/ReportModal";
import Avatar from "../common/Avatar";
import { PostActivityLine } from "./PostActivityLine";
import { getPostActivity, type PostActivityLine as PostActivityLineData } from "../../services/post-activity.service";
import { useTranslation } from "react-i18next";
import MentionSuggestions from "../common/MentionSuggestions";
import { useUser, useAuthActions } from "../../context/AuthContext";
import { useKidsMode } from "../../hooks/useKidsMode";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useAppTheme } from "../../context/ThemeContext";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MINIMAL_TAB_LINE } from "../../theme/minimal";
import { SheetFrost } from "../theme/CardFrost";
import { PAGE_LEAD } from "../../libs/pageLead";
import { useAskAhead } from "../../hooks/useAskAhead";

// Minimal composer field and chips: an outline says "control", no fill.
const MINIMAL_INPUT_LINE = "rgba(255,255,255,0.10)";
import {
  getCommentsForToken,
  getCommentReplies,
  postComment,
  likeComment,
  dislikeComment,
  reactComment,
  editComment,
  deleteComment,
  modDeleteComment,
  pinComment,
  hideReply,
  postImageComment,
  postGifComment,
  postAudioComment,
  postMediaComment,
  recordCommentViews,
  Comment,
} from "../../services/nft.service";
import { getAvatarUrl, toastError, toastInfo, toastSuccess } from "../../libs";
import { selfBadgeFields } from "../../libs/misc";
import { getFileName, guessMime } from "../../libs/assets.util";
import AttachRow from "./AttachRow";
import ListFade, { fadeEdge } from "../ui/ListFade";
import { useCommentAttachPicker } from "./useCommentAttachPicker";
import { useComposerKeyboard, useSelfLiftingComposer } from "../../hooks/useComposerKeyboard";
import { useMentions } from "../../hooks/useMentions";
import { useComposeTranslate } from "../../hooks/useComposeTranslate";
import LanguageSelectModal from "../Settings/LanguageSelectModal";
import { useAssistantPendingReply } from "../../hooks/useAssistantPendingReply";
import { mentionsAssistant } from "../../libs/assistant";
import { aiConsentDeclinedMessage, ensureAiConsent, hasAiConsent } from "../../libs/ai-consent";
import { collapsedReplyIds } from "../../libs/comment-preview";
import { authorThreadFirst, isAuthorThreadRoot } from "../../libs/author-thread";
import { commentMatches, orderThreads, type CommentSort } from "../../libs/comment-order";
import { useCommentTipTotals } from "../../hooks/useCommentTipTotals";
import { useBookBoost, useSuperpowers } from "../../hooks/useSuperpowers";
import { getNFT, getTipWall } from "../../services/nft.service";
import TipWall from "./TipWall";
import { subscribeTipMessageSent } from "../../libs/tip-events";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { takeWarmRequest, warmRequest } from "../../libs/navPrefetch";
import type { PostCreator } from "../../libs/impersonation";
import type { PostReaction } from "../../libs/reactions";
import { useBannedAccount } from "../../hooks/useBannedAccount";
import { BannedAccountNotice } from "../common/BannedAccountNotice";
import { usePostDiscussionSettings, useCommonGroundCompletion } from "../../hooks/usePostDiscussionSettings";
import { useConversationCoach, COACH_MIN_CHARS } from "../../hooks/useConversationCoach";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import CoachSuggestions from "./CoachSuggestions";
import { AI_STYLE_OPTIONS } from "../../config/ai-styles.constants";
import { enhanceText } from "../../services/ai.service";
import CommonGroundSheet from "./CommonGroundSheet";
import KeywordFilterGate from "../Home/KeywordFilterGate";
import { isAuthorBlocked, useBlockedAuthorsVersion } from "../../libs/blocked-authors";
import { focusWithKeys } from "../../libs/focusWithKeys";
import { commentTime } from "../../libs/video-comment-time";
import { formatVideoTime, useVideoTimeTag } from "../../libs/videoTimeTag";
import { dropReplyMention, replyIsEmpty } from "../../libs/reply-mention";
import { wallRows } from "../common/RowWall";

// Extended comment type for flat list with reply info
const EMPTY_TIP_WALL: Comment[] = [];

interface FlatComment extends Comment {
  isReply?: boolean;
  /** Nesting depth: 0 = top-level, 1 = direct reply, 2 = reply-to-reply, etc. */
  depth: number;
  /** ID of the root top-level comment this reply belongs to (set for all replies) */
  rootParentId?: number;
  /** The temporary id a sent comment started on, so its row stays mounted (and keeps its landing) when the real id arrives. */
  rowKey?: number;
}

/** A comment, or a line of post activity between the threads. */
type CommentRow = FlatComment | { activity: PostActivityLineData };

/** `replyTo` and `edit` aim the box at a comment, `time` opens it on a moment of the video; `{}` only brings the box up. */
export interface CommentStart {
  replyTo?: Comment;
  edit?: Comment;
  time?: number;
}

interface CommentSectionProps {
  /** The split-view parent already sizes this area above the keyboard. */
  keyboardHandled?: boolean;
  /** The room the sheet itself keeps for the keyboard: the composer stays at its foot. */
  keys?: SharedValue<number>;
  tokenId: number | string;
  onClose?: () => void;
  highlightCommentId?: number | string;
  /** What the sheet was opened to write; read once. */
  start?: CommentStart;
  sort?: CommentSort;
  /** Words to look for, from the sheet's own search box. */
  query?: string;
  contentType?: "video" | "feed";
  /** Creator turned replies off. Replaces the composer with a notice and leaves
   *  the list alone — disabling hides no history, the server simply refuses new
   *  comments (requestCommentFunc), so this is presentation not enforcement. */
  commentsDisabled?: boolean;
  /** Who may reply, when replies are on; said above the composer. */
  replyPolicy?: "public" | "followers" | "following" | "mentioned";
  /**
   * The post is published for children, so its thread is a Kids Mode room:
   * only a Kids Mode session may write in it. Presentation only — the server
   * refuses the write either way (KidsCommentGuard), and the list is filtered
   * server-side too, so an adult reading here sees the thread as it stands.
   */
  forKids?: boolean;
  /** The post creator, for the Creator / Not-the-creator chips on comments. */
  postCreator?: PostCreator | null;
  /**
   * Fires whenever the composer goes from empty to holding something unsent,
   * and back. The host sheet uses it to refuse to close mid-sentence.
   * Must be stable; it is an effect dependency.
   */
  onDirtyChange?: (dirty: boolean) => void;
  /** Composer hint for a new top-level comment; Shorts says "Say something...". */
  placeholder?: string;
}

/**
 * Rebuild the "Replying to @x" target from a stored draft.
 *
 * A stub: the id is what the server needs and the username is all the chip
 * shows. Depth and rootParentId are missing, so an optimistic reply would be
 * placed as if the target were top-level — the effect below swaps this for the
 * real comment as soon as the thread loads, which is well before anyone can
 * finish typing.
 */
function draftReplyTarget(draft: CommentDraft | null): Comment | null {
  if (draft?.parentId == null) return null;
  return {
    id: draft.parentId,
    content: "",
    createdAt: new Date(draft.updatedAt).toISOString(),
    likeCount: 0,
    user: { username: draft.parentUsername },
  } as Comment;
}

const PAGE_SIZE = 50;
/** Comments still to be drawn when the next page is asked for. */
const COMMENTS_AHEAD = 24;

const firstPageWarmKey = (tokenId: number | string, address?: string) =>
  `comments:${tokenId}:${address ?? ""}`;

/**
 * Start a thread's reads on press-in, ahead of the sheet mounting. The first
 * page goes through a one-use warm request (see libs/navPrefetch) that the
 * initial load below joins; the post read is the same cached query this
 * component opens with.
 */
export function warmCommentThread(
  queryClient: QueryClient,
  tokenId: number | string,
  address?: string,
): void {
  warmRequest(firstPageWarmKey(tokenId, address), () =>
    getCommentsForToken(tokenId, { page: 0, limit: PAGE_SIZE, address }),
  );
  queryClient
    .prefetchQuery({
      queryKey: ["boosted-post", String(tokenId)],
      queryFn: () => getNFT(tokenId),
      staleTime: 5 * 60 * 1000,
      retry: false,
    })
    .catch(() => {});
}

/** The sheet's own slide up (CommentBottomSheet) and a frame. */
const START_AFTER_SLIDE_MS = 320;
/** Pages read on their own so that a search or another order covers the thread. */
const MOST_PAGES_FOR_ORDER = 10;

/** How many replies a thread shows before it needs a tap to open up. */
const REPLIES_SHOWN_COLLAPSED = 1;

// Tools inside the comment box: no tile of their own, the box is the surface.
// Only Send is filled, so it reads as the one action.
const bareTool = { width: 36, height: 36, borderRadius: 10, alignItems: "center" as const, justifyContent: "center" as const };
// The list fades out above the typing box.
const LIST_FADE = 20;
const LIST_EDGE = fadeEdge(LIST_FADE);
// The box and its tool row ease to each new height as lines are added.
const COMPOSER_GROW = LinearTransition.duration(160);

// Avatar column: 32px wide, so its centre — and the thread line — sits at 16.
const threadLineStyles = StyleSheet.create({
  above: { position: "absolute", left: 16, top: 0, height: 26, width: 1, backgroundColor: "rgba(255,255,255,0.2)" },
  below: { position: "absolute", left: 16, top: 26, bottom: 0, width: 1, backgroundColor: "rgba(255,255,255,0.2)" },
  // Dense rows sit 4 higher, so the avatar centre does too.
  aboveDense: { height: 22 },
  belowDense: { top: 22 },
});

// Translate / AI fade in once you start typing and out when the box empties.
const TOOL_FADE_IN = FadeIn.duration(220);
const TOOL_FADE_OUT = FadeOut.duration(160);

const CommentSectionComponent: React.FC<CommentSectionProps> = ({
  tokenId,
  onClose,
  highlightCommentId,
  start,
  sort = "recent",
  query = "",
  contentType = "video",
  commentsDisabled = false,
  replyPolicy,
  forKids = false,
  postCreator,
  onDirtyChange,
  keyboardHandled = false,
  keys,
  placeholder,
}) => {
  const { t } = useTranslation();
  const user = useUser();
  // A kids post's thread is open to Kids Mode only. The post's own author is
  // exempt server-side, and is also the one person who can always reach it, so
  // there is nothing to show them here.
  const { isKidsMode } = useKidsMode();
  const kidsOnlyThread = forKids && !isKidsMode;
  const { isBanned: accountBanned } = useBannedAccount();
  const { requireAuth } = useAuthActions();
  const { showUserProfile } = useUserProfileSheet();
  const inputRef = useRef<TextInput>(null);
  const keyboardSwap = useKeyboardSwap(inputRef);

  // State - flat list of comments with replies inline
  const [flatComments, setFlatComments] = useState<FlatComment[]>([]);
  const [expandedCommentIds, setExpandedCommentIds] = useState<Set<number>>(new Set());
  const [loadingRepliesMap, setLoadingRepliesMap] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [highlightedId, setHighlightedId] = useState<number | null>(
    highlightCommentId != null ? Number(highlightCommentId) : null
  );

  // Input state. Whatever was left unsent last time comes back with it — the
  // text and the reply it was aimed at — read once so the two can't disagree.
  const commentDraftScope = commentDraftKey(user?.walletAddress || user?.address, tokenId);
  const [restoredDraft] = useState(() => loadCommentDraft(commentDraftScope));
  const { isMinimal, theme, skin } = useAppTheme();
  const [editingComment, setEditingComment] = useState<Comment | null>(null);
  const [inputText, setInputText] = useDraftState(editingComment ? `comment:${tokenId}:edit:${editingComment.id}` : `comment:${tokenId}:text`, editingComment?.content ?? restoredDraft?.text ?? "");
  const growingInput = useGrowingTextInput(inputText, 20, 100);
  const [composerHeight, setComposerHeight] = useState(76);
  const mentions = useMentions(inputText, setInputText);
  // Translate what you typed (English unless you picked another language:
  // long press). Same button as the Public Chat composer.
  const translator = useComposeTranslate(inputText, setInputText as (v: string) => void);
  const [replyingTo, setReplyingTo] = useState<Comment | null>(() => draftReplyTarget(restoredDraft));

  const [posting, setPosting] = useState(false);
  // Android may move the composer between touch-down and touch-up while the
  // keyboard closes. Remember when touch-down already submitted so the
  // accessibility-friendly onPress fallback cannot dispatch it twice.
  const submittedOnTouchStartRef = useRef(false);

  const holdLift = useHoldLift();
  const commentMenu = useCommentMenu(holdLift.measure);
  const handleCommentLongPress = commentMenu.open;
  // The comment whose Report row was picked; the sheet is aimed at it.
  const [reportTarget, setReportTarget] = useState<Comment | null>(null);

  // Tip-a-comment state + per-comment totals from tip_records
  const [tipComment, setTipComment] = useState<Comment | null>(null);
  const openTipComment = useCallback((target: Comment) => requireAuth(() => setTipComment(target)), [requireAuth]);
  // Author-only who-liked list, opened from an own comment's like button.
  const [likersCommentId, setLikersCommentId] = useState<number | null>(null);
  // Every comment tip on this post, in one query, plus the five best-tipped
  // ids — which are part of what the comment fetch asks for, so a well-tipped
  // comment deep in a long thread still leads it.
  const { totals: tipTotals, bump: bumpTipTotal, topTippedIds, tippers: tipTippers } = useCommentTipTotals(tokenId);

  // Media attachment state. A GIF is a hosted URL, so it is the one attachment
  // that can come back from a draft; an image or a voice note is a local file
  // URI belonging to one app run.
  const [mediaAttachment, setMediaAttachment] = useState<MediaAttachment | null>(
    restoredDraft?.gifUrl ? { type: "gif", url: restoredDraft.gifUrl } : null,
  );
  const [mediaPosting, setMediaPosting] = useState(false);

  // Persist the composer on every keystroke, GIF and change of reply target.
  // One entry per post, so switching reply target carries the text over
  // instead of filing it under a key nothing reads again.
  // A reply starts with "@name ": on its own that is nothing to lose or keep.
  const replyName = replyingTo ? replyingTo.user?.username || replyingTo.user?.displayName || "user" : null;
  const nothingWritten = replyIsEmpty(inputText, replyName);
  const dropBareReply = useRef<(() => void) | null>(null);
  dropBareReply.current = !editingComment && nothingWritten ? setInputText.clear : null;
  useEffect(() => () => dropBareReply.current?.(), []);
  useEffect(() => {
    // An edit borrows the same box. What is in it belongs to the comment being
    // edited, not to a new one, so it must not overwrite the draft underneath.
    if (editingComment) return;
    const gifUrl = mediaAttachment?.type === "gif" ? mediaAttachment.url : undefined;
    const aim = nothingWritten && !gifUrl ? null : replyingTo;
    saveCommentDraft(commentDraftScope, {
      text: nothingWritten ? "" : inputText,
      parentId: aim ? Number(aim.id) : undefined,
      parentUsername: aim?.user?.displayName || aim?.user?.username,
      gifUrl,
    });
  }, [tokenId, commentDraftScope, inputText, nothingWritten, replyingTo, mediaAttachment, editingComment]);

  // Something unsent in the box. The sheet reads this to refuse to close
  // mid-sentence; an unmount reports clean so a closed sheet can't latch it on.
  const hasUnsentContent = Boolean(mediaAttachment) || (editingComment ? inputText !== editingComment.content : !nothingWritten);
  useEffect(() => {
    onDirtyChange?.(hasUnsentContent);
  }, [hasUnsentContent, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  // A reply target restored from a draft is a stub with no depth or root id.
  // Swap it for the real comment once the thread has loaded, so the optimistic
  // reply lands where it belongs. If that comment is not on this page, the stub
  // stands — the server still gets the right parentId either way.
  const draftStubPending = useRef(restoredDraft?.parentId != null);
  useEffect(() => {
    if (!draftStubPending.current || !replyingTo) return;
    const real = flatComments.find((c) => Number(c.id) === Number(replyingTo.id));
    if (!real) return;
    draftStubPending.current = false;
    setReplyingTo(real);
  }, [flatComments, replyingTo]);

  // Voice recording callbacks (defined before hook call)
  const handleVoiceRecordingComplete = useCallback((result: VoiceNoteResult) => {
    // The text is left alone. An attachment swaps the whole composer for its
    // preview, so anything typed is out of sight either way — and blanking it
    // here threw away a written comment the moment someone recorded a note.
    setMediaAttachment({ type: "audio", uri: result.uri, durationMs: result.durationMs });
  }, []);

  const handleVoiceRecordingCancel = useCallback(() => {
    // Hook manages isRecording state internally
  }, []);

  // Voice recorder hook
  // By badge: 30 seconds with none, 5 minutes for the top one. Asked for once a
  // reply is started or the mic is pressed; one that lands mid-take still counts.
  const [voiceUsed, setVoiceUsed] = useState(false);
  const voiceLimitMs = useVoiceReplyLimit(voiceUsed || !!replyingTo, user?.walletAddress || user?.address);
  const recorder = useVoiceRecorder({
    onRecordingComplete: handleVoiceRecordingComplete,
    onCancel: handleVoiceRecordingCancel,
    maxDurationMs: voiceLimitMs,
  });
  useKeepScreenOn(recorder.isRecording, "voice-reply");

  // GIF picker state
  const [gifPickerVisible, setGifPickerVisible] = useState(false);
  // Emoji picker state
  const [emojiPickerVisible, setEmojiPickerVisible] = useState(false);

  const userAddress = user?.address || user?.walletAddress || undefined;

  // The post itself, read through the same cached key BoostSheet uses, so
  // opening comments after opening the sheet costs nothing. Its minter is
  // what the anchor rung, the pin and Common Ground all key off, so it lives
  // up here ahead of every callback that needs it.
  const { data: threadPost } = useQuery({
    queryKey: ["boosted-post", String(tokenId ?? "")],
    queryFn: () => getNFT(tokenId),
    enabled: tokenId != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const threadAuthor = ((threadPost as any)?.result?.minter ?? "").toLowerCase();
  // The threading below reads the author through this ref, so the post read
  // landing does not hand the first-page load a new identity (see `rethread`).
  const threadAuthorRef = useRef(threadAuthor);
  threadAuthorRef.current = threadAuthor;

  // Messages that came with a tip lead the thread on a strip of cards; their
  // comments leave the list until a card is opened, which lifts it to the top.
  const { data: tipWallRows = EMPTY_TIP_WALL, refetch: refetchTipWall } = useQuery({
    queryKey: ["tip-wall", String(tokenId ?? ""), userAddress ?? ""],
    queryFn: () => getTipWall(tokenId, userAddress || undefined),
    enabled: tokenId != null,
    staleTime: 30 * 1000,
    retry: false,
  });
  const tipWallIds = useMemo(() => new Set(tipWallRows.map((r) => Number(r.id))), [tipWallRows]);
  const [openTipId, setOpenTipId] = useState<number | null>(null);
  const listRef = useRef<any>(null);
  /** A comment just sent: scroll it into view as it lands. */
  const [landTempId, setLandTempId] = useState<number | null>(null);
  const [landedTipId, setLandedTipId] = useState<number | null>(null);
  const toggleTipCard = useCallback((id: number) => {
    setOpenTipId((cur) => (cur === id ? null : id));
  }, []);
  // A tip message posts once the chain confirms, a beat after the sheet
  // closes. Look for it a few times, then land the new card.
  useEffect(() => {
    if (tokenId == null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeTipMessageSent((id) => {
      if (id !== String(tokenId)) return;
      const known = new Set(tipWallIds);
      let tries = 0;
      const look = async () => {
        tries += 1;
        const { data } = await refetchTipWall();
        const fresh = (data ?? []).find((r) => !known.has(Number(r.id)) && r.address?.toLowerCase() === userAddress?.toLowerCase());
        if (fresh) { setLandedTipId(Number(fresh.id)); return; }
        if (tries < 10) timer = setTimeout(look, 1500);
      };
      timer = setTimeout(look, 600);
    });
    return () => { unsubscribe(); if (timer) clearTimeout(timer); };
  }, [tokenId, tipWallIds, refetchTipWall, userAddress]);
  /** This thread is the viewer's own post, which is what a pin needs. */
  const isOwnThread =
    !!userAddress && !!threadAuthor && threadAuthor === userAddress.toLowerCase();
  const canModerate = !isOwnThread && isContentModerator(userAddress);

  // Common Ground mode: a creator-side switch kept in Supabase and only
  // honoured when the row's creator is this post's minter (see
  // libs/discussion-settings). Off while the composer is off — nothing to gate.
  const { commonGround } = usePostDiscussionSettings(tokenId, threadAuthor || postCreator?.address, !commentsDisabled);
  const { isDone: commonGroundDone, markDone: markCommonGroundDone } = useCommonGroundCompletion(tokenId);
  const [commonGroundVisible, setCommonGroundVisible] = useState(false);
  // The tone check on the draft. Destructured because the hook's callbacks
  // are stable and the object is not.
  const coachEnabled = useAppPrefs().coach;
  const { status: coachStatus, flags: coachFlags, check: coachCheck, dismiss: coachDismiss, reset: coachReset } = useConversationCoach();
  const userAvatar = getAvatarUrl(user?.avatarImageUrl || "");

  // Keyboard lift for input: measured against the keyboard's top, so it lands
  // on the keys whichever window the sheet is in (hooks/useComposerKeyboard).
  const lifted = keyboardHandled || !!keys;
  const composerKeyboard = useComposerKeyboard(0, { gap: 0, enabled: !lifted });
  const inputLift = lifted ? 0 : composerKeyboard.lift;
  const insets = useSafeAreaInsets();
  // The open composer: text across the top, tools in one row under it. Same
  // for a comment, a reply and an edit, so a reply no longer looks different.
  // A photo, GIF or clip sits above the text box so a message can go with it
  // (a voice note keeps its own player row with Send).
  const attachedVisual = !!mediaAttachment && mediaAttachment.type !== "audio" && mediaAttachment.type !== "audiofile";
  const composerOpen = inputText.length > 0 || !!replyingTo || !!editingComment || attachedVisual;
  // The Shorts sheet follows the keys itself, on both phones. The pan only
  // cleared the field: Send and the tools stayed under the keys.
  useSelfLiftingComposer(composerKeyboard.ref, keyboardHandled, true);

  // Build flat list with replies inline after their parent using recursive depth tracking.
  // If highlightCommentId is a reply, its root ancestor chain is emitted first.
  const buildFlatComments = useCallback((rawComments: Comment[]): FlatComment[] => {
    const byId = new Map<number, Comment>();
    rawComments.forEach((c) => byId.set(Number(c.id), c));

    // Build child/parent maps. replyIds carries the server's sibling ordering so
    // it's read first; parentId then catches any reply its parent didn't list.
    // Both are ignored when the other end isn't in this page — an orphan is
    // emitted as a root below rather than vanishing from the thread.
    const childrenOf = new Map<number, number[]>();
    const parentOf = new Map<number, number>();
    const link = (childId: number, parentId: number) => {
      if (childId === parentId || parentOf.has(childId) || !byId.has(parentId)) return;
      parentOf.set(childId, parentId);
      const kids = childrenOf.get(parentId);
      if (kids) kids.push(childId);
      else childrenOf.set(parentId, [childId]);
    };
    rawComments.forEach((c) => {
      if (!Array.isArray(c.replyIds)) return;
      c.replyIds.forEach((rid) => {
        if (byId.has(Number(rid))) link(Number(rid), Number(c.id));
      });
    });
    rawComments.forEach((c) => {
      if (c.parentId != null) link(Number(c.id), Number(c.parentId));
    });

    const flat: FlatComment[] = [];
    const emitted = new Set<number>();

    const emitRecursive = (comment: Comment, depth: number, rootParentId: number) => {
      const cId = Number(comment.id);
      if (emitted.has(cId)) return;
      emitted.add(cId);
      flat.push({ ...comment, isReply: depth > 0, depth, rootParentId });

      const childIds = childrenOf.get(cId);
      if (childIds) {
        childIds.forEach((childId) => {
          const child = byId.get(childId);
          if (child) emitRecursive(child, depth + 1, rootParentId);
        });
      }
    };

    // If highlighted comment is a reply, emit its root ancestor first
    const hlId = highlightCommentId != null ? Number(highlightCommentId) : undefined;
    let highlightedRootId: number | undefined;
    if (hlId != null && parentOf.has(hlId)) {
      let current: number = hlId;
      const walked = new Set<number>([current]);
      while (parentOf.has(current)) {
        const next = parentOf.get(current)!;
        if (walked.has(next)) break; // malformed cycle
        walked.add(next);
        current = next;
      }
      highlightedRootId = current;
    }

    if (highlightedRootId != null) {
      const rootComment = byId.get(highlightedRootId);
      if (rootComment) emitRecursive(rootComment, 0, highlightedRootId);
    }

    // Emit remaining roots: the author's own thread first, oldest first, then
    // the rest in original order.
    authorThreadFirst(rawComments.filter((c) => !parentOf.has(Number(c.id))), threadAuthorRef.current).forEach((c) => {
      emitRecursive(c, 0, Number(c.id));
    });

    // Safety net: bad data forming a parent cycle would leave no member looking
    // like a root and drop the whole ring. Surface anything the walk never
    // reached as top-level rather than losing it.
    rawComments.forEach((c) => emitRecursive(c, 0, Number(c.id)));

    return flat;
  }, [highlightCommentId]);

  /**
   * Put a set of rows back into reading order, each comment once.
   *
   * Every change to the list goes through the same threading as the first
   * load, so a reply fetched later, a later page or a comment still posting
   * lands under its parent rather than wherever it was spliced in. Duplicates
   * are dropped, first copy wins: the API appends a page's missing ancestors
   * to it, so a comment routinely arrives on two pages.
   */
  const rethread = useCallback((rows: Comment[]) => {
    const seen = new Set<number>();
    return buildFlatComments(rows.filter((row) => {
      const id = Number(row.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }));
  }, [buildFlatComments]);

  // The post's author comes from the post read, which often lands a beat after
  // this mounts. Only the order of the rows depends on it, so the rows already
  // here are put back in order. As a dependency of the load it started the
  // first page again: a second request for the same page, and when it landed
  // mid-load the first answer was dropped and the list said "no comments yet"
  // until the second one arrived.
  useEffect(() => {
    if (!threadAuthor) return;
    setFlatComments((prev) =>
      // No straight comment by the author: the order cannot change.
      prev.some((c) => isAuthorThreadRoot(c, threadAuthor)) ? rethread(prev) : prev,
    );
  }, [threadAuthor, rethread]);

  // The next page to ask for, or null when the server says there are no more.
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  // Bumped by every first-page load, so a slower earlier response can never
  // overwrite a newer one.
  const loadSeqRef = useRef(0);
  // The first page never arrived. Without this the empty list said "No
  // comments yet", so a thread that failed to load read as one nobody had
  // written in — with no way to ask again short of closing the sheet.
  const [loadError, setLoadError] = useState(false);

  /**
   * Load the first page.
   *
   * `isRefresh` is any load after the first. It keeps what is already on
   * screen that the new first page does not carry — replies the reader opened,
   * later pages, a comment still posting — because these reloads happen on
   * their own (tip totals arriving, the assistant poll, a pin) and used to wipe
   * all of that while the thread still said "Hide replies". `reset` is the
   * reader pulling to refresh, which starts over from the first page.
   */
  const loadComments = useCallback(async (isRefresh = false, reset = false) => {
    const seq = ++loadSeqRef.current;
    try {
      const fetchPage = () =>
        getCommentsForToken(tokenId, {
          page: 0,
          limit: PAGE_SIZE,
          address: userAddress,
          commentId: highlightCommentId,
          topTipped: topTippedIds,
        });
      // A plain first open joins the request the comment button started on
      // press-in; refreshes and targeted opens always ask afresh.
      const res =
        !isRefresh && highlightCommentId == null && topTippedIds.length === 0
          ? await takeWarmRequest(firstPageWarmKey(tokenId, userAddress), fetchPage)
          : await fetchPage();
      if (seq !== loadSeqRef.current) return;
      setLoadError(false);

      const { items, hasMore } = res.result;
      const fresh = new Set(items.map((c) => Number(c.id)));
      setFlatComments((prev) => rethread([
        // Still posting: negative temporary ids, first so a new top-level
        // comment stays at the top.
        ...prev.filter((c) => Number(c.id) < 0),
        ...items,
        ...(isRefresh && !reset
          ? prev.filter((c) => Number(c.id) >= 0 && !fresh.has(Number(c.id)))
          : []),
      ]));
      if (!isRefresh || reset) setNextPage(hasMore ? 1 : null);

      // The reply a notification opened stays in the list for good (it is
      // the destination, not a four-second flash), and is never lit up.
      if (!isRefresh && highlightCommentId != null) {
        const hlId = Number(highlightCommentId);
        if (items.some((c) => Number(c.id) === hlId)) setHighlightedId(hlId);
      }
    } catch (e) {
      console.error("Failed to load comments:", e);
      // Said in the list itself, with a retry, rather than in a toast over an
      // empty sheet. A failed reload leaves what is on screen alone.
      if (seq === loadSeqRef.current && !isRefresh) setLoadError(true);
    }
    // topTippedIds lands one tick after the first load on a thread that has
    // tipped comments — the Supabase read has to resolve first — so those
    // threads load twice and settle. Threads with no comment tips, which is
    // nearly all of them, keep the empty list they started with and never
    // reload. The dep is the joined string, not the array, or a fresh array
    // identity on every render would reload forever.
  }, [tokenId, userAddress, highlightCommentId, rethread, topTippedIds.join(",")]);

  /**
   * First load, and the reload when tip totals arrive.
   *
   * Only a load for a new post, viewer or linked comment shows the spinner and
   * starts clean. The tip reload used to do both, so every thread with a
   * tipped comment opened, blanked to a spinner and came back in a different
   * order.
   */
  const loadedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const key = `${tokenId}|${userAddress ?? ""}|${highlightCommentId ?? ""}`;
    const isReload = loadedKeyRef.current === key;
    if (!isReload) {
      setLoading(true);
      setFlatComments([]);
      setNextPage(null);
      setLoadError(false);
    }
    loadComments(isReload).finally(() => {
      loadedKeyRef.current = key;
      setLoading(false);
    });
  }, [loadComments, tokenId, userAddress, highlightCommentId]);

  /** The retry under a failed first load: the same first load, spinner and all. */
  const retryLoad = useCallback(() => {
    setLoadError(false);
    setLoading(true);
    loadComments().finally(() => setLoading(false));
  }, [loadComments]);

  /**
   * The next page, when the reader nears the end of the list.
   *
   * The sheet used to stop at the first fifty. On a busy post everything older
   * was unreachable, and a reply whose parent sat past the cut showed as a
   * top-level comment addressed to nobody. `topTipped` goes on every page: the
   * API sorts by it, so a page asked for without it is cut from a different
   * order and the rows at the seam are skipped or repeated.
   */
  const loadMore = useCallback(async () => {
    if (nextPage == null || loadingMoreRef.current || loading) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const seq = loadSeqRef.current;
    try {
      const res = await getCommentsForToken(tokenId, {
        page: nextPage,
        limit: PAGE_SIZE,
        address: userAddress,
        topTipped: topTippedIds,
      });
      // A first-page load started meanwhile and owns the list now.
      if (seq !== loadSeqRef.current) return;
      const { items, hasMore } = res.result;
      setFlatComments((prev) => rethread([...prev, ...items]));
      setNextPage(hasMore ? nextPage + 1 : null);
    } catch (e) {
      console.warn("[CommentSection] Failed to load more comments:", e);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [nextPage, loading, tokenId, userAddress, topTippedIds.join(","), rethread]);

  // The server sends pages newest first. A search, Oldest and Liked are about
  // the whole thread, so its other pages are read without waiting for a scroll.
  const ownPageRef = useRef<number | null>(null);
  useEffect(() => {
    if ((sort === "recent" && !query.trim()) || nextPage == null || nextPage >= MOST_PAGES_FOR_ORDER) return;
    // Once each: a page that failed is asked for again by the scroll.
    if (loading || loadingMore || ownPageRef.current === nextPage) return;
    ownPageRef.current = nextPage;
    void loadMore();
  }, [sort, query, nextPage, loading, loadingMore, loadMore]);

  // Tagging @assistant produces a real comment, but only once the model has
  // answered — several seconds after the post returns. This keeps a placeholder
  // in the thread and reloads until the reply lands.
  const { isWaiting: isAssistantReplying, arm: armAssistantReply } =
    useAssistantPendingReply(() => loadComments(true), flatComments);

  // Refresh
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadComments(true, true);
    setRefreshing(false);
  }, [loadComments]);

  const handleToggleReplies = useCallback(async (commentId: number) => {
    const isExpanded = expandedCommentIds.has(commentId);
    
    if (isExpanded) {
      // Collapsing is a display change now — `visibleComments` hides everything
      // past the first reply on its own. Dropping the rows here as well would
      // throw away the replies that came inline with the first page, and they
      // would not come back without a refetch.
      setExpandedCommentIds((prev) => {
        const next = new Set(prev);
        next.delete(commentId);
        return next;
      });
    } else {
      // Expand replies: fetch from server
      setLoadingRepliesMap((prev) => ({ ...prev, [commentId]: true }));
      try {
        if (!flatComments.some((c) => Number(c.id) === commentId)) return;

        // With the viewer's address, or every reply fetched here came back
        // un-liked — including the ones the viewer had liked.
        const res = await getCommentReplies(commentId, { limit: 100, address: userAddress });
        // Rows render from `user`. An older API sends only `writor` here, which
        // left expanded replies with no name and no badge.
        const replies = (res.result?.items || []).map((item: any) =>
          item.user || !item.writor ? item : { ...item, user: item.writor },
        );

        setExpandedCommentIds((prev) => {
          const next = new Set(prev);
          next.add(commentId);
          return next;
        });

        // Threaded in rather than spliced after the parent: a splice put the
        // fetched replies above the ones that had come inline with the page,
        // and the first page's copies of the same rows are kept (first wins).
        setFlatComments((prev) => rethread([...prev, ...replies]));
      } catch (err) {
        console.warn("[CommentSection] Failed to load replies:", err);
        toastError(t("comments.loadRepliesFailed"));
      } finally {
        setLoadingRepliesMap((prev) => ({ ...prev, [commentId]: false }));
      }
    }
  }, [expandedCommentIds, flatComments, userAddress, rethread]);

  /**
   * Write a vote's result back into the list.
   *
   * The row keeps its own copy for the instant feedback, but the list is what
   * the long-press menu, a reload's merge and a re-render read. It used to keep
   * the pre-tap state, so a Like from the menu after a Like on the thumb sent a
   * second toggle and quietly took the like back off.
   */
  const recordVote = useCallback((commentId: number, result: any) => {
    if (!result || typeof result !== "object") return;
    setFlatComments((prev) => prev.map((c) => {
      if (Number(c.id) !== commentId) return c;
      // The plain like/dislike endpoints answer with one side only. The two
      // are exclusive, so a like clears a dislike and the reverse.
      let isLiked = typeof result.liked === "boolean" ? result.liked : !!c.isLiked;
      let isDisliked = typeof result.disliked === "boolean" ? result.disliked : !!c.isDisliked;
      if (result.liked === true) isDisliked = false;
      if (result.disliked === true) isLiked = false;
      const myReaction: PostReaction | null =
        result.currentReaction !== undefined
          ? result.currentReaction ?? null
          : isLiked
            ? (c.myReaction && c.myReaction !== "dislike" ? c.myReaction : "like")
            : isDisliked ? "dislike" : null;
      return {
        ...c,
        isLiked,
        isDisliked,
        myReaction,
        ...(typeof result.likes === "number" && { likeCount: result.likes }),
        ...(typeof result.dislikes === "number" && { dislikeCount: result.dislikes }),
        ...(result.reactionCounts && { reactionCounts: result.reactionCounts }),
      };
    }));
  }, []);

  // Like a comment - returns the result for optimistic sync
  const handleLikeComment = useCallback(async (commentId: number) => {
    if (!requireAuth) return;

    return await requireAuth(async () => {
      const result = await likeComment({ commentId });
      recordVote(commentId, result);
      return result;
    });
  }, [requireAuth, recordVote]);

  /** One of the nine, from a comment row's hold-open tray. */
  const handleReactComment = useCallback(async (commentId: number, reaction: PostReaction) => {
    if (!requireAuth) return;

    return await requireAuth(async () => {
      const result = await reactComment({ commentId, reaction });
      recordVote(commentId, result);
      return result;
    });
  }, [requireAuth, recordVote]);

  // Dislike a comment - returns the result for optimistic sync
  const handleDislikeComment = useCallback(async (commentId: number) => {
    if (!requireAuth) return;

    return await requireAuth(async () => {
      const result = await dislikeComment({ commentId });
      recordVote(commentId, result);
      return result;
    });
  }, [requireAuth, recordVote]);

  // Handle starting edit mode for a comment
  const handleStartEdit = useCallback((comment: Comment) => {
    setEditingComment(comment);
    setReplyingTo(null);
    focusWithKeys(() => inputRef.current);
  }, []);

  // Reply to any comment (top-level or nested reply)
  const handleReply = useCallback((comment: Comment) => {
    setReplyingTo(comment);
    setEditingComment(null);
    // Prefill @mention of the author being replied to — but only into an empty
    // box. Aiming a half-written comment at someone must not overwrite it.
    const mentionName = comment.user?.username || comment.user?.displayName || "user";
    if (!editingComment) setInputText((current) => (current.length ? current : `@${mentionName} `));
    focusWithKeys(() => inputRef.current);
  }, [editingComment, setInputText]);

  // Tapping the time on the post's video starts the comment with that moment,
  // replacing a time already at the front.
  const startWithTime = useCallback((seconds: number) => {
    if (editingComment) return;
    setInputText((text) => {
      const current = commentTime(text);
      return `${formatVideoTime(seconds)} ${current ? text.slice(current.label.length).trimStart() : text}`;
    });
    focusWithKeys(() => inputRef.current);
  }, [editingComment, setInputText]);
  useVideoTimeTag(tokenId, startWithTime);

  // The post page has no box of its own: answering or editing a comment of the
  // author's thread there opens the sheet on it. The keys wait for the slide.
  const startRef = useRef(start);
  useEffect(() => {
    const first = startRef.current;
    startRef.current = undefined;
    if (!first) return;
    const timer = setTimeout(() => {
      if (first.edit) handleStartEdit(first.edit);
      else if (first.replyTo) handleReply(first.replyTo);
      else if (first.time != null) startWithTime(first.time);
      else focusWithKeys(() => inputRef.current);
    }, START_AFTER_SLIDE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cancel reply or edit
  const cancelReplyOrEdit = useCallback(() => {
    // Backing out of an EDIT puts back the draft that edit interrupted.
    // Backing out of a REPLY keeps what is typed — it posts as a top-level
    // comment instead. Blanking the box did neither: it destroyed a written
    // comment on a tap meant only to change who it was aimed at.
    if (editingComment) {
      setInputText.clear();
      mentions.reset();
    } else if (replyingTo) {
      // The X takes off the "@name " the reply put in, if it is still untouched.
      const name = replyingTo.user?.username || replyingTo.user?.displayName || "user";
      setInputText((current) => dropReplyMention(current, name));
    }
    setReplyingTo(null);
    setEditingComment(null);
  }, [editingComment, replyingTo, tokenId, mentions, setInputText]);


  // Pick image → open cropper → set preview
  // The paperclip: a photo, a video or an audio file.

  // Open GIF picker
  const handleOpenGifPicker = useCallback(() => {
    if (!requireAuth) return;
    requireAuth(() => keyboardSwap.swapTo(() => setGifPickerVisible(true)));
  }, [requireAuth, keyboardSwap]);

  // Open emoji picker
  const handleOpenEmojiPicker = useCallback(() => {
    keyboardSwap.swapTo(() => setEmojiPickerVisible(true));
  }, [keyboardSwap]);

  // With the keyboard up, the first tap's onPress is swallowed while the
  // keyboard hides (Android and iOS), so the picker needed a second tap. Open
  // on touch-start, like the post button, and ignore the onPress that follows.
  const emojiOpenedOnTouchRef = useRef(false);
  const handleEmojiTouchStart = useCallback(() => {
    emojiOpenedOnTouchRef.current = true;
    setTimeout(() => {
      emojiOpenedOnTouchRef.current = false;
    }, 1500);
    handleOpenEmojiPicker();
  }, [handleOpenEmojiPicker]);
  const handleEmojiPress = useCallback(() => {
    if (emojiOpenedOnTouchRef.current) {
      emojiOpenedOnTouchRef.current = false;
      return;
    }
    handleOpenEmojiPicker();
  }, [handleOpenEmojiPicker]);

  // Emoji selected from picker — appended, not a replacement, so it plays
  // nicely alongside whatever the user has already typed.
  const handleEmojiSelected = useCallback((emoji: string) => {
    setInputText((prev) => prev + emoji);
  }, [setInputText]);

  const handleCloseEmojiPicker = useCallback(() => {
    setEmojiPickerVisible(false);
    keyboardSwap.restore();
  }, [keyboardSwap]);

  const handleStartRecording = useCallback(() => {
    Keyboard.dismiss();
    setVoiceUsed(true);
    recorder.startRecording();
  }, [recorder]);

  // GIF selected from picker

  // The paperclip holds everything you can add: a photo, video or audio file,
  // a GIF or an emoji. One button in the box instead of three.
  const attachExtras = useMemo(() => [
    { key: "gif", icon: "Film" as const, label: t("liveChat.attachGif"), onPress: handleOpenGifPicker },
    { key: "emoji", icon: "Smile" as const, label: t("liveChat.attachEmoji"), onPress: handleOpenEmojiPicker },
  ], [t, handleOpenGifPicker, handleOpenEmojiPicker]);
  const { attachOptions } = useCommentAttachPicker(
    useCallback((media: MediaAttachment) => setMediaAttachment(media), []),
    { extra: attachExtras },
  );
  const [attachOpen, setAttachOpen] = useState(false);
  const closeAttach = useCallback(() => setAttachOpen(false), []);
  const handlePickImage = useCallback(async () => {
    if (!requireAuth) return;
    // Typed text is kept — see handleVoiceRecordingComplete.
    requireAuth(async () => { setAiMenu("closed"); setAttachOpen((shown) => !shown); });
  }, [requireAuth]);

  const attachGif = useCallback((url: string) => {
    void gifAttachment(url).then(setMediaAttachment, () => toastError(t("savedGifs.attachFailed")));
  }, [t]);

  const handleGifPicked = useCallback((url: string) => {
    setGifPickerVisible(false);
    // Typed text is kept — see handleVoiceRecordingComplete.
    attachGif(url);
    keyboardSwap.restore();
  }, [attachGif, keyboardSwap]);

  const handleInputChange = (next: string) => {
    const gif = pastedGif(inputText, next);
    if (gif) attachGif(gif);
    else mentions.handleChangeText(next);
  };

  const handleCloseGifPicker = useCallback(() => {
    setGifPickerVisible(false);
    keyboardSwap.restore();
  }, [keyboardSwap]);

  // (Voice recording handlers moved above useVoiceRecorder hook call)

  // Remove media attachment
  const handleRemoveMedia = useCallback(() => {
    setMediaAttachment(null);
  }, []);

  // Send media comment
  const handleSendMedia = useCallback(async () => {
    if (!mediaAttachment || mediaPosting) return;
    if (!requireAuth) return;

    await requireAuth(async () => {
      setMediaPosting(true);
      // Text typed alongside the attachment goes out in the same comment,
      // not left behind in the box to be sent as a second one.
      const submittedText = inputText;
      const caption = editingComment ? "" : submittedText.trim();
      const now = new Date().toISOString();
      const tempId = -Date.now();
      const replyToId = replyingTo ? Number(replyingTo.id) : undefined;
      const parentDepth = replyingTo ? ((replyingTo as FlatComment).depth ?? ((replyingTo as FlatComment).isReply ? 1 : 0)) : 0;
      const rootParentId = replyingTo
        ? ((replyingTo as FlatComment).rootParentId ?? Number(replyingTo.id))
        : undefined;
      // Your own reply has to land somewhere you can see it, so open the
      // thread it belongs to.
      if (rootParentId != null) {
        setExpandedCommentIds((prev) => new Set(prev).add(rootParentId));
      }
      const newDepth = replyingTo ? parentDepth + 1 : 0;

      // Build optimistic comment
      const optimistic: FlatComment = {
        id: tempId,
        parentId: replyingTo ? Number(replyingTo.id) : undefined,
        content: caption,
        createdAt: now,
        user: {
          username: user?.username,
          displayName: user?.displayName,
          avatarImageUrl: user?.avatarImageUrl,
          address: userAddress,
          ...selfBadgeFields(user),
        },
        likeCount: 0,
        isLiked: false,
        replyIds: [],
        isReply: newDepth > 0,
        depth: newDepth,
        rootParentId,
        // Optimistic media fields
        imageUrl: mediaAttachment.type === "image" ? mediaAttachment.uri : undefined,
        gifUrl: mediaAttachment.type === "gif" ? mediaAttachment.url : undefined,
        audioUrl: mediaAttachment.type === "audio" || mediaAttachment.type === "audiofile" ? mediaAttachment.uri : undefined,
        videoUrl: mediaAttachment.type === "video" ? mediaAttachment.uri : undefined,
        audioDuration: mediaAttachment.type === "audio" ? Math.round(mediaAttachment.durationMs / 1000) : undefined,
      };

      // Insert optimistically at the correct depth
      if (replyingTo) {
        const parentId = Number(replyingTo.id);
        setFlatComments((prev) => {
          const parentIndex = prev.findIndex((c) => Number(c.id) === parentId);
          if (parentIndex === -1) return [...prev, optimistic];
          // Insert after all existing descendants of parent
          let insertIndex = parentIndex + 1;
          while (insertIndex < prev.length && prev[insertIndex].depth > parentDepth) {
            insertIndex++;
          }
          const newList = [...prev];
          // Update parent replyIds so reply count increments immediately
          newList[parentIndex] = {
            ...newList[parentIndex],
            replyIds: [...(newList[parentIndex].replyIds ?? []), tempId],
          };
          newList.splice(insertIndex, 0, optimistic);
          return newList;
        });
      } else {
        setFlatComments((prev) => [optimistic, ...prev]);
      }
      // The new row springs into place in view and the keyboard gets out of the way.
      Keyboard.dismiss();
      setLandTempId(tempId);

      const savedMedia = mediaAttachment;
      await deliverReply({
        tokenId, tempId,
        onStart: () => {
          setMediaPosting(true);
          setFlatComments(prev => prev.map(c => Number(c.id) === replyToId ? {
            ...c, replyIds: [...new Set([...(c.replyIds ?? []), tempId])],
          } : c));
        },
        request: async () => {
        let newId: number | undefined;

        if (savedMedia.type === "image") {
          const fileName = getFileName(savedMedia.uri, "comment_image.jpg");
          const mimeType = guessMime(savedMedia.uri, "image/jpeg");
          const res = await postImageComment({
            streamTokenId: tokenId,
            fileUri: savedMedia.uri,
            fileName,
            mimeType,
            content: caption || undefined,
            commentId: replyToId,
          });
          newId = res?.commentId;
        } else if (savedMedia.type === "gif") {
          const res = await postGifComment({
            streamTokenId: tokenId,
            gifUrl: savedMedia.url,
            content: caption || undefined,
            commentId: replyToId,
          });
          newId = res?.commentId;
        } else if (savedMedia.type === "video" || savedMedia.type === "audiofile") {
          const res = await postMediaComment({
            streamTokenId: tokenId,
            fileUri: savedMedia.uri,
            fileName: savedMedia.type === "audiofile" ? savedMedia.name : undefined,
            mimeType: savedMedia.mimeType || "video/mp4",
            content: caption || undefined,
            commentId: replyToId,
          });
          newId = res?.commentId;
        } else if (savedMedia.type === "audio") {
          const fileName = getFileName(savedMedia.uri, "voice_note.m4a");
          const mimeType = Platform.OS === "ios" ? "audio/m4a" : "audio/mp4";
          const res = await postAudioComment({
            streamTokenId: tokenId,
            fileUri: savedMedia.uri,
            fileName,
            mimeType,
            content: caption || undefined,
            commentId: replyToId,
          });
          newId = res?.commentId;
        }

        return { commentId: newId };
        },
        onSuccess: ({ commentId: newId }) => {
        // Reconcile temp ID with real ID
        setMediaAttachment(current => current === savedMedia ? null : current);
        setReplyingTo(current => current?.id === replyingTo?.id ? null : current);
        if (caption) {
          if (loadCommentDraft(commentDraftScope)?.text === submittedText) clearCommentDraft(commentDraftScope);
          setInputText.complete(submittedText, "");
          mentions.reset();
        }
        if (newId != null) {
          setFlatComments((prev) =>
            prev.map((c) => {
              if (c.id === tempId) return { ...c, id: newId!, rowKey: tempId };
              if (c.replyIds?.includes(tempId)) {
                return {
                  ...c,
                  replyIds: c.replyIds.map((rid) => (rid === tempId ? newId! : rid)),
                };
              }
              return c;
            })
          );
        }
        },
        onFailure: e => {
        console.error("[CommentSection] media post error", e);
        setFlatComments(prev => prev.map(c => ({ ...c, replyIds: c.replyIds?.filter(id => id !== tempId) })));
        // Keep the attachment and reply available for retry.
        toastError(t("comments.sendMediaFailed"));
        },
        onSettled: () => setMediaPosting(false),
      });
    });
  }, [mediaAttachment, mediaPosting, requireAuth, tokenId, replyingTo, user, userAddress, inputText, editingComment, commentDraftScope, setInputText, mentions]);

  // Post comment or save edit - with optimistic updates
  const submitComment = useCallback(async () => {
    if (!inputText.trim() || posting) return;
    if (!requireAuth) return;
    // Tagging @assistant sends the thread to an AI provider.
    if (mentionsAssistant(inputText) && !hasAiConsent() && !(await ensureAiConsent())) {
      toastInfo(aiConsentDeclinedMessage());
      return;
    }

    await requireAuth(async () => {
      setPosting(true);
      const text = inputText.trim();
      const now = new Date().toISOString();
      const tempId = -Date.now(); // Negative ID for optimistic item

      try {
        if (editingComment) {
          // Optimistic update for edit
          setFlatComments((prev) =>
            prev.map((c) =>
              c.id === editingComment.id ? { ...c, content: text } : c
            )
          );
          await editComment({ commentId: editingComment.id, content: text });
          if (setInputText.complete(inputText, text)) {
            setEditingComment(current => current?.id === editingComment.id ? null : current);
            mentions.reset();
            Keyboard.dismiss();
          }
        } else {
          // Optimistic update for new comment/reply
          const parentDepth = replyingTo ? ((replyingTo as FlatComment).depth ?? ((replyingTo as FlatComment).isReply ? 1 : 0)) : 0;
          const rootParentId = replyingTo
            ? ((replyingTo as FlatComment).rootParentId ?? Number(replyingTo.id))
            : undefined;
          if (rootParentId != null) {
            setExpandedCommentIds((prev) => new Set(prev).add(rootParentId));
          }
          const newDepth = replyingTo ? parentDepth + 1 : 0;

          const optimisticComment: FlatComment = {
            id: tempId,
            parentId: replyingTo ? Number(replyingTo.id) : undefined,
            content: text,
            createdAt: now,
            user: {
              username: user?.username,
              displayName: user?.displayName,
              avatarImageUrl: user?.avatarImageUrl,
              address: userAddress,
              ...selfBadgeFields(user),
            },
            likeCount: 0,
            isLiked: false,
            replyIds: [],
            isReply: newDepth > 0,
            depth: newDepth,
            rootParentId,
          };

          if (replyingTo) {
            const parentId = Number(replyingTo.id);
            setFlatComments((prev) => {
              const parentIndex = prev.findIndex((c) => Number(c.id) === parentId);
              if (parentIndex === -1) return [...prev, optimisticComment];

              // Insert after all existing descendants of parent
              let insertIndex = parentIndex + 1;
              while (insertIndex < prev.length && prev[insertIndex].depth > parentDepth) {
                insertIndex++;
              }
              const newList = [...prev];
              // Update parent replyIds so reply count increments immediately
              newList[parentIndex] = {
                ...newList[parentIndex],
                replyIds: [...(newList[parentIndex].replyIds ?? []), tempId],
              };
              newList.splice(insertIndex, 0, optimisticComment);
              return newList;
            });
          } else {
            // Prepend new top-level comment
            setFlatComments((prev) => [optimisticComment, ...prev]);
          }
          Keyboard.dismiss();
          setLandTempId(tempId);

          const replyToId = replyingTo ? Number(replyingTo.id) : undefined;
          // Post to server
          await deliverReply({
            tokenId, tempId,
            onStart: () => {
              setPosting(true);
              setFlatComments(prev => prev.map(c => Number(c.id) === replyToId ? {
                ...c, replyIds: [...new Set([...(c.replyIds ?? []), tempId])],
              } : c));
            },
            request: () => postComment({
            streamTokenId: tokenId,
            content: text,
            commentId: replyToId,
            }),
            onSuccess: res => {
          if (loadCommentDraft(commentDraftScope)?.text === inputText) clearCommentDraft(commentDraftScope);
          setReplyingTo(current => current?.id === replyingTo?.id ? null : current);
          setInputText.complete(inputText, "");
          mentions.reset();
          Keyboard.dismiss();

          // Reconcile temp ID with server ID. The server answers
          // `{ result: true, commentId }`, and reading `result.id` off that
          // left the row on its temporary id for good — so it stayed "sending"
          // and holding your own new reply opened nothing, Edit and Delete
          // included, until the thread was reopened.
          const realId = replyIdOf(res);
          const newId = realId == null ? undefined : Number(realId);
          if (newId != null && Number.isFinite(newId)) {
            setFlatComments((prev) =>
              prev.map((c) => {
                if (c.id === tempId) return { ...c, id: newId, rowKey: tempId };
                // Replace tempId in parent's replyIds with real ID
                if (c.replyIds?.includes(tempId)) {
                  return {
                    ...c,
                    replyIds: c.replyIds.map((rid) => (rid === tempId ? newId : rid)),
                  };
                }
                return c;
              })
            );
          }

          // The bot has to call the model before its comment exists, so the
          // thread needs to keep looking for it rather than assume it is there.
          if (mentionsAssistant(text)) armAssistantReply();
            },
            onFailure: e => {
              setFlatComments(prev => prev.map(c => ({ ...c, replyIds: c.replyIds?.filter(id => id !== tempId) })));
              toastError(e instanceof Error ? e.message : t("toasts.failed_to_post_comment"));
            },
            onSettled: () => setPosting(false),
          });
        }
      } catch (e) {
        console.error("Failed to post/edit comment:", e);
        
        if (editingComment) {
          // Revert edit - reload comments
          await loadComments(true);
        } else {
          // And put the message back in the box. It was cleared the moment
          // Post was tapped, so a refusal used to destroy what was written —
          // the one moment losing it hurts most. The draft store follows the
          // state, so this lands on disk too.
          // Keep the exact text already in the composer, including whitespace.
        }
        
        // The server's own words when it has them: a refusal explains itself,
        // and a generic failure leaves the author guessing.
        const reason = e instanceof Error && e.message ? e.message : null;
        toastError(reason || (editingComment ? t("comments.editFailed") : t("toasts.failed_to_post_comment")));
      } finally {
        setPosting(false);
      }
    });
  }, [inputText, posting, requireAuth, tokenId, commentDraftScope, replyingTo, editingComment, loadComments, user, userAddress, armAssistantReply, t, setInputText]);

  /**
   * What every Post control calls. On a Common Ground thread the first reply
   * of the session goes through the sheet first; the sheet's own Post button
   * then calls submitComment. The creator is never asked on their own post,
   * an edit is not a reply, and the same guards as submitComment apply so an
   * empty tap opens nothing.
   */
  const handlePost = useCallback(async () => {
    if (attachedVisual) {
      void handleSendMedia();
      return;
    }
    if (!inputText.trim() || posting) return;
    if (commonGround && !isOwnThread && !editingComment && !commonGroundDone()) {
      setCommonGroundVisible(true);
      return;
    }
    coachReset();
    await submitComment();
  }, [attachedVisual, handleSendMedia, inputText, posting, commonGround, isOwnThread, editingComment, commonGroundDone, coachReset, submitComment]);

  const handleCommonGroundConfirm = useCallback(() => {
    markCommonGroundDone();
    setCommonGroundVisible(false);
    coachReset();
    void submitComment();
  }, [markCommonGroundDone, coachReset, submitComment]);

  const handleCheckTone = useCallback(() => {
    setAiMenu("closed");
    void coachCheck(inputText);
  }, [coachCheck, inputText]);

  // One AI button: tone check, a vibe rewrite (the assistant's styles) and a
  // spelling/grammar pass, all through the shared enhance-text function.
  const [aiMenu, setAiMenu] = useState<"closed" | "open" | "vibes">("closed");
  const [aiRewriting, setAiRewriting] = useState(false);
  const handleAiRewrite = useCallback(async (mode: "grammar" | "style", style?: string) => {
    if (!inputText.trim() || aiRewriting) return;
    setAiMenu("closed");
    setAiRewriting(true);
    try {
      setInputText(await enhanceText(inputText, mode, style));
    } catch {
      toastError(t("conversation.coach.rewriteFailed"));
    } finally {
      setAiRewriting(false);
    }
  }, [inputText, aiRewriting, t, setInputText]);

  // Post on touch-down on both platforms. On iOS the first tap with the
  // keyboard up only hid the keyboard; the composer then dropped, the next tap
  // landed on the AI button above Send (its "Check my tone" menu), and only a
  // third tap posted. One tap posts now.
  const handlePostTouchStart = useCallback(() => {
    submittedOnTouchStartRef.current = true;
    // onPress may be cancelled when the button moves, so do not let that
    // suppression leak into a later accessibility activation.
    setTimeout(() => {
      submittedOnTouchStartRef.current = false;
    }, 1500);
    void handlePost();
  }, [handlePost]);

  const handlePostPress = useCallback(() => {
    if (submittedOnTouchStartRef.current) {
      submittedOnTouchStartRef.current = false;
      return;
    }
    void handlePost();
  }, [handlePost]);

  // Handle user press
  const handleUserPress = useCallback((userId: string) => {
    showUserProfile(userId);
  }, [showUserProfile]);

  /**
   * Comment Anchor — the Piranha rung.
   *
   * Three conditions, resolved once here rather than per row, and mirroring
   * the server's exactly: the account holds the power, the comment is theirs
   * (per row, below), and the THREAD belongs to somebody else. On your own
   * post a pin is already yours, free and permanent, so offering a paid
   * fifteen-minute version of it would be selling somebody something they own.
   *
   * The post is read through the same cached key BoostSheet uses, so opening
   * comments after opening the sheet costs nothing.
   */
  const { data: superpowerStatus } = useSuperpowers();
  const anchorComment = useBookBoost();

  const canAnchor =
    !!userAddress &&
    !!threadAuthor &&
    threadAuthor !== userAddress.toLowerCase() &&
    !!superpowerStatus?.powers.some(p => p.key === "comment_anchor" && p.unlocked && p.available) &&
    (superpowerStatus?.boostsLeft ?? 0) > 0;

  const handleContextAnchor = useCallback((comment: Comment) => {
    const id = comment.id;
    if (id == null) return;
    anchorComment.mutate(
      { tokenId: 0, power: "comment_anchor", commentId: String(id) },
      {
        onSuccess: booking =>
          toastSuccess(t("comments.anchoredFor", { count: booking.minutes })),
        // The server writes these sentences for a person to read.
        onError: (error: any) => toastError(error?.message || t("comments.anchorFailed")),
      },
    );
  }, [anchorComment, t]);

  /**
   * Pin a comment to the top of your own thread, or take the pin off.
   *
   * One per post, so the optimistic patch clears the flag on every other row
   * rather than only setting it here — otherwise the comment that held the pin
   * a moment ago keeps its badge until the reload lands.
   */
  const handlePinComment = useCallback(async (comment: Comment) => {
    const id = comment.id;
    if (id == null) return;
    const wasPinned = comment.isPinned === true;
    setFlatComments(prev =>
      prev.map(c => ({ ...c, isPinned: !wasPinned && Number(c.id) === Number(id) })),
    );
    try {
      const res = await pinComment(id);
      toastSuccess(res.pinned ? t("comments.pinnedToast") : t("comments.unpinnedToast"));
      await loadComments(true);
    } catch (error: any) {
      // Reload rather than undo: the optimistic patch cleared the flag on
      // every other row, and if one of them held the pin there is nothing
      // local left to put it back from.
      toastError(error?.message || t("comments.pinFailed"));
      await loadComments(true);
    }
  }, [loadComments, t]);

  /** Hide somebody's reply on your own post, or bring it back. Faded for you at once. */
  const handleHideReply = useCallback(async (comment: Comment) => {
    const id = comment.id;
    if (id == null) return;
    const wasHidden = comment.hiddenByCreator === true;
    setFlatComments(prev => prev.map(c => (Number(c.id) === Number(id) ? { ...c, hiddenByCreator: !wasHidden } : c)));
    try {
      const res = await hideReply(id);
      toastSuccess(res.hidden ? t("hideReply.hiddenToast") : t("hideReply.unhiddenToast"));
    } catch (error: any) {
      toastError(error?.message || t("hideReply.failed"));
    }
    await loadComments(true);
  }, [loadComments, t]);

  // Report somebody else's comment — from the menu or a screen-reader action.
  const handleReportComment = useCallback((target: Comment) => {
    if (!requireAuth) return;
    requireAuth(() => setReportTarget(target));
  }, [requireAuth]);

  // Context menu action: like
  const handleContextLike = useCallback(async (contextComment: Comment) => {
    try {
      const result = await likeComment({ commentId: contextComment.id });
      // Optimistic update in flat list
      if (result && typeof result.liked === 'boolean') {
        setFlatComments((prev) =>
          prev.map((c) =>
            c.id === contextComment.id
              ? { ...c, isLiked: result.liked, likeCount: result.likes }
              : c
          )
        );
      }
    } catch (e) {
      console.error('Failed to like comment:', e);
    }
  }, []);

  // Context menu action: dislike
  const handleContextDislike = useCallback(async (contextComment: Comment) => {
    try {
      const result = await dislikeComment({ commentId: contextComment.id });
      if (result && typeof result.disliked === 'boolean') {
        setFlatComments((prev) =>
          prev.map((c) =>
            c.id === contextComment.id
              ? { ...c, isDisliked: result.disliked, dislikeCount: result.dislikes }
              : c
          )
        );
      }
    } catch (e) {
      console.error('Failed to dislike comment:', e);
    }
  }, []);

  // Read through a ref so delete stays one stable handler. With the list as a
  // dependency every vote, reply and page rebuilt it, and each row takes it as
  // a prop, so every comment on screen rendered again for one like.
  const flatCommentsRef = useRef(flatComments);
  flatCommentsRef.current = flatComments;
  const deleteNow = useCallback(async (commentId: number) => {
    const list = flatCommentsRef.current;
    const index = list.findIndex(c => c.id === commentId);
    let end = index + 1;
    while (index >= 0 && end < list.length && list[end].depth > list[index].depth) end++;
    const removed = index >= 0 ? end - index : 1;
    updateCommentCount(String(tokenId), -removed);
    // Optimistic removal: remove the comment and all its descendants (depth > comment's depth)
    setFlatComments((prev) => {
      const idx = prev.findIndex((c) => c.id === commentId);
      if (idx === -1) return prev;
      const deleteDepth = prev[idx].depth;
      let endIdx = idx + 1;
      while (endIdx < prev.length && prev[endIdx].depth > deleteDepth) endIdx++;
      const next = [...prev];
      next.splice(idx, endIdx - idx);
      return next;
    });
    try {
      const author = index >= 0 ? list[index].address?.toLowerCase() : undefined;
      // Somebody else's comment on somebody else's post goes through the moderator route.
      const asModerator = canModerate && !!author && author !== userAddress?.toLowerCase();
      await (asModerator ? modDeleteComment(commentId) : deleteComment({ commentId }));
    } catch (e) {
      console.error('Failed to delete comment:', e);
      updateCommentCount(String(tokenId), removed);
      toastError(t('toasts.failed_to_delete_comment'));
      // Revert by reloading
      await loadComments(true);
    }
  }, [canModerate, loadComments, tokenId, userAddress]);

  // Context menu action: delete. Asks first — it is permanent, and the server
  // takes every reply under the comment with it, other people's included, so
  // one mis-tap on the menu used to erase a whole conversation.
  const handleDeleteComment = useCallback((comment: Comment) => {
    const commentId = comment.id;
    Alert.alert(
      t("governance.discussion.deleteTitle"),
      t("governance.discussion.deleteDescription"),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("common.delete"), style: "destructive", onPress: () => void deleteNow(commentId) },
      ],
    );
  }, [deleteNow, t]);

  /**
   * The rows the list actually shows, plus what each one draws.
   *
   * A thread opens with one reply. The rest are a tap away, on the last reply
   * shown — a busy post used to put fifty rows of one back-and-forth between
   * its first comment and its second, so the whole list read as one argument.
   * Expanding is per root thread and sticks until the reader collapses it.
   */
  const threadCreator = threadAuthor || postCreator?.address;
  // Comments by someone the viewer blocked leave the thread at once.
  const blockedVersion = useBlockedAuthorsVersion();
  const { visibleComments, threadMeta } = useMemo(() => {
    const totalPerRoot = new Map<number, number>();

    flatComments.forEach((c) => {
      if (!c.isReply) return;
      const root = Number(c.rootParentId);
      totalPerRoot.set(root, (totalPerRoot.get(root) ?? 0) + 1);
    });

    // The creator's answer, when there is one, is the reply a collapsed thread
    // shows — see collapsedReplyIds.
    const preview = collapsedReplyIds(
      flatComments,
      (c) => (c.isReply ? String(c.rootParentId) : undefined),
      threadCreator,
      REPLIES_SHOWN_COLLAPSED,
    );

    const onWall = (root: number) => tipWallIds.has(root) && root !== openTipId;
    let visible = orderThreads(flatComments, sort, query, threadCreator).filter((c) => {
      if (isAuthorBlocked(c.address)) return false;
      if (!c.isReply) return !onWall(Number(c.id));
      const root = Number(c.rootParentId);
      if (onWall(root)) return false;
      if (expandedCommentIds.has(root) || commentMatches(c, query)) return true;
      // Arriving from a notification means the reply itself is the destination.
      if (highlightedId != null && Number(c.id) === highlightedId) return true;
      return preview.get(String(root))?.has(String(c.id)) ?? false;
    });

    if (openTipId != null) {
      const inThread = (c: FlatComment) => Number(c.id) === openTipId || (c.isReply && Number(c.rootParentId) === openTipId);
      const opened = visible.filter(inThread);
      if (!opened.length) {
        const row = tipWallRows.find((r) => Number(r.id) === openTipId);
        if (row) opened.push({ ...row, depth: 0, isReply: false } as FlatComment);
      }
      visible = [...opened, ...visible.filter((c) => !inThread(c))];
    }

    type Meta = {
      lineAbove: boolean;
      lineBelow: boolean;
      toggleRootId?: number;
      toggleExpanded?: boolean;
      hiddenCount: number;
    };
    const meta = new Map<number, Meta>();

    // Consecutive author-thread comments are tied pfp to pfp by the thread
    // line, running through any replies between them, so the run reads as one
    // X-style thread.
    const roots = visible.filter((c) => !c.isReply);
    const joinsNext = new Set<number>();
    roots.forEach((c, i) => {
      const next = roots[i + 1];
      if (next && isAuthorThreadRoot(c, threadCreator) && isAuthorThreadRoot(next, threadCreator)) {
        joinsNext.add(Number(c.id));
      }
    });
    const joinsPrev = new Set<number>();
    roots.forEach((c, i) => {
      if (i > 0 && joinsNext.has(Number(roots[i - 1].id))) joinsPrev.add(Number(c.id));
    });

    visible.forEach((c, i) => {
      const id = Number(c.id);
      const root = c.isReply ? Number(c.rootParentId) : id;
      const next = visible[i + 1];
      const nextIsSameThread = !!next && next.isReply && Number(next.rootParentId) === root;
      const isLastOfThread = !nextIsSameThread;
      // A comment lifted to the top (pinned, tipped, answered by the creator)
      // is often older than the page, so none of its replies came with it. Its
      // own reply ids still say they exist, and without counting them the
      // thread had no control at all — "12" on the icon and no way to read
      // them. Opening it fetches them.
      const loaded = totalPerRoot.get(root) ?? 0;
      const total = loaded > 0 || c.isReply ? loaded : (c.replyIds?.length ?? 0);
      const shown = expandedCommentIds.has(root)
        ? loaded
        : Math.min(loaded, preview.get(String(root))?.size ?? 0);
      const hidden = total - shown;
      // The toggle belongs at the end of what is on screen, so it reads as the
      // continuation of the thread rather than as a note on its first line.
      const ownsToggle = isLastOfThread && total > 0 && (hidden > 0 || expandedCommentIds.has(root));

      meta.set(id, {
        lineAbove: !!c.isReply || joinsPrev.has(id),
        // The toggle sits inside this row's own body, so a row that owns it
        // ends the line rather than carrying it past its bottom edge — unless
        // the author's thread carries on below it.
        lineBelow: nextIsSameThread || (!c.isReply && loaded > 0) || (isLastOfThread && joinsNext.has(root)),
        toggleRootId: ownsToggle ? root : undefined,
        toggleExpanded: expandedCommentIds.has(root),
        hiddenCount: hidden,
      });
    });

    return { visibleComments: visible, threadMeta: meta };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flatComments, sort, query, expandedCommentIds, highlightedId, threadCreator, tipWallIds, tipWallRows, openTipId, blockedVersion]);

  // Public likes, reactions, reposts and (nameless) reports, slotted between
  // the threads by time, newest first like the comments, as lines in a live
  // chat. They never land inside a thread: only before a top-level comment.
  const { data: activityLines } = useQuery({
    queryKey: ["post-activity", String(tokenId)],
    queryFn: () => getPostActivity(tokenId),
    enabled: /^\d+$/.test(String(tokenId)),
    staleTime: 30_000,
    retry: false,
  });
  // Not above the comment someone came for either.
  const plainOrder = sort === "recent" && !query.trim() && highlightCommentId == null;
  const listRows = useMemo((): CommentRow[] => {
    if (!activityLines?.length || !plainOrder) return visibleComments;
    const queue = [...activityLines].reverse();
    const time = (at?: string) => Date.parse(at ?? "") || 0;
    const out: CommentRow[] = [];
    for (const c of visibleComments) {
      if (!c.isReply && !c.isPinned) {
        const at = time(c.createdAt as unknown as string);
        while (queue.length && time(queue[0].at) >= at) out.push({ activity: queue.shift()! });
      }
      out.push(c);
    }
    for (const line of queue) out.push({ activity: line });
    return out;
  }, [visibleComments, activityLines, plainOrder]);

  // Bring a just-sent comment in front of the reader, wherever it landed in
  // the list. The scroll waits for the keyboard to finish closing (the list
  // grows back underneath it), and its timer lives in a ref: clearing
  // landTempId re-runs this effect, and an effect cleanup used to cancel the
  // scroll before it ever ran.
  const landScrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (landTempId == null) return;
    const index = listRows.findIndex((c) => !("activity" in c) && (c.rowKey ?? c.id) === landTempId);
    setLandTempId(null);
    if (index < 0) return;
    if (landScrollTimer.current) clearTimeout(landScrollTimer.current);
    const scroll = () => {
      try { listRef.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true }); } catch {}
    };
    let sub: { remove: () => void } | null = null;
    const go = () => {
      sub?.remove();
      sub = null;
      if (landScrollTimer.current) clearTimeout(landScrollTimer.current);
      landScrollTimer.current = setTimeout(() => { landScrollTimer.current = null; scroll(); }, 60);
    };
    if (Keyboard.isVisible()) {
      sub = Keyboard.addListener("keyboardDidHide", go);
      // Fallback in case the hide event never comes.
      landScrollTimer.current = setTimeout(go, 450);
    } else {
      go();
    }
  }, [landTempId, listRows]);
  useEffect(() => () => { if (landScrollTimer.current) clearTimeout(landScrollTimer.current); }, []);

  // An opened tip card's comment sits at the top of the list.
  useEffect(() => {
    if (openTipId == null) return;
    try { listRef.current?.scrollToOffset({ offset: 0, animated: true }); } catch {}
  }, [openTipId]);

  const drawn = useAskAhead(listRows.length, loadMore, COMMENTS_AHEAD);
  const reading = useRef(false);
  const closeMenu = commentMenu.menu.close;
  const startReading = useCallback(() => {
    reading.current = true;
    closeMenu();
  }, [closeMenu]);

  const renderComment = useCallback(({ item: row, index }: { item: CommentRow; index: number }) => {
    // Opening a thread asks for one page. The rest once a finger moves it.
    if (reading.current) drawn(index);
    if ("activity" in row) return <PostActivityLine line={row.activity} onUserPress={handleUserPress} />;
    const item = row;
    const itemNumId = Number(item.id);
    const meta = threadMeta.get(itemNumId);
    return (
      // The viewer's muted words, under Conversations — see KeywordFilterGate.
      <KeywordFilterGate
        texts={[item.content]}
        own={!!userAddress && !!item.address && item.address.toLowerCase() === userAddress.toLowerCase()}
        context="thread"
      >
      <View style={{ position: "relative" }}>
        {/* Thread line. Replies are not indented — they sit flush with their
            parent and this line through the avatars carries the relationship,
            so a deep chain costs no width. Each segment runs edge to edge of
            its own row, so neighbouring rows join into one line; the avatar
            paints over the middle, and the line reads as leaving its rim.
            Kept inside the row's bounds on purpose: Android clips a child that
            hangs outside its parent. */}
        {meta?.lineAbove && (
          <View style={[threadLineStyles.above, keyboardHandled && threadLineStyles.aboveDense]} pointerEvents="none" />
        )}
        {meta?.lineBelow && (
          <View style={[threadLineStyles.below, keyboardHandled && threadLineStyles.belowDense]} pointerEvents="none" />
        )}
        <CommentItem
          comment={item}
          dense={keyboardHandled}
          postCreator={postCreator}
          isReply={item.isReply}
          onReply={handleReply}
          onTip={openTipComment}
          tipTotal={tipTotals[itemNumId]}
          viewerTipped={!!userAddress && !!tipTippers[itemNumId]?.includes(userAddress.toLowerCase())}
          onLike={handleLikeComment}
          onDislike={handleDislikeComment}
          onReact={handleReactComment}
          onShowLikers={setLikersCommentId}
          onUserPress={handleUserPress}
          onEdit={handleStartEdit}
          // Offered on the same terms as the long-press menu below.
          onPin={isOwnThread ? handlePinComment : undefined}
          onHide={isOwnThread ? handleHideReply : undefined}
          onReport={userAddress ? handleReportComment : undefined}
          onDelete={handleDeleteComment}
          canModerate={canModerate}
          onLongPress={handleCommentLongPress}
          tokenId={tokenId}
          contentType={contentType}
          repliesExpanded={!!meta?.toggleExpanded}
          onToggleReplies={
            meta?.toggleRootId != null ? () => handleToggleReplies(meta.toggleRootId!) : undefined
          }
          hiddenReplyCount={meta?.hiddenCount ?? 0}
          loadingReplies={meta?.toggleRootId != null && !!loadingRepliesMap[meta.toggleRootId]}
        />
      </View>
      </KeywordFilterGate>
    );
  }, [
    canModerate,
    threadMeta,
    keyboardHandled,
    handleReply,
    tipTotals,
    tipTippers,
    userAddress,
    handleLikeComment,
    handleDislikeComment,
    handleUserPress,
    handleStartEdit,
    isOwnThread,
    handlePinComment,
    handleReportComment,
    handleDeleteComment,
    handleCommentLongPress,
    tokenId,
    contentType,
    expandedCommentIds,
    handleToggleReplies,
    loadingRepliesMap,
    postCreator,
  ]);

  const keyExtractor = useCallback((item: CommentRow) => ("activity" in item ? `activity-${item.activity.id}` : `comment-${item.rowKey ?? item.id}`), []);

  // Comment view tracking — batch fire POST /api/comment_views when comments scroll into view
  const viewBatchRef = useRef<Set<number>>(new Set());
  // Comments already counted this mounting. Without it a comment takes a
  // fresh view every time it scrolls back into frame — the server increments
  // blindly, so the dedup has to live here.
  const viewSentRef = useRef<Set<number>>(new Set());
  const viewFlushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushCommentViews = useCallback(() => {
    if (!viewBatchRef.current.size) return;
    const ids = Array.from(viewBatchRef.current);
    viewBatchRef.current.clear();
    recordCommentViews(ids).catch(() => {});
  }, []);

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50, minimumViewTime: 500 }).current;

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: any[] }) => {
    for (const v of viewableItems) {
      const id = (v.item as FlatComment)?.id;
      const numericId = Number(id);
      // A comment still posting carries a negative temporary id; counting it
      // sent the server a view for a comment that does not exist.
      if (id == null || !Number.isFinite(numericId) || numericId <= 0) continue;
      if (viewSentRef.current.has(numericId)) continue;
      viewSentRef.current.add(numericId);
      viewBatchRef.current.add(numericId);
    }
    if (viewFlushTimer.current) clearTimeout(viewFlushTimer.current);
    viewFlushTimer.current = setTimeout(flushCommentViews, 2000);
  }).current;

  useEffect(() => () => {
    if (viewFlushTimer.current) clearTimeout(viewFlushTimer.current);
    flushCommentViews();
  }, [flushCommentViews]);

  // Who the reply goes to (or that this is an edit): the first line of the box
  // itself, so the target and the text read as one thing.
  const replyStrip = replyingTo || editingComment ? (
    <View className="flex-row items-center" style={{ minHeight: 20, marginBottom: 6 }} testID="comment-reply-tag">
      <Icon name="CornerDownLeft" size={14} color="#A6A9AC" />
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: "#A6A9AC", marginLeft: 6 }}>
        {editingComment
          ? t("comments.editingComment")
          : t("governance.discussion.replyingTo", {
              name: `@${replyingTo?.user?.displayName || replyingTo?.user?.username || t("dm.userFallback")}`,
            })}
      </Text>
      <Pressable
        onPress={cancelReplyOrEdit}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel={editingComment ? t("comments.cancelEdit") : t("comments.cancelReply")}
      >
        <Icon name="X" size={16} color="#A6A9AC" />
      </Pressable>
    </View>
  ) : null;

  return (
    <View style={{ flex: 1 }}>

      {loading ? (
        // Ends where the drawer's room does: the last shapes showed under the typing box.
        <View style={{ flex: 1, overflow: "hidden" }}><PageContentSkeleton section count={6} style={{ paddingTop: 12 }} /></View>
      ) : (
        <Animated.View ref={holdLift.ref} collapsable={false} style={[{ flex: 1, marginBottom: composerHeight + inputLift }, holdLift.style]}>
        <ListFade size={LIST_FADE} style={{ flex: 1 }}>
        <FlatList
          fadingEdgeLength={LIST_EDGE}
          nestedScrollEnabled
          disallowInterruption
          ref={listRef}
          scrollEnabled={!commentMenu.lifting}
          onScrollBeginDrag={startReading}
          data={listRows}
          renderItem={wallRows(renderComment, "comments")}
          onScrollToIndexFailed={({ index, averageItemLength }: { index: number; averageItemLength: number }) => {
            try { listRef.current?.scrollToOffset({ offset: Math.max(0, index * averageItemLength - 120), animated: true }); } catch {}
          }}
          keyExtractor={keyExtractor}
          // Full height, so the empty message sits in the middle of the space.
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingBottom: LIST_FADE }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <DeHubRefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor="#F4F4F5"
              progressBackgroundColor="#1a1a1a"
            />
          }
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          ListHeaderComponent={
            <>
            <TipWall postTotal={threadPost?.result?.minterUser?.hideBadgeAndBalance ? undefined : threadPost?.result?.totalTips} rows={tipWallRows} openId={openTipId} landedId={landedTipId} onToggle={toggleTipCard} />
            {isAssistantReplying ? (
              <View className="flex-row items-center py-3">
                <ActivityIndicator size="small" color="#8B8D90" />
                <Text style={{ color: "#8B8D90", fontSize: 13, marginLeft: 8 }}>
                  {t("comments.assistantReplying")}
                </Text>
              </View>
            ) : null}
            </>
          }
          ListEmptyComponent={
            tipWallRows.length && !loadError ? null : loadError ? (
              <View className="flex-1 items-center justify-center py-16" style={{ gap: 16 }}>
                <Text style={{ color: "#8B8D90", fontSize: 14 }}>
                  {t("comments.loadFailed")}
                </Text>
                <Pressable
                  onPress={retryLoad}
                  accessibilityRole="button"
                  className={isMinimal ? "px-5 py-2 border" : "px-5 py-2 rounded-xl bg-theme-neutrals-700"}
                  // Minimal: outline only, no fill.
                  style={isMinimal ? { borderColor: MINIMAL_TAB_LINE } : undefined}
                >
                  <Text className="text-theme-neutrals-50 font-medium">{t("common.retry")}</Text>
                </Pressable>
              </View>
            ) : (
              <View className="flex-1 items-center justify-center py-16">
                <Text style={{ color: "#8B8D90", fontSize: 14 }}>
                  {t(query.trim() ? "common.noResults" : "comments.noneYetBeFirst")}
                </Text>
              </View>
            )
          }
          onEndReached={loadMore}
          onEndReachedThreshold={PAGE_LEAD}
          ListFooterComponent={
            loadingMore ? (
              <PageContentSkeleton section round count={1} style={{ paddingVertical: 12 }} />
            ) : null
          }
          showsVerticalScrollIndicator={false}
        />
        </ListFade>
        </Animated.View>
      )}

      <DeHubRefreshMark refreshing={refreshing} />

      <View
        ref={composerKeyboard.ref}
        collapsable={false}
        onLayout={event => {
          setComposerHeight(event.nativeEvent.layout.height);
          composerKeyboard.onLayout();
        }}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          // No top border: a hairline above the "Type here" bar read as a
          // stray line across the drawer.
          // Opaque: the comment list scrolls underneath this bar, and the
          // translucent fill put scrolled text behind the input.
          // Glass uses its opaque page tone: the skin's centre colour is a 14%
          // white wash with no blur behind it here.
          backgroundColor: theme === 'glass' ? (skin?.page || '#102d32') : "#0C0C0E",
          marginBottom: inputLift,
        }}
      >
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
          <SheetFrost lift={inputLift + (keyboardHandled ? 0 : insets.bottom)} keys={keys} />
        </View>

        {/* Who may reply, when the author narrowed it. Said up front, so a
            refused reply is never the first anybody hears of it. */}
        {!!replyPolicy && replyPolicy !== "public" && !isOwnThread && !commentsDisabled && !kidsOnlyThread && !accountBanned && (
          <View
            className="flex-row items-start"
            style={{ gap: 8, paddingHorizontal: COMPOSER.gutter, paddingTop: 10 }}
            testID="reply-policy-banner"
          >
            <View style={{ marginTop: 1 }}>
              <Icon name="MessageCircle" size={14} color="#A1A1AA" />
            </View>
            <Text style={{ flex: 1, fontSize: 12, color: "#A1A1AA" }}>
              {replyPolicy === "followers"
                ? t("replyPolicy.noticeFollowers")
                : replyPolicy === "following"
                  ? t("replyPolicy.noticeFollowing")
                  : t("replyPolicy.noticeMentioned")}
            </Text>
          </View>
        )}

        {/* Common Ground: say up front that the first reply goes through the
            steps, so the sheet is not a surprise when Post is tapped. */}
        {commonGround && !isOwnThread && !commentsDisabled && !kidsOnlyThread && !accountBanned && (
          <View
            className="flex-row items-start"
            style={{ gap: 8, paddingHorizontal: COMPOSER.gutter, paddingTop: 10 }}
            testID="common-ground-banner"
          >
            <View style={{ marginTop: 1 }}>
              <Icon name="Handshake" size={14} color="#D4D4D8" />
            </View>
            <Text style={{ flex: 1, fontSize: 12, color: "#D4D4D8" }}>{t("conversation.commonGround.banner")}</Text>
          </View>
        )}

        {/* Open advice stays above the composer; AI and Send share its action column. */}
        {(coachStatus !== "idle" || aiMenu !== "closed") &&
          !commentsDisabled && !kidsOnlyThread && !accountBanned && (
          <View style={{ paddingHorizontal: COMPOSER.gutter, paddingTop: 8, gap: 6 }}>
            <CoachSuggestions
              status={coachStatus}
              flags={coachFlags}
              onDismiss={coachDismiss}
              onClear={coachReset}
              onPostAnyway={inputText.trim() && !posting ? () => { void handlePost(); } : undefined}
            />
            {!editingComment && inputText.trim().length > 0 && coachStatus !== "loading" && (
              <View style={{ gap: 6 }}>
                {aiMenu === "vibes" && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6 }}>
                    {AI_STYLE_OPTIONS.map((style) => (
                      <Pressable
                        key={style.id}
                        onPress={() => { void handleAiRewrite("style", style.id); }}
                        accessibilityRole="button"
                        style={[aiChipStyle, isMinimal && aiChipMinimal]}
                      >
                        <Text style={{ fontSize: 12, color: "#A6A9AC" }}>{t(`aiStyles.${style.id}`)}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
                <View className="flex-row justify-end flex-wrap" style={{ gap: 6 }}>
                  {aiMenu !== "closed" && coachEnabled && inputText.trim().length >= COACH_MIN_CHARS && (
                    <Pressable onPress={handleCheckTone} accessibilityRole="button" testID="coach-check-tone" className="flex-row items-center" style={[aiChipStyle, isMinimal && aiChipMinimal]}>
                      <Icon name="Gauge" size={13} color="#A6A9AC" />
                      <Text style={{ fontSize: 12, color: "#A6A9AC" }}>{t("conversation.coach.checkTone")}</Text>
                    </Pressable>
                  )}
                  {aiMenu !== "closed" && (
                    <Pressable onPress={() => setAiMenu(aiMenu === "vibes" ? "open" : "vibes")} accessibilityRole="button" className="flex-row items-center" style={[aiChipStyle, isMinimal && aiChipMinimal]}>
                      <Icon name="Palette" size={13} color="#A6A9AC" />
                      <Text style={{ fontSize: 12, color: "#A6A9AC" }}>{t("conversation.coach.changeVibe")}</Text>
                    </Pressable>
                  )}
                  {aiMenu !== "closed" && (
                    <Pressable onPress={() => { void handleAiRewrite("grammar"); }} accessibilityRole="button" className="flex-row items-center" style={[aiChipStyle, isMinimal && aiChipMinimal]}>
                      <Icon name="SpellCheck" size={13} color="#A6A9AC" />
                      <Text style={{ fontSize: 12, color: "#A6A9AC" }}>{t("conversation.coach.fixSpelling")}</Text>
                    </Pressable>
                  )}

                </View>
              </View>
            )}
          </View>
        )}

        <MentionSuggestions
          visible={mentions.showSuggestions}
          suggestions={mentions.suggestions}
          onSelect={mentions.selectMention}
          loading={mentions.loading}
        />

        {/* A banned account reads every comment on Riftn and writes none of
           them. The API refuses the write either way. */}
        {accountBanned ? (
          <View style={{ padding: COMPOSER.gutter }}>
            <BannedAccountNotice variant="line" />
          </View>
        ) : commentsDisabled ? (
          <View
            className="flex-row items-center justify-center"
            style={{ gap: COMPOSER.gap, padding: COMPOSER.gutter, minHeight: COMPOSER.control + COMPOSER.gutter * 2 }}
          >
            <Icon name="MessageSquare" size={16} color="#6F7174" />
            <Text className="text-theme-neutrals-400 text-sm">
              {t("comments.turnedOff")}
            </Text>
          </View>
        ) : kidsOnlyThread ? (
          /* Same shape as the notice above, and for a related reason: the
             thread is readable and not writable. Says WHY, because "nothing
             happens when I tap the box" is the alternative. */
          <View
            className="flex-row items-center justify-center"
            style={{ gap: COMPOSER.gap, padding: COMPOSER.gutter, minHeight: COMPOSER.control + COMPOSER.gutter * 2 }}
          >
            <Icon name="Baby" size={16} color="#6F7174" />
            <Text className="text-theme-neutrals-400 text-sm text-center">
              {t('comments.kidsOnlyThread', 'This post is for kids. Only Kids Mode can comment on it.')}
            </Text>
          </View>
        ) : recorder.isRecording ? (
          <VoiceNoteRecordingOverlay recorder={recorder} limitMs={voiceLimitMs} header={replyStrip} />
        ) : mediaAttachment && !attachedVisual ? (
          <CommentMediaPreview
            media={mediaAttachment}
            onChange={setMediaAttachment}
            onRemove={handleRemoveMedia}
            onSend={handleSendMedia}
            sending={mediaPosting}
            header={replyStrip}
          />
        ) : (
          <View>
          {attachOpen && !editingComment ? <AttachRow options={attachOptions} onDone={closeAttach} /> : null}
          {mediaAttachment && attachedVisual ? (
            <CommentMediaPreview
              media={mediaAttachment}
              onChange={setMediaAttachment}
              onRemove={handleRemoveMedia}
              onSend={handleSendMedia}
              sending={mediaPosting}
              hideSend
            />
          ) : null}
          <View style={{ padding: COMPOSER.gutter }}>
            {/* One box. Empty: one row, the field then paperclip and mic.
                Typing (or aiming a reply/edit): the text gets the full width
                on top, growing a line at a time up to five lines and then
                scrolling, with one tool row along the bottom of the box:
                paperclip (photo, video, audio, GIF, emoji) on the left,
                translate, AI and Send on the right. The box eases to each new
                height instead of jumping, and the TextInput keeps its place
                in the tree in both states, so switching never drops the keys. */}
            <Animated.View
              layout={COMPOSER_GROW}
              style={{
                flexDirection: composerOpen ? "column" : "row",
                alignItems: composerOpen ? "stretch" : "center",
                backgroundColor: isMinimal ? "transparent" : "rgba(255,255,255,0.07)",
                borderRadius: COMPOSER.radius,
                borderWidth: 1,
                borderColor: isMinimal ? MINIMAL_INPUT_LINE : "rgba(255,255,255,0.10)",
                paddingLeft: 12,
                paddingRight: composerOpen ? 12 : 4,
                paddingTop: composerOpen ? 10 : 2,
                paddingBottom: composerOpen ? 6 : 2,
                minHeight: COMPOSER.control + 4,
                // The words are in place at once while the box still grows.
                overflow: "hidden",
              }}
            >
              {replyStrip}
              <TextInput
                ref={inputRef}
                value={inputText}
                onChangeText={handleInputChange}
                onSelectionChange={mentions.handleSelectionChange}
                onContentSizeChange={growingInput.onContentSizeChange}
                scrollEnabled={growingInput.scrollEnabled}
                placeholder={
                  editingComment
                    ? t("comments.editPlaceholder")
                    : replyingTo
                      ? t("comments.replyPlaceholder")
                      : placeholder ?? t("comments.inputPlaceholder")
                }
                placeholderTextColor="#6F7174"
                style={{
                  // Beside the tools it takes the rest of the row; on top of
                  // them it spans the box. No flex basis when open: in a
                  // column a zero basis pinned the iPhone field to its floor.
                  ...(composerOpen ? { alignSelf: "stretch" as const } : { flex: 1, minWidth: 0 }),
                  color: "#F9FBFF",
                  fontSize: 15,
                  lineHeight: 20,
                  // Two lines tall once open, five lines before it scrolls.
                  ...growingInput.sizeStyle(composerOpen ? 40 : 0),
                  paddingVertical: 0,
                  // Android multiline inputs default to top-aligned text regardless
                  // of the parent's alignment.
                  textAlignVertical: inputText.length ? "top" : "center",
                }}
                maxLength={500}
                multiline
              />
              {composerOpen ? (
                <Animated.View
                  key="text-actions"
                  layout={COMPOSER_GROW}
                  style={{ flexDirection: "row", alignItems: "center", marginTop: 6, marginHorizontal: -6 }}
                >
                  {editingComment ? (
                    <Pressable
                      onPress={handleEmojiPress}
                      onTouchStart={handleEmojiTouchStart}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel={t("comments.addEmoji")}
                      style={bareTool}
                    >
                      <Icon name="Smile" size={20} color="#8B8D90" />
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={handlePickImage}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel={t("comments.attachMedia", { defaultValue: "Attach a photo, video or audio" })}
                      accessibilityState={{ expanded: attachOpen }}
                      style={bareTool}
                    >
                      <Icon name={attachOpen ? "X" : "Paperclip"} size={20} color="#8B8D90" />
                    </Pressable>
                  )}
                  {/* The mention a reply starts with is not typed text, so a
                      reply can be spoken without clearing the box first. */}
                  {!editingComment && !attachedVisual && nothingWritten ? (
                    <Pressable
                      onPress={handleStartRecording}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel={t("comments.recordVoice")}
                      testID="comment-reply-mic"
                      style={bareTool}
                    >
                      <Icon name="Mic" size={20} color="#8B8D90" />
                    </Pressable>
                  ) : null}
                  <View style={{ flex: 1 }} />
                  {/* Translate stays in the tool row while the box is open, dimmed
                      until there is text, so it can be found before typing
                      (Requests 87658128). Long press picks the language. */}
                  <Pressable
                    onPress={() => void translator.translate()}
                    onLongPress={translator.openPicker}
                    disabled={translator.busy}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={t("common.translate")}
                    testID="comment-translate"
                    style={bareTool}
                  >
                    {translator.busy ? <ActivityIndicator size="small" color="#A6A9AC" /> : <Icon name="Languages" size={19} color={inputText.trim() ? "#8B8D90" : "#52525B"} />}
                  </Pressable>
                  {!editingComment && inputText.trim().length > 0 && (
                    <Animated.View entering={TOOL_FADE_IN} exiting={TOOL_FADE_OUT}>
                      <Pressable
                        onPress={() => { closeAttach(); setAiMenu(aiMenu === "closed" ? "open" : "closed"); }}
                        disabled={aiRewriting}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        accessibilityRole="button"
                        accessibilityLabel={t("conversation.coach.aiMenu")}
                        testID="comment-ai-menu"
                        style={bareTool}
                      >
                        {aiRewriting ? <ActivityIndicator size="small" color="#A6A9AC" /> : <Icon name={aiMenu === "closed" ? "Sparkles" : "X"} size={18} color="#8B8D90" />}
                      </Pressable>
                    </Animated.View>
                  )}
                  <Pressable
                    onPress={handlePostPress}
                    // Raw touch-start arrives before the keyboard/sheet responder
                    // negotiation that can swallow onPressIn and onPress.
                    onTouchStart={handlePostTouchStart}
                    disabled={posting || mediaPosting || !(inputText.trim() || attachedVisual)}
                    accessibilityRole="button"
                    accessibilityLabel={t("comments.postComment")}
                    // A plain arrow like the tools beside it: bright once
                    // there is something to send, dim until then.
                    style={bareTool}
                  >
                    {posting || mediaPosting ? (
                      <ActivityIndicator size="small" color="#F9FBFF" />
                    ) : (
                      <Icon name="Send" size={19} color={inputText.trim() || attachedVisual ? "#F9FBFF" : "#52525B"} />
                    )}
                  </Pressable>
                </Animated.View>
              ) : (
                // Keep each mode's native controls separate: Android submits on
                // touch-down and clears the text before touch-up. Reusing the
                // Send Pressable as the mic would deliver that release here.
                <View key="attachment-actions" style={{ flexDirection: "row", alignItems: "center" }}>
                  <Pressable
                    onPress={handlePickImage}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={t("comments.attachMedia", { defaultValue: "Attach a photo, video or audio" })}
                    accessibilityState={{ expanded: attachOpen }}
                    style={bareTool}
                  >
                    <Icon name={attachOpen ? "X" : "Paperclip"} size={20} color="#8B8D90" />
                  </Pressable>
                  <Pressable
                    onPress={handleStartRecording}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={t("comments.recordVoice")}
                    style={bareTool}
                  >
                    <Icon name="Mic" size={20} color="#8B8D90" />
                  </Pressable>
                </View>
              )}
            </Animated.View>
          </View>
          </View>
        )}
      </View>

      {/* Common Ground steps, opened by the first Post of the session on a
          thread that has the mode on. Its own Post button sends the reply. */}
      <WhenOpened open={commonGroundVisible}>
        {() => (
          <CommonGroundSheet
            visible={commonGroundVisible}
            onClose={() => setCommonGroundVisible(false)}
            draft={inputText}
            onConfirm={handleCommonGroundConfirm}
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
      <WhenOpened open={gifPickerVisible}>
        {() => (
          <GifPicker
            visible={gifPickerVisible}
            onClose={handleCloseGifPicker}
            onPick={handleGifPicked}
          />
        )}
      </WhenOpened>

      <WhenOpened open={emojiPickerVisible}>
        {() => (
          <EmojiSheet
            visible={emojiPickerVisible}
            onClose={handleCloseEmojiPicker}
            onSelect={handleEmojiSelected}
          />
        )}
      </WhenOpened>

      <CommentMenuHost
        controller={commentMenu}
        tokenId={tokenId}
        keyboardInset={keys ? "auto" : inputLift}
        onReply={handleReply}
        onEdit={handleStartEdit}
        onDelete={handleDeleteComment}
        onReport={userAddress ? handleReportComment : undefined}
        onAnchor={canAnchor ? handleContextAnchor : undefined}
        onPin={isOwnThread ? handlePinComment : undefined}
        onHide={isOwnThread ? handleHideReply : undefined}
        canModerate={canModerate}
        onLike={handleContextLike}
        onDislike={handleContextDislike}
        onShowLikers={setLikersCommentId}
        onLift={holdLift.onLift}
        liftTop={holdLift.top}
      />

      {/* Report somebody else's comment. One sheet for the whole section,
          aimed at whichever comment's Report row was picked. */}
      <WhenOpened open={reportTarget !== null}>
        {() => (
          <ReportModal
            visible={reportTarget !== null}
            onClose={() => setReportTarget(null)}
            type="comment"
            commentId={reportTarget?.id}
            tokenId={tokenId}
          />
        )}
      </WhenOpened>

      {/* Tip a comment's author. Always the EVM DHB flow — comment authors
          are tipped as people, whatever chain the post lives on. */}
      <WhenOpened open={tipComment !== null}>
        {() => (
          <GlassTipSheet
            visible={tipComment !== null}
            onClose={() => setTipComment(null)}
            toAddress={tipComment?.user?.address || tipComment?.address || ""}
            tokenId={Number(tokenId) || 0}
            recipientName={
              tipComment?.user?.displayName || tipComment?.user?.username
            }
            recipientAvatar={getAvatarUrl(tipComment?.user?.avatarImageUrl)}
            tipContext="user"
            commentId={tipComment ? Number(tipComment.id) : undefined}
            onSuccess={(amount) => {
              if (tipComment) bumpTipTotal(Number(tipComment.id), amount);
            }}
          />
        )}
      </WhenOpened>

      <WhenOpened open={likersCommentId !== null}>
        {() => (
          <CommentLikersSheet
            visible={likersCommentId !== null}
            onClose={() => setLikersCommentId(null)}
            commentId={likersCommentId}
          />
        )}
      </WhenOpened>
    </View>
  );
};

export const CommentSection = memo(function CommentSection(props: CommentSectionProps) {
  usePerfProbe("CommentSection");
  const user = useUser();
  const account = user?.walletAddress || user?.address || 'signed-out';
  return <CommentSectionComponent key={`${account.toLowerCase()}:${props.tokenId}`} {...props} />;
});
export default CommentSection;

const aiChipStyle = { gap: 6, paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.06)" } as const;
const aiChipMinimal = { backgroundColor: "transparent", borderWidth: 1, borderColor: MINIMAL_INPUT_LINE } as const;
