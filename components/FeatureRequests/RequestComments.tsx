/**
 * Requests board comments
 * =======================
 * The thread under a request card, drawn by the post thread's own row
 * (components/Comments/CommentItem): same avatar, badge, reaction tray, media,
 * link cards, long-press menu and likers sheet. Replies thread one visible
 * level deep with the same line through the avatars. The composer takes what
 * a post comment takes: text with @mentions, a photo, video or audio file, a
 * GIF or an emoji. The mic dictates into the box; it never sends audio.
 *
 * Data lives in Supabase (hooks/useFeatureRequestThread), shared with web.
 */
import FocusAnchor from "../common/FocusAnchor";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import Icon from "../ui/Icon";
import CommentItem from "../Comments/CommentItem";
import CommentMediaPreview, { CommentPhotoTile, PHOTO_TILE_SIZE, type MediaAttachment } from "../Comments/CommentMediaPreview";
import CommentMenuHost, { useCommentMenu } from "../Comments/CommentMenuHost";
import CommentLikersSheet from "../Comments/CommentLikersSheet";
import LoadErrorState from "../ui/LoadErrorState";
import { useCommentAttachPicker } from "../Comments/useCommentAttachPicker";
import { useDictation } from "./HoldToTalkButton";
import { useUser } from "../../context/AuthContext";
import { COMPOSER, composerStyles } from "../Comments/composerLayout";
import { gifAttachment, isGiphyGif } from "../../libs/gif-attachment";
import { pastedGif } from "../../libs/pasted-gif";
import GifPicker from "../DM/GifPicker";
import WhenOpened from "../ui/WhenOpened";
import GlassTipSheet from "../Tip/GlassTipSheet";
import { useRequestCommentTips } from "../../hooks/useRequestCommentTips";
import { commentTipKey, emitPostTipped } from "../../libs/tip-events";
import { isAssistantAddress } from "../../libs/assistant";
import EmojiSheet from "../Upload/EmojiSheet";
import MentionSuggestions from "../common/MentionSuggestions";
import type { TranslateToggle } from "../ui/TranslateButton";
import { languageLabel, useComposeTranslate } from "../../hooks/useComposeTranslate";
import LanguageSelectModal from "../Settings/LanguageSelectModal";
import { toastError, toastWarning } from "../../libs/toast";
import { useMentions } from "../../hooks/useMentions";
import { useGrowingTextInput } from "../../hooks/useGrowingTextInput";
import { useSurfaceDraft } from "../../hooks/useSurfaceDraft";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { openMessageReport } from "../common/MessageReportHost";
import {
  commentNumber,
  featureLikersLoader,
  useFeatureRequestThread,
  useFeatureThreadActions,
} from "../../hooks/useFeatureRequestThread";
import type { Comment } from "../../services/nft.service";
import { personName, personHandle } from "../../libs/person-name";

/** The Requests reply box's own Translate language: English unless changed. */
const REQUEST_TRANSLATE_KEY = "riftn.requests.translateTo";
import type { PostReaction } from "../../libs/reactions";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import { dropReplyMention } from "../../libs/reply-mention";
import { foldPhotoFollowUps, withPhotoGrid } from "../../libs/comment-photo-groups";
import PageContentSkeleton from "../common/PageContentSkeleton";

/** Replies shown under a comment before "Show N more". */
const VISIBLE_REPLIES = 1;

interface Props {
  featureId: string;
  featureTitle: string;
  authorAddress: string;
  isAuthed: boolean;
  /** A comment a notification pointed at — ringed and its thread opened. */
  highlightCommentId?: string | null;
  /** Where that comment landed on screen, so the list can scroll it into view. */
  onHighlightMeasured?: (windowY: number, height: number) => void;
  /** Where the comment just posted landed, so the list can show it. */
  onPostedMeasured?: (windowY: number, height: number) => void;
  /** Private request: only its poster and the team can read the thread. */
  isPrivate?: boolean;
}

/** Build threads hold long write-ups, so a reply can run well past a post comment. */
const MAX_REPLY_LENGTH = 20_000;
/** Photos one reply can carry; past the first they post as replies under it. */
const MAX_REPLY_PHOTOS = 6;

