import CommentsSkeleton from "../components/Feed/CommentsSkeleton";
import { openWebPurchase } from "../components/common/WebPurchaseLink";
import { DIGITAL_PURCHASES_ENABLED, IS_APP_STORE_BUILD, purchaseOfferVisible } from "../config/storefront";
import { useDraftState } from "../hooks/useDraftState";
import { CommentLoadError } from '../components/Comments/CommentLoadError';
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
/**
 * GovernanceProposalScreen
 * ========================
 * One proposal and the discussion under it — native twin of web's
 * /app/governance/:proposalId. The card reads as it does on the board; below
 * it, the threaded discussion is where follow-up questions get asked before
 * the vote. Replies sit one level deep under their root comment with a thread
 * line through the avatars, the same treatment web gives them.
 *
 * `commentId` is a notification's deep link to one comment: its thread is
 * opened, the row is lit, and the list scrolls to the discussion.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  Dimensions,
} from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { TFunction } from "i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageSection } from "../components/page/PageKit";
import Avatar from "../components/common/Avatar";
import PersonAvatar from "../components/common/PersonAvatar";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { getAvatarUrl } from "../libs/misc";
import AccountBadge from "../components/common/AccountBadge";
import FocusAnchor from "../components/common/FocusAnchor";
import TranslateButton from "../components/ui/TranslateButton";
import { useTranslation as useAutoTranslate } from "../hooks/useTranslation";
import { formatCompactNumber } from "../libs";
import { useUser, useAuthState } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { useKeyboardRide } from "../hooks/useKeyboardRide";
import { ScreenNames } from "../navigation/ScreenNames";
import {
  useGovernanceProposal,
  useProposalDiscussion,
  useSubmitProposalComment,
  useDeleteProposalComment,
  useMyProposalVote,
  useMyProposalOption,
  useVoteOnProposal,
  type ProposalComment,
  type ProposalThread,
} from "../hooks/useGovernanceDiscussion";
import { isMultipleChoice, isProposalNumber, isVotingOpen, needsOwnBadge } from "../services/governance.service";
import ProposalOptionsList from "../components/Governance/ProposalOptionsList";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import RepostShareSheet from "../components/Home/RepostShareSheet";
import { getProposalRepostState, toggleProposalRepost } from "../services/repost.service";
import { SHARE_ORIGIN } from "../libs/dehub-links";
import { copyToClipboard } from "../libs/clipboard.utils";
import { toastError, toastSuccess } from "../libs/toast";
import { openMessageReport } from "../components/common/MessageReportHost";
import { ConfirmTick } from "../components/ui/ConfirmTick";
import { haptic } from "../libs/haptics";
import { usePersonHandle } from "../hooks/usePersonName";
import { errorLine } from "../libs/friendly-error";

const COMMENT_MAX = 500;
/** Replies shown before a thread collapses behind "Show N more replies". */
const VISIBLE_REPLIES = 1;

