import { useDraftState } from '../../hooks/useDraftState';
import { CC_LICENSE_NAMES, POST_LICENSES, parsePostLicense, type PostLicense } from "../../libs/post-license";
/**
 * EditPostModal - the post editor: a tall sheet with three tabs.
 *
 * Post (pictures, title, text, categories), Audience (who sees, replies and
 * quotes, plus the comment and rating switches) and Settings (warning, Common
 * Ground, shop board, video file). Each tab is short. Cancel and Save are
 * pinned to the bottom of the sheet and ride above the keyboard.
 */
import { normalizeCategoryName } from "../../libs/strings.util";
import { DIGITAL_PURCHASES_ENABLED, MATURE_CONTENT_ENABLED } from "../../config/storefront";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  useWindowDimensions,
  StyleSheet,
} from "react-native";
import { PostFormatControls, usePostTextSelection } from "./PostTextFormatting";
import Icon, { type IconName } from "../ui/Icon";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Reanimated, { FadeIn } from "react-native-reanimated";
import { KitButton, useKitColors } from "../page/PageKit";
import { useAppTheme } from "../../context/ThemeContext";
import CustomSwitch from "../ui/CustomSwitch";
import { useSpareLine } from "../../hooks/useSpareLine";
import MentionSuggestions from "../common/MentionSuggestions";
import CategoryDrawer from "../Upload/CategoryDrawer";
import SkeletonBlock from "../Feed/SkeletonBlock";
import * as ImagePicker from "expo-image-picker";
import { ensureMediaLibraryPermission } from "../../libs/permissions.util";
import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ScreenNames } from "../../navigation/ScreenNames";
import { editPost, getNFT, getCategoriesCached, replaceVideoFile, type ShopLink } from "../../services/nft.service";
import { pickWithVideoExport } from "../../libs/video-pick-export";
import { getPostQuota } from "../../services/post-quota.service";
import { BASE_POST_TEXT_CHARS, formatCharCount, postTextLimit } from "../../libs/post-text-limit";
import { ARTICLE_SUMMARY_MAX } from "../../libs/article";
import ShopSheet, { type ShopBoardDraft } from "../Upload/ShopSheet";
import { useStreamProducts, useStreamProductActions } from "../../hooks/useStreamShopping";
import { useShopLinkAllowance } from "../../hooks/useShopLinks";
import { usePostDiscussionSettings, useSetCommonGround } from "../../hooks/usePostDiscussionSettings";
import { useUser } from "../../context/AuthContext";
import { postLyricsKey, usePostLyricsText } from "../../hooks/usePostLyrics";
import { savePostLyrics } from "../../services/post-lyrics.service";
import { LYRICS_MAX } from "../../libs/own-lyrics";
import { toastSuccess, toastError } from "../../libs";
import { useMentions } from "../../hooks/useMentions";
import EditPostImages from './EditPostImages';
import EditPostCover from './EditPostCover';
import { CONTENT_WARNING_MAX } from '../Home/ContentWarningGate';
import { useTranslation } from "react-i18next";
import { ErrorBoundary } from "../ErrorBoundary";
import { ARTICLE_BODY_MIN, ARTICLE_IMAGE_MAX, articleImages, articleTextLength } from '../../libs/article';

const isMusic = (category: string) => category.toLowerCase() === "music";

interface EditPostModalProps {
  visible: boolean;
  onClose: () => void;
  tokenId: number | string | undefined;
  initialTitle?: string;
  initialDescription?: string;
  initialArticleBody?: string;
  initialCategories?: string[];
  initialCommentsDisabled?: boolean;
  /** The Shop board already on the post. Empty means the toggle is off. */
  initialShopLinks?: ShopLink[];
  /** Absent means safe — the API stores nothing for the default. */
  initialContentRating?: string;
  /** Whether this post is published for children — the Kids Mode allowlist. */
  initialForKids?: boolean;
  /** The post's content warning, if it has one. */
  initialSpoilerText?: string;
  /** Who may quote the post; absent means anyone. */
  initialQuotePolicy?: "public" | "followers" | "nobody";
  /** Who may reply to the post; absent means anyone. */
  initialReplyPolicy?: "public" | "followers" | "following" | "mentioned";
  /** The post's license id; absent means all rights reserved. */
  initialLicense?: string | null;
  /** Who may see the post; absent means everyone. "self" = Only me. */
  initialVisibility?: "public" | "followers" | "direct" | "self" | "lists" | null;
  /** Offer the "replace the file" row — creator, video post, not live. */
  canReplaceVideo?: boolean;
  /** Offer the title even when the post has none — audio tracks can be named later. */
  alwaysShowTitle?: boolean;
  onSuccess?: (data: {
    name?: string;
    description?: string;
    articleBody?: string;
    category?: string[];
    commentsDisabled?: boolean;
    contentRating?: string;
    forKids?: boolean;
    spoilerText?: string;
    quotePolicy?: "public" | "followers" | "nobody";
    replyPolicy?: "public" | "followers" | "following" | "mentioned";
    /** Set when the edit changed the license. */
    license?: PostLicense;
    /** Set when the edit changed who can see the post. */
    visibility?: "public" | "followers" | "self";
    shopLinks?: ShopLink[];
    shopListingCount?: number;
  }) => void;
}