const RequestComments: React.FC<Props> = ({ featureId, featureTitle, authorAddress, isAuthed, highlightCommentId, onHighlightMeasured, onPostedMeasured, isPrivate = false }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const openSignIn = useOpenSignIn();
  const { showUserProfile } = useUserProfileSheet();
  const { data, isLoading, isLoadingError, refetch } = useFeatureRequestThread(featureId, isPrivate);
  const { submit, edit, remove, react } = useFeatureThreadActions(featureId, { title: featureTitle, authorAddress, isPrivate });
  // `react` and the mutation objects are new on every render. Handlers built
  // on them changed with every typed letter, so every comment row (memoised)
  // re-rendered per keystroke; these keep the handlers stable.
  const reactRef = useRef(react);
  reactRef.current = react;
  const removeMutate = remove.mutate;

  const [text, setText] = useSurfaceDraft(`request-comments:${featureId}:text`, "");
  // The board is read in English, so Translate turns the reply into English
  // unless the person picked another language for it.
  const [replyLang, setReplyLang] = useState("en");
  useEffect(() => {
    AsyncStorage.getItem(REQUEST_TRANSLATE_KEY).then((v) => { if (v) setReplyLang(v); }).catch(() => {});
  }, []);
  /** What was typed before Translate, so Undo can put it back. */
  const [beforeTranslate, setBeforeTranslate] = useState<{ original: string; translated: string } | null>(null);
  const translator = useComposeTranslate(text, translated => {
    if (translated.length > 500) {
      toastError(t("articles.bodyTooLong", { count: translated.length - 500 }));
      return;
    }
    const original = text;
    setText(current => current === original ? translated : current);
    setBeforeTranslate({ original, translated });
  }, "en");
  const undoTranslate = beforeTranslate && text === beforeTranslate.translated ? beforeTranslate : null;
  const chooseReplyLang = useCallback((code: string) => {
    setReplyLang(code);
    AsyncStorage.setItem(REQUEST_TRANSLATE_KEY, code).catch(() => {});
    translator.closePicker();
    void translator.translate(code);
  }, [translator]);
  const mentions = useMentions(text, (value) => setText(value.slice(0, MAX_REPLY_LENGTH)));
  const growing = useGrowingTextInput(text, 22, 140);
  const inputRef = useRef<TextInput>(null);
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [editing, setEditing] = useState<Comment | null>(null);
  const [media, setMedia] = useState<MediaAttachment | null>(null);
  /** Photos after the first, when several were picked. */
  const [extraPhotos, setExtraPhotos] = useState<MediaAttachment[]>([]);
  const mediaRef = useRef<MediaAttachment | null>(null);
  mediaRef.current = media;
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  /** The comment just posted, by its number in the thread. */
  const [postedId, setPostedId] = useState<number | null>(null);
  const [gifOpen, setGifOpen] = useState(false);
  const attachGif = (url: string) => {
    void gifAttachment(url, isGiphyGif).then(setMedia, () => toastError(t("savedGifs.attachFailed")));
  };
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [likersFor, setLikersFor] = useState<number | null>(null);
  const { tips, addTip, viewer } = useRequestCommentTips(featureId, isPrivate);
  const [tipping, setTipping] = useState<Comment | null>(null);
  const commentMenu = useCommentMenu();

  const rows = data?.rows;
  // Photos sent together were saved one row each; they show as one comment
  // with one grid (libs/comment-photo-groups).
  const folded = useMemo(() => foldPhotoFollowUps(data?.threads ?? []), [data?.threads]);
  const foldedPhotosRef = useRef(folded.photos);
  foldedPhotosRef.current = folded.photos;
  /** Heads with their photo grids, built once per read so rows stay memoised. */
  const photoGridComments = useMemo(() => {
    const map = new Map<number, Comment>();
    for (const thread of folded.threads) {
      for (const one of [thread.comment, ...thread.replies]) {
        const extras = folded.photos.get(one.id);
        if (extras) map.set(one.id, withPhotoGrid(one, extras));
      }
    }
    return map;
  }, [folded]);
  const rowFor = useCallback((comment: Comment) => rows?.get(Number(comment.id)) ?? null, [rows]);
  const highlightNumber = useMemo(() => {
    if (!highlightCommentId || !rows) return null;
    for (const [num, row] of rows) if (row.id === highlightCommentId) return num;
    return null;
  }, [highlightCommentId, rows]);

  const requireAuth = useCallback((run: () => void) => {
    if (!isAuthed) { openSignIn(); return; }
    run();
  }, [isAuthed, navigation]);

  const postCreator = useMemo(() => ({ address: authorAddress }), [authorAddress]);

  // ── Row actions ───────────────────────────────────────────────────────────

  const handleReply = useCallback((comment: Comment) => requireAuth(() => {
    setReplyTo(comment);
    setEditing(null);
    const name = comment.user?.username;
    if (name) setText((current) => (current.length ? current : `@${name} `));
    inputRef.current?.focus();
  }), [requireAuth, setText]);

  const handleTip = useCallback((comment: Comment) => requireAuth(() => {
    // Your own shows what came in; it has nobody to pay.
    if (comment.address?.toLowerCase() === viewer) { toastWarning(t("tip.cannotTipSelf")); return; }
    setTipping(comment);
  }), [requireAuth, viewer, t]);

  const handleReact = useCallback(async (commentId: number, reaction: PostReaction) => {
    if (!isAuthed) { openSignIn(); throw new Error("signed out"); }
    const row = rows?.get(commentId);
    if (!row) return;
    const current = [...(data?.threads ?? [])]
      .flatMap((thread) => [thread.comment, ...thread.replies])
      .find((comment) => comment.id === commentId)?.myReaction ?? null;
    await reactRef.current(row, reaction, current);
  }, [isAuthed, navigation, rows, data]);

  const handleStartEdit = useCallback((comment: Comment) => {
    setEditing(comment);
    setReplyTo(null);
    setMedia(null);
    setExtraPhotos([]);
    setText(comment.content || "");
    inputRef.current?.focus();
  }, [setText]);

  const removeAsync = remove.mutateAsync;
  const handleDelete = useCallback((comment: Comment) => {
    const row = rowFor(comment);
    if (!row) return;
    // The photos sent with it go too, or they would show up as bare replies.
    const extras = (foldedPhotosRef.current.get(comment.id) ?? []).map(rowFor).filter((one): one is NonNullable<typeof one> => !!one);
    Alert.alert(t("features.deleteCommentTitle"), t("features.deleteCommentDescription"), [
      { text: t("common.cancel", "Cancel"), style: "cancel" },
      {
        text: t("common.delete", "Delete"),
        style: "destructive",
        onPress: () => {
          if (!extras.length) { removeMutate(row); return; }
          void (async () => {
            for (const one of [row, ...extras]) await removeAsync(one).catch(() => {});
          })();
        },
      },
    ]);
  }, [rowFor, removeMutate, removeAsync, t]);

  // One toggle per thread, kept for the life of the list.
  const toggleFor = useMemo(() => {
    const made = new Map<number, () => void>();
    return (root: number) => {
      let toggle = made.get(root);
      if (!toggle) {
        toggle = () => setExpanded((prev) => {
          const next = new Set(prev);
          if (next.has(root)) next.delete(root); else next.add(root);
          return next;
        });
        made.set(root, toggle);
      }
      return toggle;
    };
  }, []);

  const handleUserPress = useCallback((userId: string) => showUserProfile?.(userId), [showUserProfile]);

  // These comments live in Supabase, not the post comment table, so a report
  // goes to moderators as one on the author with the comment attached — the
  // same path a chat message takes (App Review 1.2).
  const handleReport = useCallback((comment: Comment) => {
    const userId = comment.address || comment.user?.username;
    if (!userId) return;
    openMessageReport({
      userId,
      userName: comment.user?.displayName || comment.user?.username,
      where: `Feature request comment ${featureId}`,
      messageId: String(comment.id),
      text: comment.content,
    });
  }, [featureId]);

  const cancelReplyOrEdit = useCallback(() => {
    if (editing) { setText.clear(); setText(""); }
    // The X takes off the "@name " the reply put in, if it is still untouched.
    else if (replyTo) setText((current) => dropReplyMention(current, replyTo.user?.username));
    setEditing(null);
    setReplyTo(null);
  }, [editing, replyTo, setText]);

  // ── Composer ──────────────────────────────────────────────────────────────

  const { openAttachPicker, attachSheet } = useCommentAttachPicker(
    useCallback((picked: MediaAttachment) => {
      const current = mediaRef.current;
      if (current?.type === "image" && picked.type === "image") {
        setExtraPhotos((list) => (list.length < MAX_REPLY_PHOTOS - 1 ? [...list, picked] : list));
        return;
      }
      mediaRef.current = picked;
      setMedia(picked);
    }, []),
    { maxPhotos: MAX_REPLY_PHOTOS },
  );
  const removeMedia = useCallback(() => {
    // The next picked photo moves up into the main slot.
    setMedia(extraPhotos[0] ?? null);
    setExtraPhotos((list) => list.slice(1));
  }, [extraPhotos]);
  const user = useUser();
  const dictation = useDictation({
    wallet: (user?.walletAddress || user?.address)?.toLowerCase(),
    onText: (spoken) => setText((current) => {
      const joined = current.trim() ? `${current.replace(/\s+$/, "")} ${spoken}` : spoken;
      return joined.slice(0, MAX_REPLY_LENGTH);
    }),
    beforeStart: () => { if (isAuthed) return false; openSignIn(); return true; },
  });
  const dictating = dictation.recording || dictation.locked || dictation.working;

  const send = useCallback(() => requireAuth(() => {
    const content = text.trim();
    if (submit.isPending || edit.isPending || translator.busy) return;
    if (editing) {
      const row = rowFor(editing);
      if (!row || !content) return;
      edit.mutate({ row, content }, {
        onSuccess: () => { setEditing(null); setText.complete(text, ""); Keyboard.dismiss(); },
      });
      return;
    }
    if (!content && !media) return;
    const parent = replyTo ? rowFor(replyTo) : null;
    const extras = media?.type === "image" ? extraPhotos : [];
    submit.mutate({ content, parent, media }, {
      onSuccess: (saved) => {
        // Extra photos follow as replies under the reply just sent (or in
        // the same thread when it was itself a reply), in the order picked.
        const extraParent = parent ?? saved ?? null;
        setExtraPhotos([]);
        if (saved?.id) setPostedId(commentNumber(saved.id));
        void (async () => {
          for (const photo of extras) {
            await submit.mutateAsync({ content: "", parent: extraParent, media: photo }).catch(() => {});
          }
        })();
        if (replyTo) {
          const root = replyTo.parentId ?? replyTo.id;
          setExpanded((prev) => new Set(prev).add(Number(root)));
        }
        setText.complete(text, "");
        mentions.reset();
        setReplyTo(null);
        setMedia(null);
      },
    });
  }), [requireAuth, text, submit, edit, editing, rowFor, setText, media, extraPhotos, replyTo, mentions, translator.busy]);

  const busy = submit.isPending || edit.isPending;
  const canSend = !busy && !translator.busy && (!!text.trim() || (!!media && !editing));

  // ── Render ────────────────────────────────────────────────────────────────

  const tipOf = (comment: Comment) => tips?.[rowFor(comment)?.id ?? ""];
  const renderRow = (comment: Comment, opts: { isReply?: boolean; lineAbove?: boolean; lineBelow?: boolean; toggleRoot?: number; hidden?: number }) => (
    <FocusAnchor key={comment.id} style={styles.rowWrap} active={highlightNumber === comment.id || postedId === comment.id}
      onMeasured={postedId === comment.id ? onPostedMeasured : onHighlightMeasured}>
      {opts.lineAbove && <View style={styles.lineAbove} pointerEvents="none" />}
      {opts.lineBelow && <View style={styles.lineBelow} pointerEvents="none" />}
      <CommentItem
        comment={photoGridComments.get(comment.id) ?? comment}
        isReply={opts.isReply}
        postCreator={postCreator}
        onReply={handleReply}
        onReact={handleReact}
        onShowLikers={setLikersFor}
        onUserPress={handleUserPress}
        onTip={tips && !isAssistantAddress(comment.address) ? handleTip : undefined}
        tipTotal={tipOf(comment)?.total}
        viewerTipped={tipOf(comment)?.mine}
        onEdit={handleStartEdit}
        onDelete={handleDelete}
        onReport={isAuthed ? handleReport : undefined}
        onLongPress={commentMenu.open}
        tokenId={`request:${featureId}`}
        contentType="feed"
        repliesExpanded={opts.toggleRoot != null && expanded.has(opts.toggleRoot)}
        onToggleReplies={opts.toggleRoot != null ? toggleFor(opts.toggleRoot) : undefined}
        hiddenReplyCount={opts.hidden ?? 0}
      />
    </FocusAnchor>
  );

  const threads = folded.threads;

  return (
    <View style={styles.wrap}>
      {isLoadingError && <LoadErrorState compact onRetry={refetch} />}
      {isLoading ? (
        <PageContentSkeleton section count={3} style={{ paddingHorizontal: 0, paddingVertical: 12 }} />
      ) : threads.length === 0 ? (
        !isLoadingError && <Text style={styles.empty}>{t("features.noComments")}</Text>
      ) : (
        threads.map((thread) => {
          const rootId = thread.comment.id;
          const open = expanded.has(rootId) || (highlightNumber != null && thread.replies.some((r) => r.id === highlightNumber));
          const shown = open ? thread.replies : thread.replies.slice(0, VISIBLE_REPLIES);
          const hidden = thread.replies.length - shown.length;
          return (
            <View key={rootId}>
              {renderRow(thread.comment, {
                lineBelow: shown.length > 0,
                toggleRoot: thread.replies.length > VISIBLE_REPLIES ? rootId : undefined,
                hidden,
              })}
              {shown.map((reply, i) =>
                renderRow(reply, { isReply: true, lineAbove: true, lineBelow: i < shown.length - 1 }),
              )}
            </View>
          );
        })
      )}

      {(replyTo || editing) && (
        <View style={styles.banner}>
          <Text style={styles.bannerText} numberOfLines={1}>
            {editing
              ? t("comments.editingComment")
              : t("governance.discussion.replyingTo", { name: personHandle(replyTo?.user, personName(replyTo?.user)) })}
          </Text>
          <Pressable onPress={cancelReplyOrEdit} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("common.cancel")}>
            <Icon name="X" size={14} color="#808089" />
          </Pressable>
        </View>
      )}

      <MentionSuggestions
        visible={mentions.showSuggestions}
        suggestions={mentions.suggestions}
        onSelect={mentions.selectMention}
        loading={mentions.loading}
      />

      {!isAuthed ? (
        <Pressable onPress={() => openSignIn()} style={styles.signIn}>
          <Text style={styles.signInText}>{t("features.signInToComment")}</Text>
        </Pressable>
      ) : media && (media.type === "audio" || media.type === "audiofile") ? (
        <CommentMediaPreview media={media} onRemove={() => setMedia(null)} onSend={send} sending={submit.isPending} />
      ) : (
        <>
        {/* A picked photo, GIF or video sits above the text box instead of
            replacing it, so it can go out with a message. */}
        {media?.type === "image" && !editing ? (
          // Several photos: one row of matching tiles, each with the same
          // corner X, then a + tile with the count while there is room.
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.photoScroll}
            contentContainerStyle={styles.photoRow}
            testID="request-photo-row"
          >
            <CommentMediaPreview media={media} onRemove={removeMedia} onSend={send} sending={submit.isPending} hideSend bare onChange={setMedia} />
            {extraPhotos.map((photo, i) => (
              <CommentPhotoTile
                key={`${"uri" in photo ? photo.uri : i}-${i}`}
                uri={"uri" in photo ? photo.uri : ""}
                onRemove={() => setExtraPhotos((list) => list.filter((_, at) => at !== i))}
              />
            ))}
            {extraPhotos.length < MAX_REPLY_PHOTOS - 1 && (
              <Pressable
                onPress={() => requireAuth(openAttachPicker)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t("comments.attachMedia", { defaultValue: "Attach a photo, video or audio" })}
                style={({ pressed }) => [styles.photoAdd, pressed && { opacity: 0.85 }]}
              >
                <Icon name="Plus" size={18} color="#8B8D90" />
                <Text style={styles.photoCount}>{`${1 + extraPhotos.length}/${MAX_REPLY_PHOTOS}`}</Text>
              </Pressable>
            )}
          </ScrollView>
        ) : media ? (
          <CommentMediaPreview media={media} onRemove={removeMedia} onSend={send} sending={submit.isPending} hideSend onChange={setMedia} />
        ) : null}
        <View style={styles.composer}>
          {!editing && !media && (
            <>
              <Pressable
                onPress={() => requireAuth(openAttachPicker)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t("comments.attachMedia", { defaultValue: "Attach a photo, video or audio" })}
                style={composerStyles.iconControl}
              >
                <Icon name="Paperclip" size={20} color="#8B8D90" />
              </Pressable>
              <Pressable
                onPress={() => requireAuth(() => { Keyboard.dismiss(); setGifOpen(true); })}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t("comments.addGif")}
                style={composerStyles.iconControl}
              >
                <Text style={styles.gifGlyph}>GIF</Text>
              </Pressable>
            </>
          )}
          <View style={styles.inputBox}>
            {/* Own column, as the post comment box has: an iPhone multiline
                field sitting straight in a row sizes itself to its text, so
                long lines ran off the right edge of the box. */}
            <View style={styles.inputColumn}>
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={(next) => {
                const gif = editing || media ? null : pastedGif(text, next);
                if (gif) attachGif(gif);
                else mentions.handleChangeText(next);
              }}
              onSelectionChange={mentions.handleSelectionChange}
              onContentSizeChange={growing.onContentSizeChange}
              scrollEnabled={growing.scrollEnabled}
              placeholder={dictation.working ? t("features.voiceWorking") : dictation.recording || dictation.locked ? t("features.voiceTapDone") : editing ? t("comments.editPlaceholder") : media ? t("dm.addCaption") : replyTo ? t("comments.replyPlaceholder") : t("features.addComment")}
              placeholderTextColor="#6F7174"
              style={[styles.input, growing.sizeStyle()]}
              maxLength={MAX_REPLY_LENGTH}
              multiline
            />
            </View>
            <Pressable
              onPress={() => { Keyboard.dismiss(); setEmojiOpen(true); }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("comments.addEmoji")}
            >
              <Icon name="Smile" size={20} color="#8B8D90" />
            </Pressable>
          </View>
          {(!text.trim() || dictating) && !editing && !media ? (
            <Pressable
              testID="request-comment-dictate"
              onPress={() => { Keyboard.dismiss(); dictation.toggle(); }}
              disabled={dictation.working}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityState={{ busy: dictation.working, selected: dictation.recording }}
              accessibilityLabel={dictation.recording || dictation.locked ? t("features.voiceTapDone") : t("copy.a7c1e0f4b2d9")}
              style={composerStyles.iconControl}
            >
              {dictation.working ? (
                <ActivityIndicator size="small" color="#8B8D90" />
              ) : dictation.recording || dictation.locked ? (
                <View style={styles.dictateLive}><View style={styles.dictateDot} /></View>
              ) : (
                <Icon name="Mic" size={20} color="#8B8D90" />
              )}
            </Pressable>
          ) : (
            <Pressable
              onPress={send}
              disabled={!canSend}
              accessibilityRole="button"
              accessibilityLabel={t("comments.postComment")}
              hitSlop={6}
              // A plain arrow like the tools beside it. The spinner stays bright
              // while sending so the tap reads as taken (Requests 90c35968).
              style={styles.sendBtn}
            >
              {busy ? (
                <ActivityIndicator size="small" color="#F9FBFF" />
              ) : (
                <Icon name={editing ? "Check" : "Send"} size={19} color={canSend ? "#F9FBFF" : "#52525B"} />
              )}
            </Pressable>
          )}
        </View>
        </>
      )}

      {isAuthed && !!text.trim() && !media && !dictating && (
        <View style={styles.translateRow}>
          <Pressable
            onPress={() => void translator.translate(replyLang)}
            disabled={busy || translator.busy}
            accessibilityRole="button"
            style={styles.translateAction}
            testID="request-reply-translate"
          >
            {translator.busy ? <ActivityIndicator color="#A1A1AA" size="small" /> : <Icon name="Languages" size={16} color="#A1A1AA" />}
            <Text style={styles.translateText}>{t("common.translate")}</Text>
          </Pressable>
          <Pressable
            onPress={translator.openPicker}
            disabled={busy || translator.busy}
            accessibilityRole="button"
            accessibilityLabel={`${t("settings.language")} · ${languageLabel(replyLang)}`}
            style={styles.translateAction}
          >
            <Text style={styles.translateText}>{languageLabel(replyLang)}</Text>
            <Icon name="ChevronDown" size={12} color="#A1A1AA" />
          </Pressable>
          {undoTranslate && (
            <Pressable
              onPress={() => { setText(undoTranslate.original); setBeforeTranslate(null); }}
              disabled={busy}
              accessibilityRole="button"
              style={styles.translateAction}
              testID="request-reply-translate-undo"
            >
              <Icon name="Undo2" size={16} color="#A1A1AA" />
              <Text style={styles.translateText}>{t("common.undo")}</Text>
            </Pressable>
          )}
        </View>
      )}
      <WhenOpened open={translator.pickerOpen}>
        {() => (
          <LanguageSelectModal
            visible={translator.pickerOpen}
            onSelect={chooseReplyLang}
            onClose={translator.closePicker}
            selected={replyLang}
            title={t("common.translate")}
            subtitle=""
          />
        )}
      </WhenOpened>
      {attachSheet}
      <WhenOpened open={gifOpen}>
        {() => (
          <GifPicker
            visible={gifOpen}
            onClose={() => setGifOpen(false)}
            onPick={(url) => { setGifOpen(false); attachGif(url); }}
          />
        )}
      </WhenOpened>
      <WhenOpened open={emojiOpen}>
        {() => (
          <EmojiSheet
            visible={emojiOpen}
            onClose={() => setEmojiOpen(false)}
            onSelect={(emoji: string) => setText((current) => (current + emoji).slice(0, 500))}
          />
        )}
      </WhenOpened>
      <CommentMenuHost
        controller={commentMenu}
        tokenId={`request:${featureId}`}
        keyboardInset="auto"
        aboveTabBar
        onReply={handleReply}
        onEdit={handleStartEdit}
        onDelete={handleDelete}
        onReport={isAuthed ? handleReport : undefined}
        onLike={comment => void handleReact(Number(comment.id), "like").catch(() => {})}
        onDislike={comment => void handleReact(Number(comment.id), "dislike").catch(() => {})}
        onShowLikers={setLikersFor}
      />
      <GlassTipSheet
        visible={tipping !== null}
        onClose={() => setTipping(null)}
        toAddress={tipping?.address || ""}
        recipientName={tipping ? personName(tipping.user) : undefined}
        tipContext="user"
        requestCommentId={tipping ? rowFor(tipping)?.id : undefined}
        onSuccess={(amount) => {
          const row = tipping && rowFor(tipping);
          if (!row) return;
          addTip(row.id, amount);
          emitPostTipped(commentTipKey(tipping.id));
        }}
      />
      <WhenOpened open={likersFor != null}>
        {() => (
          <CommentLikersSheet
            visible={likersFor != null}
            onClose={() => setLikersFor(null)}
            commentId={likersFor}
            loadPage={rows ? featureLikersLoader(rows) : undefined}
          />
        )}
      </WhenOpened>
    </View>
  );
};