function timeAgo(iso: string, t: TFunction): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return t("governance.justNow");
  const m = Math.floor(s / 60);
  if (m < 60) return t("governance.minutesAgo", { count: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("governance.hoursAgo", { count: h });
  const d = Math.floor(h / 24);
  if (d < 30) return t("governance.daysAgo", { count: d });
  return t("governance.monthsAgo", { count: Math.floor(d / 30) });
}


// ── Comment row ─────────────────────────────────────────────────────────────

const CommentRow: React.FC<{
  comment: ProposalComment;
  isOwn: boolean;
  isProposalAuthor: boolean;
  highlighted: boolean;
  threadLineAbove?: boolean;
  threadLineBelow?: boolean;
  onReply: (comment: ProposalComment) => void;
  onDelete: (comment: ProposalComment) => void;
  /** Signed-in viewers, on somebody else's comment. */
  onReport?: (comment: ProposalComment) => void;
  onHighlightMeasured?: (windowY: number, height: number) => void;
}> = ({ comment, isOwn, isProposalAuthor, highlighted, threadLineAbove, threadLineBelow, onReply, onDelete, onReport, onHighlightMeasured }) => {
  const { t } = useTranslation();
  const { showUserProfile } = useUserProfileSheet();
  const name = usePersonHandle(comment.wallet_address, comment);
  // Same translate line as post comments: auto when the reader has it on,
  // otherwise one tap.
  const translationTexts = useMemo(() => ({ content: comment.content || "" }), [comment.content]);
  const translation = useAutoTranslate(translationTexts, undefined, true, true);
  const body = translation.isTranslated ? (translation.translatedTexts.content || comment.content) : comment.content;

  return (
    <FocusAnchor active={highlighted} onMeasured={onHighlightMeasured}>
    <Pressable
      onPress={() => onReply(comment)}
      style={styles.commentRow}
      accessibilityRole="button"
      accessibilityLabel={t("governance.discussion.reply")}
    >
      {/* Thread line: replies share their parent's left edge, and the line
          through the avatars is what says they belong together. */}
      {threadLineAbove && <View style={styles.threadLineAbove} />}
      {threadLineBelow && <View style={styles.threadLineBelow} />}
      <Pressable
        onPress={() => showUserProfile?.(comment.username || comment.wallet_address)}
        style={{ flexShrink: 0 }}
      >
        <Avatar uri={getAvatarUrl(comment.avatar)} size={28} name={comment.username || comment.wallet_address} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.commentHead}>
          {/* Name and badge in their own row so the badge keeps the 2px it
              has beside a name everywhere else. */}
          <View style={styles.commentAuthorRow}>
            <Text style={styles.commentAuthor} numberOfLines={1}>{name}</Text>
            <AccountBadge lookupId={comment.username || comment.wallet_address} size={13} lineHeight={16} />
          </View>
          {isProposalAuthor && (
            <View style={styles.authorChip}>
              <Text style={styles.authorChipText}>{t("governance.discussion.authorChip")}</Text>
            </View>
          )}
          <Text style={styles.commentTime}>{timeAgo(comment.created_at, t)}</Text>
          {!!comment.updated_at && <Text style={styles.commentEdited}>{t("governance.discussion.edited")}</Text>}
        </View>
        <Text style={styles.commentBody}>{body}</Text>
        {translation.shouldShow && (
          <TranslateButton
            isTranslated={translation.isTranslated}
            isLoading={translation.isLoading}
            detectedLanguage={translation.sourceLang}
            onTranslate={translation.handleTranslate}
            onShowOriginal={translation.handleShowOriginal}
          />
        )}
        <View style={styles.commentActions}>
          <Pressable
            onPress={() => onReply(comment)}
            hitSlop={8}
            style={styles.commentAction}
            accessibilityRole="button"
            accessibilityLabel={t("governance.discussion.reply")}
          >
            <Icon name="MessageSquare" size={14} color="#D4D4D8" />
            <Text style={styles.commentActionText}>{t("governance.discussion.reply")}</Text>
          </Pressable>
          {isOwn && (
            <Pressable
              onPress={() => onDelete(comment)}
              hitSlop={8}
              style={styles.commentAction}
              accessibilityRole="button"
              accessibilityLabel={t("common.delete")}
            >
              <Icon name="Trash2" size={14} color="#808089" />
            </Pressable>
          )}
          {!isOwn && !!onReport && (
            <Pressable
              onPress={() => onReport(comment)}
              hitSlop={8}
              style={styles.commentAction}
              accessibilityRole="button"
              accessibilityLabel={t("comments.reportComment")}
            >
              <Icon name="Flag" size={14} color="#808089" />
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
    </FocusAnchor>
  );
};

// ── Screen ──────────────────────────────────────────────────────────────────

export default function GovernanceProposalScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  // The link's key: the public number web shares (/app/governance/1) or a
  // legacy uuid. Everything below works on the uuid once the row is in.
  const proposalKey: string | undefined = route.params?.proposalId;
  const focusedCommentId: string | undefined = route.params?.commentId;
  // The comment box is docked under the discussion and rides the keyboard, as
  // on the post page and in DMs. Inside the scroll, under a
  // KeyboardAvoidingView, the screen pan lifted it a second time: the box sat
  // behind the keys and the screen slid off into black.
  // The reply box goes up and down with the keys, and the page above gives way.
  const { ref: composerRef, lift: keysLift } = useKeyboardRide("proposal");
  const composerRide = useAnimatedStyle(() => ({ marginBottom: keysLift.value }));

  const user = useUser() as any;
  const { isSignedIn, needsUsername } = useAuthState();
  const isAuthed = isSignedIn && !needsUsername;
  const myWallet: string = (user?.walletAddress || user?.address || "").toLowerCase();

  const { data: proposal, isLoading, isError, refetch } = useGovernanceProposal(proposalKey);
  const proposalId: string | undefined = proposal?.id ?? (isProposalNumber(proposalKey) ? undefined : proposalKey);
  const { data: threads = [], isLoading: threadsLoading, isError: threadsError,
    isFetching: threadsFetching, refetch: refetchThreads } = useProposalDiscussion(proposalId);
  const submitComment = useSubmitProposalComment();
  const deleteComment = useDeleteProposalComment();
  const { data: myVote = 0 } = useMyProposalVote(isAuthed ? proposalId : null);
  const multiple = isMultipleChoice(proposal);
  const { data: myOption = null } = useMyProposalOption(isAuthed ? proposalId : null, multiple);
  const vote = useVoteOnProposal();

  const [draft, setDraft] = useSurfaceDraft("screens/GovernanceProposalScreen.tsx:draft", "");
  const [replyTo, setReplyTo] = useDraftState<ProposalComment | null>(`proposal:${proposalId}:reply`, null);
  const replyToName = usePersonHandle(replyTo?.wallet_address, replyTo);
  const authorHandle = usePersonHandle(proposal?.author_wallet_address, { username: proposal?.author_username });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const scrollRef = useRef<ScrollView>(null);
  const inputRef = useRef<TextInput>(null);
  const discussionY = useRef(0);
  const scrolledToFocus = useRef(false);
  const scrollOffsetRef = useRef(0);
  // Lands the linked comment itself a third of the way down the screen; the
  // jump to the discussion's top above is only the first step toward it.
  const scrollToFocusedComment = useCallback((windowY: number, height: number) => {
    const target = scrollOffsetRef.current + windowY - Dimensions.get("window").height * 0.35 + height / 2;
    if (target > 0) scrollRef.current?.scrollTo({ y: target, animated: true });
  }, []);

  // A thread holding the linked comment opens itself, or the row the
  // notification was about would sit behind "Show N more replies".
  useEffect(() => {
    if (!focusedCommentId || threads.length === 0) return;
    const owner = threads.find(
      (thread) => thread.comment.id === focusedCommentId || thread.replies.some((r) => r.id === focusedCommentId),
    );
    if (owner) setExpanded((prev) => new Set(prev).add(owner.comment.id));
    if (!scrolledToFocus.current && discussionY.current > 0) {
      scrolledToFocus.current = true;
      scrollRef.current?.scrollTo({ y: discussionY.current, animated: true });
    }
  }, [focusedCommentId, threads]);

  const handleReply = useCallback(
    (comment: ProposalComment) => {
      if (!isAuthed) {
        navigation.navigate(ScreenNames.SignIn);
        return;
      }
      setReplyTo(comment);
      // Every reply that threads on this platform carries the "@name " prefix,
      // so the ones that read like replies and the ones that are replies match.
      const prefix = comment.username ? `@${comment.username} ` : "";
      setDraft((current) => (current.startsWith(prefix) ? current : prefix + current));
      inputRef.current?.focus();
    },
    [isAuthed, navigation, setDraft, setReplyTo],
  );

  const confirmDelete = useCallback(
    (comment: ProposalComment) => {
      if (!proposalId) return;
      Alert.alert(t("governance.discussion.deleteTitle"), t("governance.discussion.deleteDescription"), [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: () => deleteComment.mutate({ commentId: comment.id, proposalId }),
        },
      ]);
    },
    [deleteComment, proposalId, t],
  );

  // Discussion comments live in Supabase, so a report reaches moderators as
  // one on the author with the comment attached (App Review 1.2).
  const reportComment = useCallback(
    (comment: ProposalComment) =>
      openMessageReport({
        userId: comment.wallet_address,
        userName: comment.username || undefined,
        where: `Governance proposal comment ${proposalId ?? ""}`.trim(),
        messageId: comment.id,
        text: comment.content,
      }),
    [proposalId],
  );

  const send = useCallback(() => {
    const content = draft.trim();
    if (!content || submitComment.isPending || !proposalId) return;
    if (!isAuthed) {
      navigation.navigate(ScreenNames.SignIn);
      return;
    }
    const parent = replyTo;
    submitComment.mutate(
      { proposalId, content, parentId: parent?.id ?? null },
      {
        onSuccess: () => {
          if (parent) setExpanded((prev) => new Set(prev).add(parent.parent_id ?? parent.id));
          setDraft.complete(draft, "");
          setReplyTo.complete(replyTo, null);
        },
      },
    );
  }, [draft, submitComment, proposalId, isAuthed, navigation, replyTo, setDraft, setReplyTo]);

  const totalComments = useMemo(
    () => threads.reduce((sum, thread) => sum + 1 + thread.replies.length, 0),
    [threads],
  );

  const renderThread = (thread: ProposalThread) => {
    const isExpanded = expanded.has(thread.comment.id);
    const shown = isExpanded ? thread.replies : thread.replies.slice(0, VISIBLE_REPLIES);
    const hidden = thread.replies.length - shown.length;
    const authorAddr = proposal?.author_wallet_address.toLowerCase() ?? "";
    const rowFor = (comment: ProposalComment, lines: { above?: boolean; below?: boolean }) => (
      <CommentRow
        key={comment.id}
        comment={comment}
        isOwn={!!myWallet && myWallet === comment.wallet_address.toLowerCase()}
        isProposalAuthor={comment.wallet_address.toLowerCase() === authorAddr}
        highlighted={comment.id === focusedCommentId}
        threadLineAbove={lines.above}
        threadLineBelow={lines.below}
        onReply={handleReply}
        onDelete={confirmDelete}
        onReport={isAuthed ? reportComment : undefined}
        onHighlightMeasured={scrollToFocusedComment}
      />
    );
    return (
      <View key={thread.comment.id}>
        {rowFor(thread.comment, { below: shown.length > 0 })}
        {shown.map((reply, i) =>
          rowFor(reply, { above: true, below: i < shown.length - 1 || hidden > 0 }),
        )}
        {hidden > 0 && (
          <Pressable
            onPress={() => setExpanded((prev) => new Set(prev).add(thread.comment.id))}
            style={styles.showMore}
            accessibilityRole="button"
          >
            <View style={styles.showMoreElbowUp} />
            <View style={styles.showMoreElbow} />
            <Text style={styles.showMoreText}>
              {t("governance.discussion.showMoreReplies", { count: hidden })}
            </Text>
          </Pressable>
        )}
      </View>
    );
  };

  // Repost / quote, like a post. A quote is a post carrying the proposal's
  // link, which every feed renders as a proposal card.
  const queryClient = useQueryClient();
  const [shareOpen, setShareOpen] = useState(false);
  const repostKey = ["proposal-repost", proposalId, isAuthed ? myWallet : null];
  const { data: repostState } = useQuery({
    queryKey: repostKey,
    queryFn: () => getProposalRepostState(proposalId!, isAuthed),
    enabled: !!proposalId,
    staleTime: 30_000,
    retry: false,
  });
  const reposted = !!repostState?.reposted;
  const repostCount = repostState?.count ?? 0;
  const proposalUrl = proposalId ? `${SHARE_ORIGIN}/app/governance/${proposal?.proposal_number ?? proposalId}` : "";
  const toggleRepost = useCallback(() => {
    if (!proposalId || !proposal) return;
    if (!isAuthed) {
      navigation.navigate(ScreenNames.SignIn);
      return;
    }
    const previous = { count: repostCount, reposted };
    const next = { count: Math.max(0, repostCount + (reposted ? -1 : 1)), reposted: !reposted };
    queryClient.setQueryData(repostKey, next);
    if (next.reposted) toastSuccess(t("toasts.reposted"));
    toggleProposalRepost(proposalId, { title: proposal.title, author: proposal.author_wallet_address })
      .then((res) => queryClient.setQueryData(repostKey, { count: Number(res?.repostCount) || 0, reposted: !!res?.reposted }))
      .catch(() => {
        queryClient.setQueryData(repostKey, previous);
        toastError(previous.reposted ? t("feedCard.removeRepostFailed") : t("toasts.failed_to_repost"));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposalId, proposal, isAuthed, navigation, repostCount, reposted, queryClient, myWallet, t]);
  const quoteProposal = useCallback(() => {
    if (!isAuthed) {
      navigation.navigate(ScreenNames.SignIn);
      return;
    }
    navigation.navigate(ScreenNames.Upload, { initialText: proposalUrl });
  }, [isAuthed, navigation, proposalUrl]);

  const forW = proposal?.like_count || 0;
  const againstW = proposal?.dislike_count || 0;
  const total = forW + againstW;
  const forPct = total > 0 ? Math.round((forW / total) * 100) : 0;
  const againstPct = total > 0 ? 100 - forPct : 0;
  const votingOpen = !!proposal && isVotingOpen(proposal);
  const [cheer, setCheer] = useState(0);
  const onVote = (voteType: 1 | -1, optionIndex?: number) => {
    if (!proposalId || vote.isPending) return;
    if (!isAuthed) {
      navigation.navigate(ScreenNames.SignIn);
      return;
    }
    haptic.tap();
    setCheer((taps) => taps + 1);
    vote.mutate(
      { proposalId, voteType, optionIndex },
      {
        onError: (error) => {
          if (!needsOwnBadge(error)) return;
          // The App Store build never says tokens unlock a vote, nor where to get them.
          if (IS_APP_STORE_BUILD) {
            Alert.alert(t("storefront.unavailable"));
            return;
          }
          // The server's reason says whether the badge is lent; the button
          // takes them to buying DHB, which is how they get a vote.
          Alert.alert(t("governance.holdTokensToVote"), errorLine(error), purchaseOfferVisible() ? [
            { text: t("common.cancel"), style: "cancel" },
            { text: t("paywall.buyDhb"), onPress: () => (DIGITAL_PURCHASES_ENABLED ? navigation.navigate(ScreenNames.Dpay, { initialTab: "buy" }) : openWebPurchase("/app/buy")) },
          ] : [{ text: t("common.ok", { defaultValue: "OK" }) }]);
        },
      },
    );
  };
  const authorName = proposal
    ? proposal.author_username || authorHandle.replace(/^@/, "")
    : "";

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={t("governance.title")}
        icon="governance"
      />

      {isLoading ? (
        <PageContentSkeleton shape="article" count={4} />
      ) : isError || !proposal ? (
        <PageEmpty
          icon="governance"
          title={t("governance.loadFailed")}
          action={<KitButton variant="quiet" label={t("common.retry")} onPress={() => refetch()} />}
        />
      ) : (
        <>
          <ScrollView
            ref={scrollRef}
            onScroll={(e) => { scrollOffsetRef.current = e.nativeEvent.contentOffset.y; }}
            scrollEventThrottle={64}
            contentContainerStyle={{ paddingBottom: 16, paddingTop: 4 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Proposal card, as the board shows it, with the whole description. */}
            <PageSection style={styles.card}>
              <View style={styles.authorRow}>
                <PersonAvatar person={{ username: proposal.author_username, address: proposal.author_wallet_address }} uri={getAvatarUrl(proposal.author_avatar)} size={28} name={authorName} />
                <View style={styles.authorNameRow}>
                  <Text style={styles.authorName} numberOfLines={1}>@{authorName}</Text>
                  <AccountBadge lookupId={proposal.author_username || proposal.author_wallet_address} size={13} lineHeight={17} />
                </View>
                <Text style={styles.time}>{timeAgo(proposal.created_at, t)}</Text>
              </View>

              <Text style={styles.cardTitle}>{proposal.title}</Text>
              {!!proposal.description && <Text style={styles.cardDesc}>{proposal.description}</Text>}

              {votingOpen && <Text style={styles.cardDesc}>{t("governance.freeVoting")}</Text>}

              {multiple ? (
                <View style={{ marginTop: 4 }}>
                  <ProposalOptionsList
                    proposal={proposal}
                    myOption={myOption}
                    onVote={(i) => onVote(1, i)}
                    disabled={!votingOpen}
                    cheer={cheer}
                  />
                </View>
              ) : (
              <>
              <View style={styles.barTrack}>
                <View style={[styles.barFor, { flex: total > 0 ? forW : 1 }]} />
                <View style={[styles.barAgainst, { flex: total > 0 ? againstW : 1 }]} />
              </View>
              <View style={styles.pctRow}>
                <Text style={styles.forText}>{forPct}% {t("governance.forLabel")}</Text>
                <Text style={styles.againstText}>{againstPct}% {t("governance.againstLabel")}</Text>
              </View>
              </>
              )}

              {votingOpen && !multiple && (
                <View style={styles.voteRow}>
                  {([1, -1] as const).map((side) => {
                    const chosen = myVote === side;
                    return (
                      <Pressable
                        key={side}
                        onPress={() => onVote(side)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: chosen }}
                        accessibilityLabel={side === 1 ? t("governance.forLabel") : t("governance.againstLabel")}
                        style={styles.voteKey}
                      >
                        {/* The fill sits inside: the theme repaints a pressable's own background. */}
                        <View style={[styles.voteBtn, chosen && styles.voteBtnChosen]}>
                          {chosen ? (
                            <ConfirmTick cheer={cheer} sparks={false} color="#010305" />
                          ) : (
                            <Icon
                              name={side === 1 ? "ThumbsUp" : "ThumbsDown"}
                              size={15}
                              color="#FFFFFF"
                            />
                          )}
                          <Text style={[styles.voteBtnText, chosen && styles.voteBtnTextChosen]}>
                            {side === 1 ? t("governance.forLabel") : t("governance.againstLabel")}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <View style={styles.metaRow}>
                {!multiple && (
                  <>
                <View style={styles.metaItem}>
                  <Icon name="ThumbsUp" size={13} color="#F4F4F5" />
                  <Text style={styles.metaText}>{formatCompactNumber(forW)}</Text>
                </View>
                <View style={styles.metaItem}>
                  <Icon name="ThumbsDown" size={13} color="#F4F4F5" />
                  <Text style={styles.metaText}>{formatCompactNumber(againstW)}</Text>
                </View>
                  </>
                )}
                <View style={styles.metaItem}>
                  <Icon name="MessageCircle" size={13} color="#808089" />
                  <Text style={styles.metaText}>{formatCompactNumber(proposal.comment_count || 0)}</Text>
                </View>
                <Pressable
                  onPress={() => setShareOpen(true)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t("feedCard.repostAndShare")}
                  accessibilityState={{ selected: reposted }}
                  style={styles.metaItem}
                >
                  <Icon name="Repeat2" size={13} color="#F4F4F5" strokeWidth={reposted ? 2.6 : 2} />
                  <Text style={styles.metaText}>{formatCompactNumber(repostCount)}</Text>
                </Pressable>
              </View>
            </PageSection>

            {/* Discussion */}
            <View onLayout={(e) => { discussionY.current = e.nativeEvent.layout.y; }}>
            <PageSection title={t("governance.discussion.title")} style={styles.card}>

              {threadsError && <CommentLoadError isFetching={threadsFetching} onRetry={() => { void refetchThreads(); }} />}
              {threadsLoading ? (
                <CommentsSkeleton />
              ) : totalComments === 0 ? (
                !threadsError && <Text style={styles.noComments}>{t("governance.discussion.empty")}</Text>
              ) : (
                threads.map(renderThread)
              )}
            </PageSection>
            </View>
          </ScrollView>
          <Animated.View
            ref={composerRef}
            collapsable={false}
            style={[styles.composerDock, composerRide]}
          >
            {replyTo && (
              <View style={styles.replyingBar}>
                <Text style={styles.replyingText} numberOfLines={1}>
                  {t("governance.discussion.replyingTo", {
                    name: replyToName,
                  })}
                </Text>
                <Pressable
                  onPress={() => setReplyTo.complete(replyTo, null)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.cancel")}
                >
                  <Icon name="X" size={14} color="#808089" />
                </Pressable>
              </View>
            )}

            {isAuthed ? (
              <View style={styles.composer}>
                <TextInput
                  ref={inputRef}
                  value={draft}
                  onChangeText={(v) => setDraft(v.slice(0, COMMENT_MAX))}
                  placeholder={replyTo ? t("governance.discussion.writeReply") : t("governance.addComment")}
                  placeholderTextColor="#52525B"
                  style={styles.composerInput}
                  multiline
                />
                <Pressable
                  onPress={send}
                  disabled={!draft.trim() || submitComment.isPending}
                  accessibilityRole="button"
                  accessibilityLabel={t("governance.addComment")}
                  style={[styles.sendBtn, (!draft.trim() || submitComment.isPending) && styles.sendBtnDisabled]}
                >
                  {submitComment.isPending ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Icon name="Send" size={14} color="#FFFFFF" />
                  )}
                </Pressable>
              </View>
            ) : (
              <Pressable onPress={() => navigation.navigate(ScreenNames.SignIn)} style={styles.signInBar}>
                <Text style={styles.signInText}>{t("governance.discussion.signInToComment")}</Text>
              </Pressable>
            )}
          </Animated.View>
        </>
      )}
      <RepostShareSheet
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        isReposted={reposted}
        onRepost={toggleRepost}
        onUndoRepost={toggleRepost}
        onQuote={quoteProposal}
        onCopyLink={() => {
          copyToClipboard(proposalUrl);
          toastSuccess(t("feedCard.linkCopied"));
        }}
        shareUrl={proposalUrl}
        shareText={proposal?.title}
        quoteCount={0}
        repostCount={repostCount}
      />
    </View>
  );
}

const GLASS_BG = "rgba(255,255,255,0.10)";
const GLASS_BORDER = "rgba(255,255,255,0.30)";
const THREAD_LINE = "rgba(255,255,255,0.20)";
/** Avatar centre: the row's 14pt inset + half the 28pt avatar. */
const THREAD_X = 14 + 14;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  card: { gap: 8 },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  authorNameRow: { flex: 1, flexDirection: "row", alignItems: "center", minWidth: 0 },
  authorName: { flexShrink: 1, minWidth: 0, color: "#D4D4D8", fontSize: 13, fontWeight: "600" },
  time: { color: "#A1A1AA", fontSize: 12 },
  cardTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700", lineHeight: 21 },
  cardDesc: { color: "#A1A1AA", fontSize: 13, lineHeight: 19 },
  barTrack: {
    flexDirection: "row",
    height: 6,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.06)",
    marginTop: 4,
  },
  barFor: { backgroundColor: "#F4F4F5" },
  barAgainst: { backgroundColor: "#808089" },
  pctRow: { flexDirection: "row", justifyContent: "space-between" },
  forText: { color: "#F4F4F5", fontSize: 12, fontWeight: "600" },
  againstText: { color: "#8B8D90", fontSize: 12, fontWeight: "600" },
  voteRow: { flexDirection: "row", gap: 10, marginTop: 6 },
  voteKey: { flex: 1 },
  voteBtn: {
    height: 40,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: GLASS_BG,
    borderWidth: 1,
    borderColor: GLASS_BORDER,
  },
  voteBtnChosen: { backgroundColor: "#F4F4F5", borderColor: "#F4F4F5" },
  voteBtnText: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "600" },
  voteBtnTextChosen: { color: "#010305" },
  metaRow: { flexDirection: "row", gap: 16, marginTop: 2 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  metaText: { color: "#A1A1AA", fontSize: 12 },

  noComments: { color: "#808089", fontSize: 12, textAlign: "center", paddingVertical: 8 },

  commentRow: { flexDirection: "row", gap: 10, paddingVertical: 6, marginHorizontal: -14, paddingHorizontal: 14, borderRadius: 8 },
  threadLineAbove: { position: "absolute", left: THREAD_X, top: 0, height: 6 + 14, width: 1, backgroundColor: THREAD_LINE },
  threadLineBelow: { position: "absolute", left: THREAD_X, top: 6 + 14, bottom: 0, width: 1, backgroundColor: THREAD_LINE },
  commentHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  commentAuthorRow: { flexDirection: "row", alignItems: "center", flexShrink: 1, minWidth: 0 },
  commentAuthor: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "600", flexShrink: 1, minWidth: 0 },
  authorChip: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    flexShrink: 0,
  },
  authorChipText: { color: "rgba(255,255,255,0.75)", fontSize: 9, fontWeight: "600" },
  commentTime: { color: "#808089", fontSize: 10, flexShrink: 0 },
  commentEdited: { color: "#52525B", fontSize: 10, flexShrink: 0 },
  commentBody: { color: "#D4D4D8", fontSize: 13, lineHeight: 18, marginTop: 2 },
  commentActions: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 6 },
  commentAction: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 20 },
  commentActionText: { color: "#D4D4D8", fontSize: 11, fontWeight: "500" },

  showMore: { flexDirection: "row", alignItems: "center", height: 30, paddingLeft: 38, marginBottom: 2 },
  showMoreElbowUp: { position: "absolute", left: THREAD_X - 14, top: 0, height: 15, width: 1, backgroundColor: THREAD_LINE },
  showMoreElbow: { position: "absolute", left: THREAD_X - 14, top: 15, width: 18, height: 1, backgroundColor: THREAD_LINE },
  showMoreText: { color: "#A1A1AA", fontSize: 12 },

  composerDock: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.10)",
  },
  replyingBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 },
  replyingText: { color: "#A1A1AA", fontSize: 12, flex: 1 },

  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  composerInput: {
    flex: 1,
    minHeight: 36,
    maxHeight: 110,
    color: "#FFFFFF",
    fontSize: 13,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: GLASS_BG,
    borderWidth: 1,
    borderColor: GLASS_BORDER,
  },
  sendBtnDisabled: { opacity: 0.3 },
  signInBar: {
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    paddingVertical: 10,
    alignItems: "center",
  },
  signInText: { color: "#A1A1AA", fontSize: 12.5, fontWeight: "500" },
});