const EditPostModalComponent: React.FC<EditPostModalProps> = ({
  visible,
  onClose,
  tokenId,
  initialTitle = "",
  initialDescription = "",
  initialArticleBody,
  initialCategories = [],
  initialCommentsDisabled = false,
  initialShopLinks,
  initialContentRating,
  initialForKids,
  initialSpoilerText = "",
  initialQuotePolicy = "public",
  initialReplyPolicy = "public",
  initialLicense,
  initialVisibility,
  canReplaceVideo = false,
  alwaysShowTitle = false,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const [commentsDisabled, setCommentsDisabled] = useState(initialCommentsDisabled);
  const { height: windowHeight } = useWindowDimensions();
  const [editorHeight, setEditorHeight] = useState(94);
  const currentHeight = useRef(94);
  currentHeight.current = editorHeight;
  const startHeight = useRef(94);
  useEffect(() => { if (!visible) setEditorHeight(94); }, [visible]);
  const resize = useMemo(() => Gesture.Pan().runOnJS(true).activeOffsetY([-3, 3])
    .onBegin(() => { startHeight.current = currentHeight.current; })
    .onUpdate(({ translationY }) => {
      setEditorHeight(Math.min(100, Math.max(50, startHeight.current - 100 * translationY / windowHeight)));
    }), [windowHeight]);
  const [isMature, setIsMature] = useState(initialContentRating === "mature");
  const [isForKids, setIsForKids] = useState(initialForKids === true);
  const [spoilerText, setSpoilerText] = useState(initialSpoilerText);
  const [quotePolicy, setQuotePolicy] = useState(initialQuotePolicy);
  const [replyPolicy, setReplyPolicy] = useState(initialReplyPolicy);
  const startLicense = parsePostLicense(initialLicense);
  const [license, setLicense] = useState<PostLicense>(startLicense);
  // Who can see it, changeable after posting: Everyone, Followers only, or
  // Only me (hides it without deleting it). Mentioned-only stays a choice for
  // new posts, so it is only listed for a post that already has it.
  type Audience = "public" | "followers" | "direct" | "self" | "lists";
  const startVisibility: Audience = initialVisibility === "followers" || initialVisibility === "direct" || initialVisibility === "self" || initialVisibility === "lists" ? initialVisibility : "public";
  const [visibility, setVisibility] = useState<Audience>(startVisibility);
  const audienceChanged = visibility !== startVisibility && visibility !== "direct" && visibility !== "lists";
  const audienceOptions: Audience[] = startVisibility === "direct" || startVisibility === "lists" ? ["public", "followers", startVisibility, "self"] : ["public", "followers", "self"];
  const [shopLinks, setShopLinks] = useDraftState<ShopLink[]>(`post:edit:${tokenId}` + ":shopLinks", initialShopLinks ?? []);
  const [shopSheetVisible, setShopSheetVisible] = useState(false);
  // The description grows with each line; a spare line stops it jumping.
  const descSpareLine = useSpareLine(80, 200);
  /**
   * Common Ground mode lives in Supabase, not on the token, so it is read and
   * written beside the post edit rather than through it. Only fetched while
   * the modal is open — every card can mount this. The row is validated
   * against the editor's own wallet: whoever opened this modal is the minter,
   * so that is the address the setting belongs to.
   */
  const editor = useUser();
  const editorAddress = editor?.address || editor?.walletAddress || null;
  const discussion = usePostDiscussionSettings(tokenId, editorAddress, visible);
  const setCommonGroundMutation = useSetCommonGround(tokenId);
  const [commonGround, setCommonGround] = useState<boolean | null>(null);
  const commonGroundOn = commonGround ?? discussion.commonGround;
  const commonGroundChanged = commonGround !== null && commonGround !== discussion.commonGround;
  useEffect(() => {
    if (visible) setCommonGround(null);
  }, [visible, tokenId]);
  const shopAllowance = useShopLinkAllowance();
  /**
   * The post exists here, so its listings are read and written directly rather
   * than deferred the way the composer has to defer them. Only fetched while
   * the modal is open — every card can mount this.
   */
  const { products: attachedListings } = useStreamProducts(tokenId, visible);
  const { attach, detach } = useStreamProductActions(tokenId);
  const attachedIds = useMemo(() => attachedListings.map((p) => p.listing_id), [attachedListings]);
  const [pickedIds, setPickedIds] = useState<string[] | null>(null);
  // Null until the attached rows land, so an opening modal cannot momentarily
  // read as "the creator deselected everything" and detach a live rail.
  const listingIds = pickedIds ?? attachedIds;
  const [title, setTitle] = useDraftState(`post:edit:${tokenId}` + ":title", initialTitle);
  const [description, setDescription] = useDraftState(`post:edit:${tokenId}` + ":description", initialDescription);
  const [articleBody, setArticleBody] = useDraftState(`post:edit:${tokenId}` + ":articleBody", initialArticleBody ?? "");
  // Text cap scales with the badge tier; only read once the modal opens.
  const [tierTextMax, setTierTextMax] = useState(BASE_POST_TEXT_CHARS);
  useEffect(() => {
    if (!visible || initialArticleBody !== undefined) return;
    let cancelled = false;
    getPostQuota().then((q) => { if (!cancelled) setTierTextMax(postTextLimit(q)); });
    return () => { cancelled = true; };
  }, [visible, initialArticleBody]);
  // An imported video can come with more text than the tier writes. A field
  // already over its limit takes no typing at all, so that post keeps its length.
  const descriptionMax = initialArticleBody !== undefined ? ARTICLE_SUMMARY_MAX : Math.max(tierTextMax, initialDescription?.length ?? 0);
  const descriptionRef = useRef<TextInput>(null);
  const {
    selectionRef: descriptionSelection, hasSelection: descriptionHasSelection,
    updateSelection: updateDescriptionSelection, hideSelectionMenu: hideDescriptionSelectionMenu,
  } = usePostTextSelection();
  const titleMentions = useMentions(title, setTitle);
  const descMentions = useMentions(description, setDescription);
  const [selectedCategories, setSelectedCategories] =
    useDraftState<string[]>(`post:edit:${tokenId}` + ":selectedCategories", initialCategories);
  // The song's own words: music and music videos only.
  const queryClient = useQueryClient();
  const isSong = alwaysShowTitle || (canReplaceVideo && selectedCategories.some(isMusic));
  const { data: savedLyrics } = usePostLyricsText(tokenId ?? 0, visible && isSong);
  const [lyrics, setLyrics] = useState<string | null>(null);
  useEffect(() => { if (visible) setLyrics(null); }, [visible, tokenId]);
  const lyricsChanged = isSong && lyrics !== null && savedLyrics !== undefined && lyrics.trim() !== savedLyrics;
  const [allCategories, setAllCategories] = useState<string[]>([]);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [replaceProgress, setReplaceProgress] = useState(0);

  /**
   * Pick a video and send it. Confirmed first: this overwrites the file every
   * existing link points at, and there is no undo once the transcode lands.
   */
  const handleReplaceVideo = useCallback(async () => {
    if (tokenId == null || replacing) return;

    const perm = await ensureMediaLibraryPermission();
    if (!perm.granted) {
      toastError(t("editPost.mediaPermission"));
      return;
    }

    // expo-image-picker renamed MediaTypeOptions; both spellings ship in the
    // versions this app has run on.
    const mediaTypes: any = (ImagePicker as any).MediaType
      ? [(ImagePicker as any).MediaType.video]
      : ImagePicker.MediaTypeOptions.Videos;

    // iPhone: 1080p H.264 export, same as a new post. A 4K edit is ~160 MB
    // sent as it is and a full re-encode on the server; exported, it is a
    // fraction of that and the server copies it in about a second.
    const picked = await pickWithVideoExport((extra) =>
      ImagePicker.launchImageLibraryAsync({ mediaTypes, quality: 1, ...extra }),
    );
    if (picked.canceled || !picked.assets?.[0]?.uri) return;
    const asset = picked.assets[0];

    const confirmed = await new Promise<boolean>((resolve) => {
      Alert.alert(
        t("editPost.replaceVideoTitle"),
        t("editPost.replaceVideoBody"),
        [
          { text: t("common.cancel"), style: "cancel", onPress: () => resolve(false) },
          { text: t("editPost.replace"), style: "destructive", onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });
    if (!confirmed) return;

    setReplacing(true);
    setReplaceProgress(0);
    try {
      await replaceVideoFile(
        tokenId,
        {
          uri: asset.uri,
          name: asset.fileName || `replacement_${Date.now()}.mp4`,
          type: asset.mimeType || "video/mp4",
        },
        { onProgress: (fraction) => setReplaceProgress(Math.round(fraction * 100)) },
      );
      toastSuccess(t("editPost.fileSwapping"));
    } catch (e: any) {
      toastError(e?.message || t("editPost.replaceFileFailed"));
    } finally {
      setReplacing(false);
      setReplaceProgress(0);
    }
  }, [tokenId, replacing]);

  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffset = useRef(0);
  const barHeight = useRef(63);
  /** Where the finger last touched the list: the line being edited. */
  const touchedAt = useRef<number | null>(null);

  // The sheet gets shorter when the keyboard opens. Move the list once, and
  // only as far as it takes to keep the touched line above Cancel and Save.
  // Lining the whole field up fought with iOS following the cursor: a long
  // description jumped to its end and back.
  useEffect(() => {
    if (!visible) return;
    const sub = Keyboard.addListener("keyboardDidShow", (event) => {
      const y = touchedAt.current;
      touchedAt.current = null;
      if (Platform.OS === "ios") {
        if (y === null) return;
        const hidden = y + 28 - (event.endCoordinates.screenY - barHeight.current);
        if (hidden > 0) scrollRef.current?.scrollTo({ y: scrollOffset.current + hidden, animated: true });
        return;
      }
      const input = (TextInput as any).State?.currentlyFocusedInput?.();
      if (input) scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard?.(input, 24, true);
    });
    return () => {
      sub.remove();
      scrollOffset.current = 0;
    };
  }, [visible]);

  // Fill the fields once, when the editor opens on a post. Re-running this on
  // every prop change put the switches back while they were being changed:
  // Shorts hands a fresh `[]` for the categories on each render, so a switch
  // tapped off snapped back on the next frame and the sheet redrew under the
  // finger.
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!visible) { openedFor.current = null; return; }
    const key = String(tokenId);
    if (openedFor.current === key) return;
    openedFor.current = key;
    setTitle.initialize(initialTitle);
    setDescription.initialize(initialDescription);
    setArticleBody.initialize(initialArticleBody ?? "");
    setSelectedCategories.initialize(initialCategories);
    setCommentsDisabled(initialCommentsDisabled);
    setIsMature(initialContentRating === "mature");
    setIsForKids(initialForKids === true);
    setSpoilerText(initialSpoilerText);
    setQuotePolicy(initialQuotePolicy);
    setReplyPolicy(initialReplyPolicy);
    setLicense(startLicense);
    setVisibility(startVisibility);
    setPickedIds(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, tokenId]);

  // Load categories when modal opens
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const load = async () => {
      setCategoriesLoading(true);
      try {
        const cats = await getCategoriesCached();
        if (!cancelled) setAllCategories(cats);
      } catch {
        // silent
      } finally {
        if (!cancelled) setCategoriesLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const addCategory = useCallback(
    (cat: string) => {
      const normalized = normalizeCategoryName(cat);
      if (!normalized) return;
      setSelectedCategories((prev) => {
        if (prev.find((c) => c.toLowerCase() === normalized.toLowerCase())) return prev;
        if (prev.length >= 5) return prev;
        return [...prev, normalized];
      });
    },
    [setSelectedCategories]
  );

  const removeCategory = useCallback((cat: string) => {
    setSelectedCategories((prev) => prev.filter((c) => c !== cat));
  }, [setSelectedCategories]);

  const handleSave = useCallback(async () => {
    if (tokenId == null) return;
    const confirmation = t("common.changesConfirmed", { defaultValue: "Changes confirmed" });
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    if (initialArticleBody !== undefined && articleTextLength(articleBody) < ARTICLE_BODY_MIN) {
      toastError(t("articles.writeBody", { defaultValue: "Write some article text" }));
      return;
    }
    if (initialArticleBody !== undefined && articleImages(articleBody).length > ARTICLE_IMAGE_MAX) {
      toastError(t("articles.imageLimit", { count: ARTICLE_IMAGE_MAX, defaultValue: "Articles can hold up to {{count}} images" }));
      return;
    }

    if (trimmedTitle !== initialTitle.trim() && trimmedTitle.length < 3) {
      toastError(t("editPost.titleTooShort"));
      return;
    }
    if (trimmedDesc !== initialDescription.trim() && trimmedDesc.length > 0 && trimmedDesc.length < 3) {
      toastError(t("editPost.descTooShort"));
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, any> = {};
      if (trimmedTitle && trimmedTitle !== initialTitle) payload.name = trimmedTitle;
      if (trimmedDesc !== initialDescription) payload.description = trimmedDesc;
      if (initialArticleBody !== undefined && articleBody.trim() !== initialArticleBody) payload.articleBody = articleBody.trim();
      if (
        JSON.stringify([...selectedCategories].sort()) !==
        JSON.stringify([...(initialCategories || [])].sort())
      ) {
        payload.category = selectedCategories;
      }
      if (commentsDisabled !== initialCommentsDisabled) {
        payload.commentsDisabled = commentsDisabled;
      }
      // The API stores nothing for a safe post, so an unrated one arrives as
      // undefined — compare against the rating it means, not the field.
      if (spoilerText.trim() !== initialSpoilerText.trim()) {
        payload.spoilerText = spoilerText.trim();
      }
      if (quotePolicy !== initialQuotePolicy) {
        payload.quotePolicy = quotePolicy;
      }
      if (replyPolicy !== initialReplyPolicy) {
        payload.replyPolicy = replyPolicy;
      }
      if (license !== startLicense) {
        payload.license = license;
      }
      if (audienceChanged) {
        payload.visibility = visibility;
      }
      const nextRating = isMature ? "mature" : "safe";
      if (nextRating !== (initialContentRating ?? "safe")) {
        payload.contentRating = nextRating;
      }
      // Unlike the rating, this one is sent as a plain boolean in both
      // directions: taking the mark OFF is a real edit, and the server records
      // who did it.
      if (isForKids !== (initialForKids === true)) {
        payload.forKids = isForKids;
      }

      // Sent whole, including `[]` — that is the only way to clear a board,
      // and the server treats an empty array as exactly that.
      if (JSON.stringify(shopLinks) !== JSON.stringify(initialShopLinks ?? [])) {
        payload.shopLinks = shopLinks;
      }

      // Listings are Supabase rows written by the stream-products function, not
      // fields on the post — so they are reconciled separately, and only the
      // count goes on the token for the cards to read.
      const toAttach = listingIds.filter((id) => !attachedIds.includes(id));
      const toDetach = attachedIds.filter((id) => !listingIds.includes(id));
      if (toAttach.length || toDetach.length) {
        payload.shopListingCount = listingIds.length;
      }

      if (lyricsChanged) {
        const saved = await savePostLyrics(Number(tokenId), lyrics);
        queryClient.setQueryData(postLyricsKey(tokenId), saved.text);
      }

      if (Object.keys(payload).length === 0) {
        // Not a field on the post — a Supabase row of its own.
        if (commonGroundChanged) {
          await setCommonGroundMutation.mutateAsync(commonGround === true);
        }
        // File, cover and image replacements save independently of post fields.
        toastSuccess(confirmation);
        onClose();
        return;
      }

      // Before the post update, so a failure to reconcile the rail is a visible
      // error rather than a count on the token that nothing backs.
      for (const id of toDetach) await detach.mutateAsync(id);
      for (const id of toAttach) await attach.mutateAsync({ listingId: id });
      if (commonGroundChanged) await setCommonGroundMutation.mutateAsync(commonGround === true);

      const response = await editPost(tokenId, payload);
      if (!response.result) {
        toastError(t("editPost.updateFailed"));
        return;
      }
      toastSuccess(confirmation);
      setTitle.complete(title, title);
      setDescription.complete(description, description);
      setArticleBody.complete(articleBody, articleBody);
      setSelectedCategories.complete(selectedCategories, selectedCategories);
      setShopLinks.complete(shopLinks, shopLinks);
      onSuccess?.({
        name: payload.name,
        description: payload.description,
        articleBody: payload.articleBody,
        category: payload.category,
        commentsDisabled: payload.commentsDisabled,
        contentRating: payload.contentRating,
        spoilerText: payload.spoilerText,
        quotePolicy: payload.quotePolicy,
        replyPolicy: payload.replyPolicy,
        license: payload.license as PostLicense | undefined,
        visibility: audienceChanged ? (visibility as "public" | "followers" | "self") : undefined,
        shopLinks: payload.shopLinks,
        shopListingCount: payload.shopListingCount as number | undefined,
      });
      onClose();
    } catch (e: any) {
      console.error("[EditPostModal] save error", e);
      toastError(e?.message || t("editPost.updateFailed"));
    } finally {
      setSaving(false);
    }
  }, [tokenId,
    title,
    description,
    articleBody,
    selectedCategories,
    commentsDisabled,
    isMature,
    isForKids,
    shopLinks,
    lyrics,
    lyricsChanged,
    queryClient,
    listingIds,
    attachedIds,
    attach,
    detach,
    commonGround,
    commonGroundChanged,
    setCommonGroundMutation,
    t,
    initialTitle,
    initialDescription,
    initialArticleBody,
    initialCategories,
    initialCommentsDisabled,
    initialShopLinks,
    initialContentRating,
    initialForKids,
    initialSpoilerText,
    spoilerText,
    initialQuotePolicy,
    quotePolicy,
    initialReplyPolicy,
    replyPolicy,
    startLicense,
    license,
    audienceChanged,
    visibility,
    onSuccess,
    onClose, setArticleBody, setDescription, setSelectedCategories, setShopLinks, setTitle]);

  const busy = saving || replacing;
  const close = () => { if (!busy) onClose(); };
  const shopCount = shopLinks.length + listingIds.length;
  const kit = useKitColors();
  const on = useOnColors();
  const [tab, setTab] = useState<EditTab>("post");
  useEffect(() => { if (visible) setTab("post"); }, [visible, tokenId]);

  const postTab = (
    <>
      {/* The post itself: its pictures or cover, then its words. */}
      {visible && tokenId != null ? (
        <View style={{ paddingHorizontal: 12, paddingTop: 4 }}>
          <EditPostImages tokenId={tokenId} disabled={busy} onBusyChange={setReplacing} />
          {canReplaceVideo ? <EditPostCover tokenId={tokenId} disabled={busy} onBusyChange={setReplacing} /> : null}
        </View>
      ) : null}

      {initialTitle || alwaysShowTitle ? (
        <Field label={t("work.fields.title")} count={title.length >= 112 ? `${title.length}/140` : undefined}>
          <TextInput
            value={title}
            onChangeText={(t) => titleMentions.handleChangeText(t.slice(0, 140))}
            onSelectionChange={titleMentions.handleSelectionChange}
            maxLength={140}
            placeholder={t("editPost.titlePlaceholder")}
            placeholderTextColor="#8B8D90"
            style={sheetStyles.input}
          />
          <MentionSuggestions
            visible={titleMentions.showSuggestions}
            suggestions={titleMentions.suggestions}
            onSelect={titleMentions.selectMention}
            loading={titleMentions.loading}
          />
        </Field>
      ) : null}

      {initialArticleBody !== undefined ? (
        <Field label={t("articles.body")} count={`${articleTextLength(articleBody).toLocaleString("en-US")}`}>
          <TextInput value={articleBody} onChangeText={setArticleBody} multiline
            placeholder={t("articles.placeholder")} placeholderTextColor="#8B8D90"
            textAlignVertical="top" style={[sheetStyles.input, { minHeight: 200, maxHeight: 320 }]} />
        </Field>
      ) : null}

      {/* A titled post (an import, a video) can get a description later,
          even when it was published without one. */}
      {initialDescription || initialTitle || alwaysShowTitle ? (
        <Field label={t("work.fields.description")} count={description.length >= descriptionMax * 0.8 ? `${formatCharCount(description.length)}/${formatCharCount(descriptionMax)}` : undefined}>
          <TextInput
            ref={descriptionRef}
            value={description}
            onChangeText={(t) => descMentions.handleChangeText(t.slice(0, descriptionMax))}
            onBlur={hideDescriptionSelectionMenu}
            onSelectionChange={event => {
              updateDescriptionSelection(event.nativeEvent.selection);
              descMentions.handleSelectionChange(event);
            }}
            maxLength={descriptionMax}
            placeholder={t("editPost.descPlaceholder")}
            placeholderTextColor="#8B8D90"
            multiline
            textAlignVertical="top"
            // Capped so long text scrolls inside the field and the count
            // above it never drops out of view.
            style={[sheetStyles.input, { minHeight: 72, maxHeight: 220 }, descSpareLine.style]}
            onContentSizeChange={descSpareLine.onContentSizeChange}
          />
          <PostFormatControls value={description} inputRef={descriptionRef} selectionRef={descriptionSelection}
            hasSelection={descriptionHasSelection} maxLength={descriptionMax} onChangeText={setDescription} />
          <MentionSuggestions
            visible={descMentions.showSuggestions}
            suggestions={descMentions.suggestions}
            onSelect={descMentions.selectMention}
            loading={descMentions.loading}
          />
        </Field>
      ) : null}

      {/* Categories. Only this block waits for the list. */}
      <View style={sheetStyles.field}>
        <Text className="text-theme-neutrals-400" style={sheetStyles.fieldLabel}>{t("upload.categories")}</Text>
        <View style={[sheetStyles.chips, { minHeight: 32 }]}>
          {categoriesLoading ? [92, 72].map((width) => <SkeletonBlock key={width} style={{ width, height: 32, borderRadius: 8 }} />) : (
            <>
              {selectedCategories.map((c) => (
                <Chip key={c} label={c.charAt(0).toUpperCase() + c.slice(1)} onPress={() => removeCategory(c)} trailing="close" />
              ))}
              {selectedCategories.length < 5 ? (
                <Chip label={t("upload.addCategories")} onPress={() => setCategoryOpen(true)} />
              ) : null}
            </>
          )}
        </View>
      </View>
      {canReplaceVideo ? (
        <SwitchRow title={t("converter.musicVideo")} value={selectedCategories.some(isMusic)}
          disabled={selectedCategories.length >= 5 && !selectedCategories.some(isMusic)}
          onChange={(on) => setSelectedCategories((prev) => [...prev.filter((c) => !isMusic(c)), ...(on ? ["music"] : [])])} />
      ) : null}
      {isSong && savedLyrics !== undefined ? (
        <Field label={t("audioPost.lyrics")}>
          <TextInput value={lyrics ?? savedLyrics} onChangeText={setLyrics} multiline maxLength={LYRICS_MAX} textAlignVertical="top"
            accessibilityLabel={t("audioPost.lyrics")} style={[sheetStyles.input, { minHeight: 72, maxHeight: 220 }]} />
        </Field>
      ) : null}
    </>
  );

  const audienceTab = (
    <>
      <Choices
        label={t("postVisibility.label")}
        value={visibility}
        options={audienceOptions.map((option) => ({
          value: option,
          label: t(`postVisibility.${option === "lists" ? "selected" : option}`),
        }))}
        onChange={(v) => setVisibility(v as Audience)}
      />
      <Choices
        label={t("replyPolicy.label")}
        value={replyPolicy}
        options={(["public", "followers", "following", "mentioned"] as const).map((option) => ({ value: option, label: t(`replyPolicy.${option}`) }))}
        onChange={(v) => setReplyPolicy(v as typeof replyPolicy)}
      />
      <Choices
        label={t("quotePolicy.label")}
        value={quotePolicy}
        options={(["public", "followers", "nobody"] as const).map((option) => ({ value: option, label: t(`quotePolicy.${option}`) }))}
        onChange={(v) => setQuotePolicy(v as typeof quotePolicy)}
      />
      <Choices
        label={t("postLicense.label")}
        value={license}
        options={POST_LICENSES.map((option) => ({
          value: option,
          label: option === "all-rights-reserved" ? t("postLicense.allRightsReserved") : CC_LICENSE_NAMES[option],
        }))}
        onChange={(v) => setLicense(v as PostLicense)}
      />
      <Hairline />
      <SwitchRow
        title={t("editPost.allowComments")}
        value={!commentsDisabled}
        onChange={(on) => setCommentsDisabled(!on)}
      />
      {/* Made for kids and mature are opposites: marking one clears or locks
          the other, because the server refuses the pair. */}
      <SwitchRow
        title={t("upload.madeForKids", "Made for kids")}
        hint={isMature
          ? t("upload.madeForKidsBlockedByMature", "A post marked mature cannot also be published for children.")
          : isForKids
            ? t("upload.madeForKidsOnDesc", "Shown to children in Kids Mode, and off the ordinary feeds. Only Kids Mode can comment.")
            : t("upload.madeForKidsOffDesc", "Shows this post to children using Kids Mode, and takes it off the ordinary feeds.")}
        value={isForKids}
        onChange={(on) => setIsForKids(on)}
        disabled={isMature}
      />
      {MATURE_CONTENT_ENABLED ? (
        <SwitchRow
          title={t("editPost.markMature")}
          hint={isMature ? t("editPost.markedMatureHint") : t("editPost.markMatureHint")}
          value={isMature}
          onChange={(on) => {
            if (on) setIsForKids(false);
            setIsMature(on);
          }}
        />
      ) : null}
    </>
  );

  const settingsTab = (
    <>
      {/* Content warning: the post opens collapsed behind it. Empty takes it off. */}
      <Field label={t("contentWarning.label")}>
        <TextInput
          value={spoilerText}
          onChangeText={setSpoilerText}
          maxLength={CONTENT_WARNING_MAX}
          placeholder={t("contentWarning.placeholder")}
          placeholderTextColor="#8B8D90"
          style={sheetStyles.input}
        />
      </Field>
      <SwitchRow
        title={t("conversation.commonGround.toggleLabel")}
        hint={t("conversation.commonGround.toggleHint")}
        value={commonGroundOn}
        onChange={(on) => setCommonGround(on)}
        disabled={discussion.isLoading}
        testID="common-ground-toggle"
      />
      {/* Shop board: affiliate links a creator forgot to add at upload. */}
      <LinkRow
        title={shopCount ? t("editPost.onShopBoard", { count: shopCount }) : t("editPost.addToShopBoard")}
        hint={t("editPost.shopBoardHint", { allowance: shopAllowance.allowance })}
        icon="ShoppingBag"
        onPress={() => setShopSheetVisible(true)}
      />
      {visible && tokenId != null && DIGITAL_PURCHASES_ENABLED ? <MintRow tokenId={tokenId} disabled={busy} onLeave={onClose} /> : null}
      {/* Replace the file behind the post. Same link, views and comments. */}
      {canReplaceVideo ? (
        <LinkRow
          title={replacing ? t("editPost.uploadingPercent", { percent: replaceProgress }) : t("editPost.replaceVideoFile")}
          hint={t("editPost.replaceVideoHint")}
          icon="CloudUpload"
          busy={replacing}
          onPress={handleReplaceVideo}
          disabled={busy}
        />
      ) : null}
    </>
  );

  return (
    <>
    <GlassModal
      visible={visible && !categoryOpen && !shopSheetVisible}
      onClose={close}
      presentation="bottom" dragFromContent
      // Rises almost to the top; with the keyboard up it gets shorter and the
      // Cancel / Save bar rides on top of the keys.
      panelHeight={`${editorHeight}%`}
      maxHeight="100%"
      dismissible={!busy}
    >
      <View style={{ flex: 1 }}>
        <View style={sheetStyles.grabWrap}><View style={sheetStyles.grab} /></View>
        <View style={sheetStyles.head}>
          <Text style={sheetStyles.title} accessibilityRole="header">{t("postOptions.editPost")}</Text>
          <GestureDetector gesture={resize}>
            <Pressable accessibilityRole="button" style={sheetStyles.closeKey}
              accessibilityLabel={editorHeight === 100 ? t("common.restore", "Restore") : t("common.expand", "Expand")}
              onPress={() => setEditorHeight(editorHeight === 100 ? 94 : 100)}>
              <Icon name={editorHeight === 100 ? "Minimize2" : "Maximize2"} size={18} color="#A6A9AC" />
            </Pressable>
          </GestureDetector>
          <Pressable
            onPress={close}
            disabled={busy}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t("common.close", { defaultValue: "Close" })}
            style={({ pressed }) => [sheetStyles.closeKey, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Icon name="X" size={20} color="#A6A9AC" />
          </Pressable>
        </View>
        <Segments
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "post", label: t("screens.post", { defaultValue: "Post" }) },
            { id: "audience", label: t("postStats.audience", { defaultValue: "Audience" }) },
            { id: "settings", label: t("settings.title", { defaultValue: "Settings" }) },
          ]}
        />
        <ErrorBoundary scope="edit-post" renderFallback={(retry) => (
          <View style={{ padding: 16, flex: 1 }}>
            <Text style={{ color: INK, fontSize: 14, marginBottom: 12 }}>{t("editPost.loadFailed", { defaultValue: "This post could not be opened for editing." })}</Text>
            <View className="flex-row" style={{ gap: 8 }}>
              <KitButton variant="quiet" label={t("common.close", { defaultValue: "Close" })} onPress={onClose} style={{ flex: 1 }} />
              <KitButton label={t("common.retry", { defaultValue: "Try again" })} onPress={retry} style={{ flex: 1 }} />
            </View>
          </View>
        )}>
          <SheetScrollView
            ref={scrollRef}
            onScroll={event => { scrollOffset.current = event.nativeEvent.contentOffset.y; }}
            onTouchStart={event => { touchedAt.current = event.nativeEvent.pageY; }}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: 16 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="none"
          >
            {/* Each tab fades in where the last one was: nothing jumps. */}
            <Reanimated.View key={tab} entering={FadeIn.duration(160).withInitialValues({ opacity: 0.45 })}>
              {tab === "post" ? postTab : tab === "audience" ? audienceTab : settingsTab}
            </Reanimated.View>
          </SheetScrollView>
        </ErrorBoundary>
        {/* Cancel and Save are always here, pinned under the list. */}
        <View onLayout={event => { barHeight.current = event.nativeEvent.layout.height; }} style={[sheetStyles.bar, { borderTopColor: kit.hairline }]}>
          <KitButton variant="quiet" label={t("common.cancel")} onPress={close} disabled={busy} style={{ flex: 1 }} />
          {/* Save in the theme's accent, like the active tab: on the glass
              themes the plain primary is the same glass as Cancel. */}
          <Pressable
            onPress={handleSave}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy, busy: saving }}
            style={({ pressed }) => ({ flex: 1.4, opacity: busy && !saving ? 0.45 : pressed ? 0.85 : 1 })}
          >
            <View style={[sheetStyles.saveKey, { backgroundColor: on.bg, borderRadius: kit.isMinimal ? 0 : 10 }]}>
              {saving ? <ActivityIndicator size="small" color={on.ink} /> : null}
              <Text style={[sheetStyles.saveLabel, { color: on.ink }]}>{t("common.save")}</Text>
            </View>
          </Pressable>
        </View>
      </View>
    </GlassModal>

      <CategoryDrawer
        visible={categoryOpen}
        onClose={() => setCategoryOpen(false)}
        categories={selectedCategories}
        allCategories={allCategories}
        min={0}
        max={5}
        onAdd={addCategory}
        onRemove={removeCategory}
      />
      <ShopSheet
        draftScope={`post:edit:${tokenId}`}
        visible={shopSheetVisible}
        onClose={() => setShopSheetVisible(false)}
        value={{ links: shopLinks, listingIds }}
        onSave={(next: ShopBoardDraft) => {
          setShopLinks(next.links);
          setPickedIds(next.listingIds);
        }}
        allowance={shopAllowance.allowance}
        tier={shopAllowance.tier}
      />
    </>
  );
};