const styles = StyleSheet.create({
  // Room above and right for the corner X that hangs off each tile.
  photoScroll: { flexGrow: 0, marginBottom: 8 },
  photoRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 6, paddingRight: 6 },
  photoAdd: {
    width: PHOTO_TILE_SIZE, height: PHOTO_TILE_SIZE, borderRadius: 8, gap: 2,
    alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.2)",
  },
  photoCount: { color: "#8B8D90", fontSize: 11, fontWeight: "600", fontVariant: ["tabular-nums"] },
  wrap: { marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.06)", paddingTop: 4 },
  empty: { color: "#808089", fontSize: 12, textAlign: "center", paddingVertical: 8 },
  rowWrap: { position: "relative" },
  lineAbove: { position: "absolute", left: 16, top: 0, height: 26, width: 1, backgroundColor: "rgba(255,255,255,0.2)" },
  lineBelow: { position: "absolute", left: 16, top: 26, bottom: 0, width: 1, backgroundColor: "rgba(255,255,255,0.2)" },
  banner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6, gap: 8 },
  bannerText: { color: "#A1A1AA", fontSize: 12, flex: 1 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: COMPOSER.gap / 2, paddingTop: 6 },
  translateRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 2 },
  translateAction: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 40 },
  translateText: { fontSize: 12, color: "#A1A1AA" },
  inputBox: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: COMPOSER.radius,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: COMPOSER.control,
  },
  inputColumn: { flex: 1, minWidth: 0, flexShrink: 1, flexDirection: "column", justifyContent: "center" },
  input: { width: "100%", color: "#F9FBFF", fontSize: 14, maxHeight: 140, paddingVertical: 0, paddingHorizontal: 0, textAlignVertical: "center" },
  gifGlyph: { color: "#8B8D90", fontSize: 12, fontWeight: "700" },
  dictateLive: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "hsla(0, 84%, 60%, 0.15)", borderWidth: 1, borderColor: "hsla(0, 84%, 60%, 0.45)" },
  dictateDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#EF4444" },
  sendBtn: { width: COMPOSER.control, height: COMPOSER.control, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  signIn: { marginTop: 6, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.05)" },
  signInText: { color: "#A1A1AA", fontSize: 12 },
});

export default RequestComments;
