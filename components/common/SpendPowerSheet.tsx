import { parsePostTarget } from '../../libs/post-target';
import { resolvePostTarget } from '../../libs/resolve-post-target';
import { useTranslation as _useCopy } from 'react-i18next';
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import LoadErrorState from "../ui/LoadErrorState";
/**
 * Spend one SuperPower, from the SuperPowers screen
 * =================================================
 * Native port of web's `SpendPowerDrawer`. Every bento on the SuperPowers
 * screen that this account actually holds is a button, and this is what opens
 * behind it.
 *
 * The screen used to tick a power and then leave you to find the surface it is
 * spent from — a post's options sheet, a comment, a Stage. At King Cobra that was
 * five ticks and one control; at Megalodon it is twelve ticks and two, which
 * reads as ten powers that do not work. They all work. What they need is a
 * target, and picking the target is the whole job of this sheet.
 *
 * **One box, two behaviours.** The post picker takes a search term *or* a
 * pasted link. Paste `https://riftn.com/app/post/2008`, the path, or the bare
 * number and it resolves that one post; type anything else and it searches.
 *
 * **Only offer what the server will accept.** Every refusal in the API's
 * `superpower.service.ts` runs before the allowance is taken, so a bad pick
 * costs nothing — but it still reads as broken, which is the thing being
 * fixed. Boost lists only posts under 14 days old and Second Wind only older
 * ones, Deep Current hides your own, Front Row lists only Stages you host that
 * have not ended. One rule stays with the server: Comment Anchor's "somebody
 * else's thread", because the comments endpoint does not return the post's
 * author and one request per row would spend the throttle budget on a list
 * that is mostly never picked.
 */

import { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
} from "react-native";
import PageContentSkeleton from "./PageContentSkeleton";
import SmartImage from "./SmartImage";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import { useBookBoost, useSuperpowerLadder, useSuperpowers } from "../../hooks/useSuperpowers";
import {
  powerHome,
  waitForSignalFlareReceipt,
  type SuperPowerInfo,
} from "../../services/superpower.service";
import { ageSuits, FRONT_ROW_STATUSES } from "../../libs/spendPowerTarget";
import { getNFT, getNFTs, getCategoriesCached } from "../../services/nft.service";
import { getUserReplies } from "../../services/user.service";
import { supabase } from "../../services/supabase";
import { getImageUrl, toastError, toastPromise, toastSuccess } from "../../libs";
import { superpowerErrorText } from "../../libs/superpower-error-text";
import SuperPowerIcon from "./SuperPowerIcon";
import { appLocale } from "../../libs/date.util";

import { formatCount } from '../../libs/format-count';
interface SpendPowerSheetProps {
  /** The power being spent. Null keeps the sheet closed. */
  power: SuperPowerInfo | null;
  address?: string | null;
  onClose: () => void;
}

