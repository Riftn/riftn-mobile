import { useDraftState } from '../../hooks/useDraftState';
/**
 * EditPostModal - Glass modal for editing post title, description & categories
 *
 * Uses GlassModal with center presentation and category chips.
 */
import { normalizeCategoryName } from "../../libs/strings.util";
import { MATURE_CONTENT_ENABLED } from "../../config/storefront";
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
} from "react-native";
import { PostFormatControls, usePostTextSelection } from "./PostTextFormatting";
import Ionicons from "@expo/vector-icons/Ionicons";
import GlassModal from "../ui/GlassModal";
import { useSpareLine } from "../../hooks/useSpareLine";
import AccentButtonGradient from "../ui/AccentButtonGradient";
import MentionSuggestions from "../common/MentionSuggestions";
import CategoryDrawer from "../Upload/CategoryDrawer";
import * as ImagePicker from "expo-image-picker";
import { ensureMediaLibraryPermission } from "../../libs/permissions.util";
import { editPost, getCategoriesCached, replaceVideoFile, type ShopLink } from "../../services/nft.service";
import { getPostQuota } from "../../services/post-quota.service";
import { BASE_POST_TEXT_CHARS, formatCharCount, postTextLimit } from "../../libs/post-text-limit";
import { ARTICLE_SUMMARY_MAX } from "../../libs/article";
import ShopSheet, { type ShopBoardDraft } from "../Upload/ShopSheet";
import { useStreamProducts, useStreamProductActions } from "../../hooks/useStreamShopping";
import { useShopLinkAllowance } from "../../hooks/useShopLinks";
import { usePostDiscussionSettings, useSetCommonGround } from "../../hooks/usePostDiscussionSettings";
import { useUser } from "../../context/AuthContext";
import { toastSuccess, toastError } from "../../libs";
import { useMentions } from "../../hooks/useMentions";
import EditPostImages from './EditPostImages';
import EditPostCover from './EditPostCover';
import { CONTENT_WARNING_MAX } from '../Home/ContentWarningGate';
import { useTranslation } from "react-i18next";
import { ErrorBoundary } from "../ErrorBoundary";
import { ARTICLE_BODY_MAX, ARTICLE_IMAGE_MAX, ARTICLE_RAW_MAX, articleImages, articleTextLength } from '../../libs/article';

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
  /** Who may see the post; absent means everyone. "self" = Only me. */
  initialVisibility?: "public" | "followers" | "direct" | "self" | null;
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
  initialVisibility,
  canReplaceVideo = false,
  alwaysShowTitle = false,
  onSuccess,
}) => {
  const { t } = useTranslation();
  const [commentsDisabled, setCommentsDisabled] = useState(initialCommentsDisabled);
  const [isMature, setIsMature] = useState(initialContentRating === "mature");
  const [isForKids, setIsForKids] = useState(initialForKids === true);
  const [spoilerText, setSpoilerText] = useState(initialSpoilerText);
  const [quotePolicy, setQuotePolicy] = useState(initialQuotePolicy);
  const [replyPolicy, setReplyPolicy] = useState(initialReplyPolicy);
  // Who can see it, changeable after posting: Everyone, Followers only, or
  // Only me (hides it without deleting it). Mentioned-only stays a choice for
  // new posts, so it is only listed for a post that already has it.
  type Audience = "public" | "followers" | "direct" | "self";
  const startVisibility: Audience = initialVisibility === "followers" || initialVisibility === "direct" || initialVisibility === "self" ? initialVisibility : "public";
  const [visibility, setVisibility] = useState<Audience>(startVisibility);
  const audienceChanged = visibility !== startVisibility && visibility !== "direct";
  const audienceOptions: Audience[] = startVisibility === "direct" ? ["public", "followers", "direct", "self"] : ["public", "followers", "self"];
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
  const descriptionMax = initialArticleBody !== undefined ? ARTICLE_SUMMARY_MAX : tierTextMax;
  const descriptionRef = useRef<TextInput>(null);
  const {
    selectionRef: descriptionSelection, hasSelection: descriptionHasSelection,
    updateSelection: updateDescriptionSelection, hideSelectionMenu: hideDescriptionSelectionMenu,
  } = usePostTextSelection();
  const titleMentions = useMentions(title, setTitle);
  const descMentions = useMentions(description, setDescription);
  const [selectedCategories, setSelectedCategories] =
    useDraftState<string[]>(`post:edit:${tokenId}` + ":selectedCategories", initialCategories);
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

    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes, quality: 1 });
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
  // Once the card has settled above the keyboard, bring the field being typed
  // in back into view inside it (the card got shorter under it).
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    if (!visible) return;
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      const input = (TextInput as any).State?.currentlyFocusedInput?.();
      if (input) scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard?.(input, 24, true);
    });
    return () => sub.remove();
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
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    if (initialArticleBody !== undefined && articleTextLength(articleBody) < 100) {
      toastError(t("articles.bodyTooShort"));
      return;
    }
    if (initialArticleBody !== undefined && articleTextLength(articleBody) > ARTICLE_BODY_MAX) {
      toastError(t("articles.bodyTooLong", { count: articleTextLength(articleBody) - ARTICLE_BODY_MAX, defaultValue: "{{count}} characters over the limit" }));
      return;
    }
    if (initialArticleBody !== undefined && articleImages(articleBody).length > ARTICLE_IMAGE_MAX) {
      toastError(t("articles.imageLimit", { count: ARTICLE_IMAGE_MAX, defaultValue: "Articles can hold up to {{count}} images" }));
      return;
    }

    if (trimmedTitle.length > 0 && trimmedTitle.length < 3) {
      toastError(t("editPost.titleTooShort"));
      return;
    }
    if (trimmedDesc.length > 0 && trimmedDesc.length < 3) {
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

      if (Object.keys(payload).length === 0) {
        // Not a field on the post — a Supabase row of its own.
        if (commonGroundChanged) {
          await setCommonGroundMutation.mutateAsync(commonGround === true);
          toastSuccess(t("editPost.updated"));
        }
        onClose();
        return;
      }

      // Before the post update, so a failure to reconcile the rail is a visible
      // error rather than a count on the token that nothing backs.
      for (const id of toDetach) await detach.mutateAsync(id);
      for (const id of toAttach) await attach.mutateAsync({ listingId: id });
      if (commonGroundChanged) await setCommonGroundMutation.mutateAsync(commonGround === true);

      await editPost(tokenId, payload);
      toastSuccess(t("editPost.updated"));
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
    audienceChanged,
    visibility,
    onSuccess,
    onClose, setArticleBody, setDescription, setSelectedCategories, setShopLinks, setTitle]);

  const hasChanges =
    title.trim() !== initialTitle ||
    description.trim() !== initialDescription ||
    (initialArticleBody !== undefined && articleBody.trim() !== initialArticleBody) ||
    commentsDisabled !== initialCommentsDisabled ||
    spoilerText.trim() !== initialSpoilerText.trim() ||
    quotePolicy !== initialQuotePolicy ||
    replyPolicy !== initialReplyPolicy ||
    audienceChanged ||
    commonGroundChanged ||
    (isMature ? "mature" : "safe") !== (initialContentRating ?? "safe") ||
    isForKids !== (initialForKids === true) ||
    JSON.stringify(shopLinks) !== JSON.stringify(initialShopLinks ?? []) ||
    JSON.stringify([...listingIds].sort()) !== JSON.stringify([...attachedIds].sort()) ||
    JSON.stringify([...selectedCategories].sort()) !==
      JSON.stringify([...(initialCategories || [])].sort());

  return (
    <GlassModal
      visible={visible}
      onClose={() => {
        if (!saving && !replacing) onClose();
      }}
      presentation="center"
      maxHeight="85%"
      blurIntensity={40}
      dismissible={!saving && !replacing}
    >
      {/* Padding lives on the content, not on the ScrollView: Android clips a
          scroll view's children to its padding, which cut the Save row in
          half at the bottom. No keyboard padding either: the card is already
          lifted clear of the keyboard by GlassModal, and adding the keyboard
          height again parked a dead block under Save and made the card jump. */}
      <ErrorBoundary scope="edit-post" renderFallback={(retry) => (
        <View className="p-5">
          <Text className="text-white text-sm mb-3">{t("editPost.loadFailed", { defaultValue: "This post could not be opened for editing." })}</Text>
          <View className="flex-row">
            <TouchableOpacity onPress={onClose} className="flex-1 mr-2 py-3 rounded-xl bg-white/5 border border-white/10 items-center" activeOpacity={0.8}>
              <Text className="text-theme-neutrals-300 text-sm font-medium">{t("common.close", { defaultValue: "Close" })}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={retry} className="flex-1 py-3 rounded-xl bg-white items-center" activeOpacity={0.8}>
              <Text className="text-black text-sm font-semibold">{t("common.retry", { defaultValue: "Try again" })}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ padding: 20, paddingBottom: 20 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {/* Header */}
        <View className="flex-row items-center justify-between mb-4">
          <View className="flex-row items-center">
            <View className="w-9 h-9 rounded-xl bg-blue-500/15 items-center justify-center mr-2">
              <Ionicons name="create-outline" size={18} color="#D4D4D8" />
            </View>
            <Text className="text-white text-lg font-bold">{t("postOptions.editPost")}</Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            disabled={saving || replacing}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            className="p-2 bg-white/5 rounded-xl"
            activeOpacity={0.8}
          >
            <Ionicons name="close" size={20} color="#A6A9AC" />
          </TouchableOpacity>
        </View>

        {visible && tokenId != null && <EditPostImages tokenId={tokenId} disabled={saving || replacing} onBusyChange={setReplacing} />}
        {visible && tokenId != null && canReplaceVideo && <EditPostCover tokenId={tokenId} disabled={saving || replacing} onBusyChange={setReplacing} />}
        {/* Title — only shown if the post has a title, or is a track that can be named */}
        {initialTitle || alwaysShowTitle ? (
          <>
            <Text className="text-theme-neutrals-300 text-xs font-semibold uppercase tracking-wider mb-1.5">
              {t("work.fields.title")}
            </Text>
            <TextInput
              value={title}
              onChangeText={(t) => titleMentions.handleChangeText(t.slice(0, 140))}
              onSelectionChange={titleMentions.handleSelectionChange}
              maxLength={140}
              placeholder={t("editPost.titlePlaceholder")}
              placeholderTextColor="#8B8D90"
              className="bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm mb-1"
            />
            <MentionSuggestions
              visible={titleMentions.showSuggestions}
              suggestions={titleMentions.suggestions}
              onSelect={titleMentions.selectMention}
              loading={titleMentions.loading}
            />
            <Text className="text-theme-neutrals-500 text-xs text-right mb-3">
              {title.length}/140
            </Text>
          </>
        ) : null}

        {/* Content warning — the post opens collapsed behind it. Empty takes it off. */}
        <Text className="text-theme-neutrals-300 text-xs font-semibold uppercase tracking-wider mb-1.5">
          {t("contentWarning.label")}
        </Text>
        <TextInput
          value={spoilerText}
          onChangeText={setSpoilerText}
          maxLength={CONTENT_WARNING_MAX}
          placeholder={t("contentWarning.placeholder")}
          placeholderTextColor="#8B8D90"
          className="bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm mb-3"
        />

        {/* Who can see it: Everyone, Followers only or Only me. */}
        {true ? (
          <>
            <Text className="text-theme-neutrals-300 text-xs font-semibold uppercase tracking-wider mb-1.5">
              {t("postVisibility.label")}
            </Text>
            <View className="flex-row flex-wrap mb-3">
              {audienceOptions.map((option) => (
                <TouchableOpacity
                  key={option}
                  onPress={() => setVisibility(option)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: visibility === option }}
                  className={`mr-2 mb-2 rounded-xl px-3 py-2 ${visibility === option ? "bg-white" : "bg-white/5 border border-white/10"}`}
                >
                  <Text className={`text-sm ${visibility === option ? "text-black font-semibold" : "text-white"}`}>
                    {option === "self" ? t("postVisibility.self") : t(`postVisibility.${option}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : null}

        {/* Who may quote it from now on. Quotes already made stay. */}
        <Text className="text-theme-neutrals-300 text-xs font-semibold uppercase tracking-wider mb-1.5">
          {t("quotePolicy.label")}
        </Text>
        <View className="flex-row mb-3">
          {(["public", "followers", "nobody"] as const).map((option) => (
            <TouchableOpacity
              key={option}
              onPress={() => setQuotePolicy(option)}
              accessibilityRole="button"
              accessibilityState={{ selected: quotePolicy === option }}
              className={`mr-2 rounded-xl px-3 py-2 ${quotePolicy === option ? "bg-white" : "bg-white/5 border border-white/10"}`}
            >
              <Text className={`text-sm ${quotePolicy === option ? "text-black font-semibold" : "text-white"}`}>
                {t(`quotePolicy.${option}`)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Who may reply from now on. Replies already made stay. */}
        <Text className="text-theme-neutrals-300 text-xs font-semibold uppercase tracking-wider mb-1.5">
          {t("replyPolicy.label")}
        </Text>
        <View className="flex-row flex-wrap mb-3">
          {(["public", "followers", "following", "mentioned"] as const).map((option) => (
            <TouchableOpacity
              key={option}
              onPress={() => setReplyPolicy(option)}
              accessibilityRole="button"
              accessibilityState={{ selected: replyPolicy === option }}
              className={`mr-2 mb-2 rounded-xl px-3 py-2 ${replyPolicy === option ? "bg-white" : "bg-white/5 border border-white/10"}`}
            >
              <Text className={`text-sm ${replyPolicy === option ? "text-black font-semibold" : "text-white"}`}>
                {t(`replyPolicy.${option}`)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Description — only shown if the post has a description */}
        {initialArticleBody !== undefined && <View className="mb-3">
          <Text className="text-theme-neutrals-300 text-xs font-semibold uppercase mb-1">{t("articles.body")}</Text>
          <TextInput value={articleBody} onChangeText={setArticleBody} maxLength={ARTICLE_RAW_MAX} multiline
            placeholder={t("articles.placeholder")} placeholderTextColor="#8B8D90"
            textAlignVertical="top" style={{ maxHeight: 320 }} className="bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm min-h-[220px]" />
          <Text className="text-theme-neutrals-500 text-xs text-right">{articleTextLength(articleBody).toLocaleString("en-US")}/20,000</Text>
        </View>}
        {initialDescription ? (
          <>
            <Text className="text-theme-neutrals-300 text-xs font-semibold uppercase tracking-wider mb-1.5">
              {t("work.fields.description")}
            </Text>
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
              numberOfLines={4}
              textAlignVertical="top"
              // Capped so long text scrolls inside the box and the count
              // under it never drops out of view.
              style={[{ maxHeight: 200 }, descSpareLine.style]}
              onContentSizeChange={descSpareLine.onContentSizeChange}
              className="bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm min-h-[80px] mb-1"
            />
            <PostFormatControls value={description} inputRef={descriptionRef} selectionRef={descriptionSelection}
              hasSelection={descriptionHasSelection} maxLength={descriptionMax} onChangeText={setDescription} />
            <MentionSuggestions
              visible={descMentions.showSuggestions}
              suggestions={descMentions.suggestions}
              onSelect={descMentions.selectMention}
              loading={descMentions.loading}
            />
            <Text className="text-theme-neutrals-500 text-xs text-right mb-3">
              {formatCharCount(description.length)}/{formatCharCount(descriptionMax)}
            </Text>
          </>
        ) : null}

        {/* Categories. Only this row waits for the list; the switches under it
            are drawn straight away so nothing drops in a moment later. */}
        <>
          <View className="mt-2" style={{ minHeight: 24 }}>
            {categoriesLoading ? null : <>
            {selectedCategories.length > 0 && (
              <View className="flex-row flex-wrap gap-2 mb-2">
                {selectedCategories.map((c) => (
                  <View
                    key={c}
                    className="flex-row items-center px-2.5 py-1 rounded-lg bg-theme-accent/15 border border-theme-accent/30"
                  >
                    <Text className="text-theme-accent text-xs font-medium">
                      {c.charAt(0).toUpperCase() + c.slice(1)}
                    </Text>
                    <TouchableOpacity onPress={() => removeCategory(c)} className="ml-1">
                      <Ionicons name="close" size={12} color="#F4F4F5" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
            {selectedCategories.length < 5 && (
              <TouchableOpacity
                onPress={() => setCategoryOpen(true)}
                activeOpacity={0.7}
                className="flex-row items-center"
              >
                <Ionicons name="pricetag-outline" size={18} color="#6F7174" />
                <Text className="text-theme-neutrals-400 text-sm ml-1.5">
                  {t("upload.addCategories")}
                </Text>
              </TouchableOpacity>
            )}
            </>}
          </View>

          {/* Shop board. Affiliate links a creator forgot to add at upload —
              the composer offers the same editor. */}
          <TouchableOpacity
            onPress={() => setShopSheetVisible(true)}
            activeOpacity={0.7}
            className="flex-row items-center justify-between mt-4 p-3 rounded-xl bg-white/[0.03] border border-white/10"
          >
            <View className="flex-1 mr-3">
              <Text className="text-white text-sm font-semibold">
                {shopLinks.length + listingIds.length
                  ? t("editPost.onShopBoard", { count: shopLinks.length + listingIds.length })
                  : t("editPost.addToShopBoard")}
              </Text>
              <Text className="text-theme-neutrals-400 text-xs mt-0.5">
                {t("editPost.shopBoardHint", { allowance: shopAllowance.allowance })}
              </Text>
            </View>
            <Ionicons name="bag-outline" size={18} color="#6F7174" />
          </TouchableOpacity>

          {/* Common Ground mode — readers reflect before their first reply.
              Same row shape as the comments toggle below. */}
          <TouchableOpacity
            onPress={() => setCommonGround(!commonGroundOn)}
            disabled={discussion.isLoading}
            activeOpacity={0.7}
            accessibilityRole="switch"
            accessibilityState={{ checked: commonGroundOn }}
            testID="common-ground-toggle"
            className="flex-row items-center justify-between mt-4 p-3 rounded-xl bg-white/[0.03] border border-white/10"
          >
            <View className="flex-1 mr-3">
              <Text className="text-white text-sm font-semibold">{t("conversation.commonGround.toggleLabel")}</Text>
              <Text className="text-theme-neutrals-400 text-xs mt-0.5">{t("conversation.commonGround.toggleHint")}</Text>
            </View>
            <View
              className={`w-11 h-6 rounded-full justify-center ${
                commonGroundOn ? "bg-white" : "bg-neutral-700"
              }`}
            >
              <View
                className={`w-5 h-5 rounded-full ${commonGroundOn ? "bg-zinc-950 " : "bg-white "}${
                  commonGroundOn ? "ml-[22px]" : "ml-0.5"
                }`}
              />
            </View>
          </TouchableOpacity>

          {/* Comments toggle. Mirrors web's EditPostModal so the same post
              reads the same on both clients. */}
          <TouchableOpacity
            onPress={() => setCommentsDisabled((v) => !v)}
            activeOpacity={0.7}
            accessibilityRole="switch"
            accessibilityState={{ checked: !commentsDisabled }}
            className="flex-row items-center justify-between mt-4 p-3 rounded-xl bg-white/[0.03] border border-white/10"
          >
            <View className="flex-1 mr-3">
              <Text className="text-white text-sm font-semibold">
                {commentsDisabled ? t("editPost.commentsOff") : t("editPost.allowComments")}
              </Text>
              <Text className="text-theme-neutrals-400 text-xs mt-0.5">
                {commentsDisabled
                  ? t("editPost.commentsOffHint")
                  : t("editPost.allowCommentsHint")}
              </Text>
            </View>
            <View
              className={`w-11 h-6 rounded-full justify-center ${
                commentsDisabled ? "bg-neutral-700" : "bg-white"
              }`}
            >
              <View
                className={`w-5 h-5 rounded-full ${commentsDisabled ? "bg-white " : "bg-zinc-950 "}${
                  commentsDisabled ? "ml-0.5" : "ml-[22px]"
                }`}
              />
            </View>
          </TouchableOpacity>

          {/* Made for kids. Above the content rating and separated from it, the
              same way the composer separates the two — they are opposites, and
              a mis-tap between them is expensive in both directions. Disabled
              while the post is marked mature: the server refuses the pair, and
              a switch that produces an unactionable error is worse than one
              that says why it is off. */}
          <TouchableOpacity
            onPress={() => !isMature && setIsForKids((v) => !v)}
            activeOpacity={isMature ? 1 : 0.7}
            accessibilityRole="switch"
            accessibilityState={{ checked: isForKids, disabled: isMature }}
            className={`flex-row items-center justify-between mt-3 p-3 rounded-xl bg-white/[0.03] border border-white/10 ${
              isMature ? "opacity-40" : ""
            }`}
          >
            <View className="flex-1 mr-3">
              <Text className="text-white text-sm font-semibold">
                {isForKids
                  ? t("upload.madeForKids", "Made for kids")
                  : t("upload.markMadeForKids", "Mark as made for kids")}
              </Text>
              <Text className="text-theme-neutrals-400 text-xs mt-0.5">
                {isMature
                  ? t(
                      "upload.madeForKidsBlockedByMature",
                      "A post marked mature cannot also be published for children.",
                    )
                  : isForKids
                    ? t(
                        "upload.madeForKidsOnDesc",
                        "Shown to children in Kids Mode, and off the ordinary feeds. Only Kids Mode can comment.",
                      )
                    : t(
                        "upload.madeForKidsOffDesc",
                        "Shows this post to children using Kids Mode, and takes it off the ordinary feeds.",
                      )}
              </Text>
            </View>
            <View
              className={`w-11 h-6 rounded-full justify-center ${
                isForKids ? "bg-emerald-500" : "bg-neutral-700"
              }`}
            >
              <View
                className={`w-5 h-5 rounded-full bg-white ${isForKids ? "ml-[22px]" : "ml-0.5"}`}
              />
            </View>
          </TouchableOpacity>

          {/* Content rating. Same switch the composer carries, for a post that
              is already out — refused with 403 once a moderator has rated it,
              and that message surfaces as-is. */}
          {MATURE_CONTENT_ENABLED && (
          <TouchableOpacity
            onPress={() => {
              // Marking mature clears the kids marking rather than letting the
              // creator send a contradiction the server refuses.
              setIsMature((v) => {
                if (!v) setIsForKids(false);
                return !v;
              });
            }}
            activeOpacity={0.7}
            accessibilityRole="switch"
            accessibilityState={{ checked: isMature }}
            className="flex-row items-center justify-between mt-3 p-3 rounded-xl bg-white/[0.03] border border-white/10"
          >
            <View className="flex-1 mr-3">
              <Text className="text-white text-sm font-semibold">
                {isMature ? t("editPost.markedMature") : t("editPost.markMature")}
              </Text>
              <Text className="text-theme-neutrals-400 text-xs mt-0.5">
                {isMature
                  ? t("editPost.markedMatureHint")
                  : t("editPost.markMatureHint")}
              </Text>
            </View>
            <View
              className={`w-11 h-6 rounded-full justify-center ${
                isMature ? "bg-amber-500" : "bg-neutral-700"
              }`}
            >
              <View
                className={`w-5 h-5 rounded-full bg-white ${
                  isMature ? "ml-[22px]" : "ml-0.5"
                }`}
              />
            </View>
          </TouchableOpacity>
          )}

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
        </>

        {/* Replace the file behind the post. The post survives — same link,
            same views, same comments — which is the entire reason this exists
            rather than "delete and re-upload over a typo in the last render". */}
        {canReplaceVideo && (
          <View className="mt-4">
            <Text className="text-theme-neutrals-300 text-xs font-medium mb-2">
              {t("editPost.videoFile")}
            </Text>
            <TouchableOpacity
              onPress={handleReplaceVideo}
              disabled={replacing || saving}
              activeOpacity={0.8}
              className="flex-row items-center justify-between p-3 rounded-xl bg-white/5 border border-white/10"
              style={{ opacity: replacing || saving ? 0.6 : 1 }}
            >
              <View className="flex-1 mr-3">
                <Text className="text-white text-sm font-medium">
                  {replacing
                    ? t("editPost.uploadingPercent", { percent: replaceProgress })
                    : t("editPost.replaceVideoFile")}
                </Text>
                <Text className="text-theme-neutrals-400 text-xs mt-0.5">
                  {t("editPost.replaceVideoHint")}
                </Text>
              </View>
              {replacing ? (
                <ActivityIndicator size="small" color="#a1a1aa" />
              ) : (
                <Ionicons name="cloud-upload-outline" size={20} color="#a1a1aa" />
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* Actions */}
        <View className="flex-row mt-2">
          <TouchableOpacity
            onPress={onClose}
            disabled={saving || replacing}
            className="flex-1 mr-2 py-3 rounded-xl bg-white/5 border border-white/10 items-center"
            activeOpacity={0.8}
          >
            <Text className="text-theme-neutrals-300 text-sm font-medium">
              {t("common.cancel")}
            </Text>
          </TouchableOpacity>
          <View className="flex-1">
            <AccentButtonGradient borderRadius={12}>
              <TouchableOpacity
                onPress={handleSave}
                disabled={saving || replacing || !hasChanges}
                className="py-3 items-center"
                style={{ opacity: hasChanges ? 1 : 0.4 }}
                activeOpacity={0.8}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text className="text-white text-sm font-semibold">{t("common.save")}</Text>
                )}
              </TouchableOpacity>
            </AccentButtonGradient>
          </View>
        </View>
      </ScrollView>
      </ErrorBoundary>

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
    </GlassModal>
  );
};

const EditPostModal = memo(EditPostModalComponent);
export default EditPostModal;