/* ---------------------------------------------------------------------------
 * The sheet's pieces. Each tab is one list edge to edge between hairlines:
 * no boxes inside the sheet.
 * ------------------------------------------------------------------------- */

/** The selected tab, chip and Save: white on System (System Light's colour
 *  pass turns it to ink), the theme's accent on the canvas themes. */
function useOnColors() {
  const c = useKitColors();
  const { theme, isLight } = useAppTheme();
  if (isLight || theme === "system" || theme === "immersive" || c.isMinimal) return { bg: "#FFFFFF", ink: "#0B0B0C" };
  return { bg: c.activeBg, ink: c.activeInk };
}

type EditTab = "post" | "audience" | "settings";

function Segments({ value, onChange, tabs }: { value: EditTab; onChange: (tab: EditTab) => void; tabs: { id: EditTab; label: string }[] }) {
  const c = useKitColors();
  const on = useOnColors();
  return (
    <View accessibilityRole="tablist" style={[sheetStyles.segments, { backgroundColor: c.chipBg, borderColor: c.hairline, borderWidth: c.isMinimal ? 1 : 0 }]}>
      {tabs.map((item) => {
        const active = item.id === value;
        return (
          <Pressable
            key={item.id}
            onPress={() => onChange(item.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={{ flex: 1 }}
          >
            {/* The fill sits on an inner view: the press handler's view would
                be repainted in the theme's neutral control glass, and the
                selected tab would look like the others. */}
            <View style={[sheetStyles.segment, { backgroundColor: active ? on.bg : "transparent", borderRadius: c.isMinimal ? 0 : 8 }]}>
              <Text style={[sheetStyles.segmentLabel, { color: active ? on.ink : c.chipInk }]}>{item.label}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function Chip({ label, active, onPress, trailing }: { label: string; active?: boolean; onPress: () => void; trailing?: "close" }) {
  const c = useKitColors();
  const on = useOnColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      {/* Fill on the inner view, so the chosen chip keeps its own colour. */}
      <View
        style={[
          sheetStyles.chip,
          {
            backgroundColor: active ? on.bg : c.chipBg,
            borderColor: c.hairline,
            borderWidth: active ? 0 : 1,
            borderRadius: c.isMinimal ? 0 : 8,
          },
        ]}
      >
        <Text style={[sheetStyles.chipLabel, active ? { color: on.ink } : null]}>{label}</Text>
        {trailing ? <View style={{ marginLeft: 4 }}><Icon name="X" size={12} color="#A6A9AC" /></View> : null}
      </View>
    </Pressable>
  );
}

function Hairline() {
  const c = useKitColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.hairline }} />;
}

function Field({ label, count, children }: { label: string; count?: string; children: React.ReactNode }) {
  return (
    <>
      <View style={sheetStyles.field}>
        <View style={sheetStyles.fieldHead}>
          <Text className="text-theme-neutrals-400" style={sheetStyles.fieldLabel}>{label}</Text>
          {/* exact-number: a field's character count against its limit */}
          {count ? <Text className="text-theme-neutrals-500" style={sheetStyles.count}>{count}</Text> : null}
        </View>
        {children}
      </View>
      <Hairline />
    </>
  );
}

function Choices({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <View style={sheetStyles.field} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text className="text-theme-neutrals-400" style={sheetStyles.fieldLabel}>{label}</Text>
      <View style={sheetStyles.chips}>
        {options.map((option) => (
          <Chip key={option.value} label={option.label} active={option.value === value} onPress={() => onChange(option.value)} />
        ))}
      </View>
    </View>
  );
}

function SwitchRow({
  title,
  hint,
  value,
  onChange,
  disabled,
  testID,
}: {
  title: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <>
      <Pressable
        testID={testID}
        onPress={() => !disabled && onChange(!value)}
        accessibilityRole="switch"
        accessibilityState={{ checked: value, disabled: !!disabled }}
        style={({ pressed }) => [sheetStyles.row, { opacity: disabled ? 0.45 : 1 }, pressed && !disabled && sheetStyles.pressed]}
      >
        <View style={{ flex: 1, marginRight: 12 }}>
          <Text style={sheetStyles.rowTitle}>{title}</Text>
          {hint ? <Text className="text-theme-neutrals-400" style={sheetStyles.hint}>{hint}</Text> : null}
        </View>
        <CustomSwitch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={title} />
      </Pressable>
      <Hairline />
    </>
  );
}

/** Puts a post that is not on-chain yet there, whichever device it was posted from. */
function MintRow({ tokenId, disabled, onLeave }: { tokenId: number | string; disabled: boolean; onLeave: () => void }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const id = String(tokenId);
  const { data: post } = useQuery({
    queryKey: ["post-info", id],
    queryFn: async () => (await getNFT(id)).result as any,
    staleTime: 60_000,
  });
  if (post?.status !== "signed") return null;
  return (
    <LinkRow title={t("postInfo.mintPost")} icon="Coins" disabled={disabled}
      onPress={() => { onLeave(); navigation.navigate(ScreenNames.PostInfo, { tokenId: id, mint: true }); }} />
  );
}

function LinkRow({
  title,
  hint,
  icon,
  onPress,
  disabled,
  busy,
}: {
  title: string;
  hint?: string;
  icon: IconName;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        style={({ pressed }) => [sheetStyles.row, { opacity: disabled && !busy ? 0.45 : 1 }, pressed && sheetStyles.pressed]}
      >
        <View style={{ marginRight: 12 }}><Icon name={icon} size={18} color="#8B8D90" /></View>
        <View style={{ flex: 1, marginRight: 12 }}>
          <Text style={sheetStyles.rowTitle} numberOfLines={2}>{title}</Text>
          {hint ? <Text className="text-theme-neutrals-400" style={sheetStyles.hint}>{hint}</Text> : null}
        </View>
        {busy ? <ActivityIndicator size="small" color="#a1a1aa" /> : <Icon name="ChevronRight" size={16} color="#8B8D90" />}
      </Pressable>
      <Hairline />
    </>
  );
}

/** Written dark like the rest of the app; System Light's colour pass turns it to ink. */
const INK = "#FFFFFF";

const sheetStyles = StyleSheet.create({
  grabWrap: { alignItems: "center", paddingTop: 8, paddingBottom: 4 },
  grab: { width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.22)" },
  head: { flexDirection: "row", alignItems: "center", paddingLeft: 12, paddingRight: 8, height: 40 },
  title: { flex: 1, fontSize: 16, fontWeight: "700", color: INK },
  closeKey: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  segments: { flexDirection: "row", marginHorizontal: 12, marginTop: 4, marginBottom: 8, padding: 3, borderRadius: 10 },
  segment: { height: 30, alignItems: "center", justifyContent: "center" },
  segmentLabel: { fontSize: 13, fontWeight: "600" },
  field: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 10 },
  fieldHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  fieldLabel: { fontSize: 12, fontWeight: "600" },
  count: { fontSize: 12 },
  // 16pt so the text reads like the post it edits.
  input: { color: INK, fontSize: 16, lineHeight: 22, paddingVertical: 4, paddingHorizontal: 0 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: { height: 32, paddingHorizontal: 12, flexDirection: "row", alignItems: "center" },
  chipLabel: { color: INK, fontSize: 13, fontWeight: "500" },
  row: { minHeight: 52, paddingHorizontal: 12, paddingVertical: 12, flexDirection: "row", alignItems: "center" },
  pressed: { backgroundColor: "rgba(255,255,255,0.04)" },
  rowTitle: { color: INK, fontSize: 15, fontWeight: "500", flexShrink: 1 },
  hint: { fontSize: 12.5, lineHeight: 17, marginTop: 2 },
  saveKey: { height: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  saveLabel: { fontSize: 14, fontWeight: "600" },
  bar: { flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10, borderTopWidth: StyleSheet.hairlineWidth },
});

const EditPostModal = memo(EditPostModalComponent);
export default EditPostModal;