export default function SpendPowerSheet({ power, address, onClose }: SpendPowerSheetProps) {
  const { t: _copy } = _useCopy();
  const { t, i18n } = useTranslation();
  const { data: status } = useSuperpowers();
  const { data: ladder } = useSuperpowerLadder();
  const book = useBookBoost();

  const [query, setQuery] = useSurfaceDraft("components/common/SpendPowerSheet.tsx:query", "");
  const [pickedPost, setPickedPost] = useState<number | null>(null);
  const [pickedComment, setPickedComment] = useState<string | null>(null);
  const [pickedStage, setPickedStage] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [targetAccount, setTargetAccount] = useSurfaceDraft("components/common/SpendPowerSheet.tsx:targetAccount", "");
  const [targetTiers, setTargetTiers] = useState<string[]>([]);

  const visible = !!power;
  const home = power ? powerHome(power.key) : "post";
  const me = address?.toLowerCase();

  // Reset between openings. A sheet that remembers the post you picked for a
  // different power is one tap from spending on the wrong thing.
  useEffect(() => {
    if (visible) return;
    setQuery.initialize("");
    setPickedPost(null);
    setPickedComment(null);
    setPickedStage(null);
    setCategory("");
    setTargetAccount.initialize("");
    setTargetTiers([]);
  }, [visible, setQuery, setTargetAccount]);

  const pastedId = parsePostTarget(query) ? query.trim() : null;
  const wantsPosts = visible && (home === "post" || home === "gift");

  const { data: pasted, isFetching: resolvingPaste } = useQuery({
    queryKey: ["spend-power-paste", pastedId],
    queryFn: async () => {
      const id = await resolvePostTarget(pastedId!);
      return id ? getNFT(id) : null;
    },
    enabled: wantsPosts && pastedId !== null,
    retry: false,
    staleTime: 60_000,
  });

  const { data: found, isFetching: searching, isLoadingError: postsFailed, refetch: refetchPosts } = useQuery({
    queryKey: ["spend-power-search", home, me, query],
    queryFn: () =>
      getNFTs({
        minter: home === "gift" ? undefined : me,
        search: query.trim() || undefined,
        sortMode: "new",
        unit: 30,
        page: 0,
      }),
    enabled: wantsPosts && pastedId === null && (home !== "gift" || query.trim().length > 1),
    staleTime: 30_000,
  });

  const { data: replies, isFetching: loadingComments, isLoadingError: commentsFailed, refetch: refetchComments } = useQuery({
    queryKey: ["spend-power-comments", me],
    queryFn: () => getUserReplies({ address: me!, page: 1, limit: 30 }),
    enabled: visible && home === "comment" && !!me,
    staleTime: 30_000,
  });

  const { data: stages, isFetching: loadingStages, isLoadingError: stagesFailed, refetch: refetchStages } = useQuery({
    queryKey: ["spend-power-stages", me],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audio_spaces")
        .select("id, title, status")
        .ilike("host_wallet_address", me!)
        .in("status", FRONT_ROW_STATUSES)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data ?? [];
    },
    enabled: visible && home === "stage" && !!me,
    staleTime: 30_000,
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["dehub-categories"],
    queryFn: () => getCategoriesCached(),
    enabled: visible && power?.key === "trend_jacker",
    staleTime: 60 * 60 * 1000,
  });

  const tierNames = ((ladder?.tiers ?? []) as any[])
    .map(row => row.name)
    .filter(Boolean) as string[];

  const posts = useMemo(() => {
    const rows: any[] =
      pastedId !== null
        ? (pasted as any)?.result
          ? [(pasted as any).result]
          : []
        : ((found as any)?.result ?? []);
    return rows.filter(row => {
      if (!ageSuits(power?.key, row?.createdAt)) return false;
      if (home !== "gift") return true;
      // A gift only lands on somebody else's post. An unknown author is left in
      // and refused by the server rather than hidden.
      const author = row?.minter ? String(row.minter).toLowerCase() : null;
      return !author || !me || author !== me;
    });
  }, [pastedId, pasted, found, power?.key, home, me]);

  const signals = power?.key === "signal_flare";
  const left = signals
    ? (status?.signalsLeft ?? status?.boostsLeft ?? 0)
    : (status?.boostsLeft ?? 0);
  const statusTier = (status?.tier ?? "").toLowerCase();
  const isMegalodon =
    statusTier.includes("megalodon") ||
    statusTier.includes("megalodon");

  const selectedPost =
    home === "post" || home === "gift"
      ? posts.find(row => Number((row as any)?.tokenId) === pickedPost)
      : null;

  const signalFlarePeople = signals
    ? Number(
        (selectedPost as any)?.creator?.followers ??
          (selectedPost as any)?.creator?.follower_count ??
          (selectedPost as any)?.followers ??
          (selectedPost as any)?.followerCount ??
          (selectedPost as any)?.creator?.followersList?.length ??
          (selectedPost as any)?.followersList?.length ??
          0,
      )
    : null;

  const targetChosen =
    home === "page"
      ? !!category
      : home === "comment"
        ? !!pickedComment
        : home === "stage"
          ? !!pickedStage
          : pickedPost !== null;

  const targetingChosen =
    power?.key === "precision_strike"
      ? targetAccount.trim().length > 0
      : power?.key === "harpoon"
        ? targetTiers.length > 0
        : true;

  const canSpend = !!power && left > 0 && targetChosen && targetingChosen && !book.isPending;

  const handleSpend = () => {
    if (!power || !canSpend) return;
    book.mutate(
      {
        tokenId: home === "post" || home === "gift" ? (pickedPost as number) : 0,
        power: power.key,
        category: power.key === "trend_jacker" ? category : undefined,
        commentId: home === "comment" ? (pickedComment as string) : undefined,
        stageId: home === "stage" ? (pickedStage as string) : undefined,
        targetAccount: power.key === "precision_strike" ? targetAccount.trim() : undefined,
        targetTiers: power.key === "harpoon" ? targetTiers : undefined,
      },
      {
        onSuccess: (booking: any) => {
          if (power.key === "signal_flare" || power.key === "harpoon") {
            const label = power.key === "harpoon" ? t("copy.58d9fe00d99c", { defaultValue: "Harpoon" }) : t("copy.6cbfc163d979", { defaultValue: "Signal Flare" });
            void toastPromise(waitForSignalFlareReceipt(booking.id), {
              loading: t("superpowers.countingNotifications"),
              success: recipients =>
                recipients === null
                  ? t("superpowers.flareSentPending", { label })
                  : t("superpowers.flareNotified", { label, count: recipients }),
            });
          } else {
            toastSuccess(
              t("superpowers.spentFor", {
                power: power.label,
                minutes: booking?.minutes,
                defaultValue: `${power.label} running for ${booking?.minutes} minutes`,
              }),
            );
          }
          onClose();
        },
        // Known server sentences are translated; unknown ones fall back to a translated line.
        onError: (error: any) =>
          toastError(
            superpowerErrorText(
              error,
              t,
              i18n.language,
              power.key === "signal_flare" || power.key === "harpoon"
                ? "superpowers.errors.flareFailed"
                : "superpowers.boostFailed",
            ),
          ),
      },
    );
  };

  const loadingPosts = resolvingPaste || searching;

  const row = (picked: boolean) =>
    `flex-row items-center gap-3 rounded-2xl border p-3 ${
      picked ? "border-white/40 bg-white/10" : "border-white/10"
    }`;

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent>
      {/* The panel caps its height; shrinking here (not a % max-height, which
          resolves against nothing) keeps the Spend button on screen and lets
          the list scroll instead. */}
      <View className="px-5 pb-8 pt-4" style={{ flexShrink: 1 }}>
        <View className="mb-3 flex-row items-center justify-between gap-3">
          <View className="min-w-0 flex-1 flex-row items-center gap-2">
            {power ? <SuperPowerIcon power={power.key} style={{ width: 32, height: 32 }} /> : null}
            <Text className="text-lg font-semibold text-white">{power?.label}</Text>
          </View>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t("common.close")}>
            <Icon name="X" size={18} color="#A1A1AA" />
          </Pressable>
        </View>

        <SheetScrollView
          style={{ flexShrink: 1 }}
          contentContainerClassName="gap-3"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-[13px] leading-5 text-zinc-400">{power?.summary}</Text>

          {power?.key === "trend_jacker" ? (
            <View className="flex-row flex-wrap gap-2">
              {categories.map(name => {
                const picked = category === name;
                return (
                  <Pressable accessibilityState={{ selected: picked }}
                    key={name}
                    onPress={() => setCategory(picked ? "" : name)}
                    className={`rounded-lg border px-3 py-1.5 ${
                      picked ? "border-white/40 bg-white/15" : "border-white/10"
                    }`}
                  >
                    <Text className={`text-xs ${picked ? "text-white" : "text-zinc-400"}`}>{name}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {home === "post" || home === "gift" ? (
            <>
              <View className="flex-row items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3">
                <Icon name="Search" size={16} color="#71717A" />
                <TextInput
                  value={query}
                  onChangeText={text => {
                    setQuery(text);
                    setPickedPost(null);
                    setPickedComment(null);
                  }}
                  placeholder={
                    home === "gift"
                      ? t("superpowers.findTheirPost", {
                          defaultValue: "Paste their post link, or search",
                        })
                      : t("superpowers.findMyPost", {
                          defaultValue: "Search your posts, or paste a link",
                        })
                  }
                  placeholderTextColor="#71717A"
                  autoCapitalize="none"
                  autoCorrect={false}
                  // 16px or iOS zooms the whole sheet on focus.
                  className="flex-1 py-3 text-[16px] text-white"
                />
              </View>

              {loadingPosts ? (
                <PageContentSkeleton section count={3} style={{ paddingVertical: 12 }} />
              ) : null}

              {!loadingPosts && postsFailed ? <LoadErrorState compact onRetry={refetchPosts} /> : null}
              {!loadingPosts && !postsFailed && posts.length === 0 ? (
                <Text className="py-4 text-xs text-zinc-500">
                  {home === "gift" && query.trim().length < 2
                    ? t("superpowers.searchToGift", {
                        defaultValue: "Search for a post, or paste a link to one.",
                      })
                    : power?.key === "boost"
                      ? t("superpowers.noRecentPosts14", {
                          defaultValue: "Nothing here from the last 14 days. Anything older takes a Second Wind.",
                        })
                      : power?.key === "second_wind"
                        ? t("superpowers.noOlderPosts14", {
                            defaultValue: "Nothing here older than 14 days. Anything newer takes a Boost.",
                          })
                        : t("superpowers.noPostsFound", { defaultValue: "No posts found." })}
                </Text>
              ) : null}

              {posts.map((post: any) => {
                const id = Number(post.tokenId);
                const picked = pickedPost === id;
                const thumb = getImageUrl(post.imageUrl || post.thumbnailUrl || "", 96);
                const postText = String(post.description ?? "").trim();
                const postTitle = String(post.name ?? "").trim();
                const hasVideo = Boolean(
                  post.videoUrl || post.media_url || post.postType === "video" || post.media_type === "video",
                );
                return (
                  <Pressable
                    key={id}
                    onPress={() => setPickedPost(picked ? null : id)}
                    className={row(picked)}
                  >
                    {thumb ? (
                      <SmartImage
                        source={{ uri: thumb }}
                        recyclingKey={thumb}
                        contentFit="cover"
                        style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.05)" }}
                      />
                    ) : (
                      <View className="h-14 w-14 items-center justify-center rounded-xl bg-white/[0.07]">
                        <Icon name={hasVideo ? "Play" : "SquarePen"} size={22} color="#A1A1AA" />
                      </View>
                    )}
                    <View className="min-w-0 flex-1">
                      <Text numberOfLines={2} className="text-sm leading-5 text-white">
                        {postText || postTitle || _copy("copy.a17c49cfedad", { defaultValue: "Post #{{value1}}", value1: id })}
                      </Text>
                      {postText && postTitle && postText !== postTitle ? (
                        <Text numberOfLines={1} className="mt-0.5 text-[11px] text-zinc-400">
                          {postTitle}
                        </Text>
                      ) : null}
                      <Text className="mt-0.5 text-[11px] text-zinc-500">
                        {post.createdAt ? new Date(post.createdAt).toLocaleDateString(appLocale()) : `#${id}`}
                      </Text>
                    </View>
                    {picked ? <Icon name="Check" size={16} color="#4ADE80" /> : null}
                  </Pressable>
                );
              })}
            </>
          ) : null}

          {home === "comment" ? (
            <>
              <Text className="text-xs text-zinc-500">
                {t("superpowers.anchorNeedsTheirThread", {
                  defaultValue:
                    "Pins your comment to the top of someone else's thread. On your own post it's free.",
                })}
              </Text>
              {loadingComments ? (
                <PageContentSkeleton section round count={3} style={{ paddingVertical: 12 }} />
              ) : null}
              {!loadingComments && commentsFailed ? <LoadErrorState compact onRetry={refetchComments} /> : null}
              {!loadingComments && !commentsFailed && ((replies as any)?.result?.items ?? []).length === 0 ? (
                <Text className="py-4 text-xs text-zinc-500">
                  {t("superpowers.noComments", { defaultValue: "You have not commented yet." })}
                </Text>
              ) : null}
              {(((replies as any)?.result?.items ?? []) as any[]).map(comment => {
                const id = String(comment.id);
                const picked = pickedComment === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => setPickedComment(picked ? null : id)}
                    className={row(picked)}
                  >
                    <View className="min-w-0 flex-1">
                      <Text numberOfLines={2} className="text-sm text-white">
                        {comment.content}
                      </Text>
                      <Text className="text-[11px] text-zinc-500">#{comment.tokenId}</Text>
                    </View>
                    {picked ? <Icon name="Check" size={16} color="#4ADE80" /> : null}
                  </Pressable>
                );
              })}
            </>
          ) : null}

          {home === "stage" ? (
            <>
              {loadingStages ? (
                <PageContentSkeleton section count={3} style={{ paddingVertical: 12 }} />
              ) : null}
              {!loadingStages && stagesFailed ? <LoadErrorState compact onRetry={refetchStages} /> : null}
              {!loadingStages && !stagesFailed && (stages ?? []).length === 0 ? (
                <Text className="py-4 text-xs text-zinc-500">
                  {t("superpowers.noStages", {
                    defaultValue: "No Stage of yours is live or scheduled right now.",
                  })}
                </Text>
              ) : null}
              {((stages ?? []) as any[]).map(stage => {
                const picked = pickedStage === stage.id;
                return (
                  <Pressable
                    key={stage.id}
                    onPress={() => setPickedStage(picked ? null : stage.id)}
                    className={row(picked)}
                  >
                    <View className="min-w-0 flex-1">
                      <Text numberOfLines={1} className="text-sm text-white">
                        {stage.title}
                      </Text>
                      <Text className="text-[11px] text-zinc-500">{stage.status}</Text>
                    </View>
                    {picked ? <Icon name="Check" size={16} color="#4ADE80" /> : null}
                  </Pressable>
                );
              })}
            </>
          ) : null}

          {power?.key === "precision_strike" ? (
            <View className="gap-1.5">
              <Text className="text-xs text-zinc-400">
                {t("superpowers.aimAtAccount", { defaultValue: "Whose followers should see it?" })}
              </Text>
              <TextInput
                value={targetAccount}
                onChangeText={setTargetAccount}
                placeholder={t("superpowers.aimPlaceholder", {
                  defaultValue: "Username or wallet address",
                })}
                placeholderTextColor="#71717A"
                autoCapitalize="none"
                autoCorrect={false}
                className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-[16px] text-white"
              />
            </View>
          ) : null}

          {power?.key === "harpoon" ? (
            <View className="gap-1.5">
              <Text className="text-xs text-zinc-400">
                {t("superpowers.aimAtTiers", { defaultValue: "Which badge tiers should see it?" })}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {tierNames.map(name => {
                  const picked = targetTiers.includes(name);
                  return (
                    <Pressable accessibilityState={{ selected: picked }}
                      key={name}
                      onPress={() =>
                        setTargetTiers(prev =>
                          prev.includes(name) ? prev.filter(x => x !== name) : [...prev, name],
                        )
                      }
                      className={`rounded-lg border px-3 py-1.5 ${
                        picked ? "border-white/40 bg-white/15" : "border-white/10"
                      }`}
                    >
                      <Text className={`text-xs ${picked ? "text-white" : "text-zinc-400"}`}>
                        {name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
        </SheetScrollView>

        <Pressable
          onPress={handleSpend}
          disabled={!canSpend}
          className={`mt-4 items-center rounded-xl border border-white/20 py-3 ${
            canSpend ? "bg-white/10" : "opacity-50"
          }`}
        >
          {book.isPending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text className="text-sm text-white">
              {left < 1
                ? // A Signal Flare comes out of a second pot the same size as the
                  // boost one, so "no boosts left" is the wrong sentence for it.
                  signals
                  ? t("superpowers.noFlaresLeft", {
                      defaultValue: "No Signal Flares left this cycle",
                    })
                  : t("superpowers.noBoostsLeft", { defaultValue: "No boosts left this cycle" })
                : signals
                  ? isMegalodon
                    ? _copy("copy.8e4b97ca7c6e", { defaultValue: "Signal Flare to everyone" })
                    : _copy("copy.8ae18739e3f7", { defaultValue: "Signal Flare to {{value1}} people", value1: formatCount(signalFlarePeople ?? 0) })
                  : t("superpowers.spendFor", {
                      power: power?.label ?? "",
                      minutes: status?.minutesPerBoost ?? 0,
                      defaultValue: `${power?.label ?? "Spend"} for ${status?.minutesPerBoost ?? 0} minutes`,
                    })}
            </Text>
          )}
        </Pressable>
      </View>
    </GlassModal>
  );
}
