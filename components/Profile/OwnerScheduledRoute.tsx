/**
 * The Scheduled tab on your own profile (ProfileTabs is only ever your own):
 * your posts still waiting to go out, from GET /api/scheduled_posts, which
 * reads the caller from the token. Same query as the Planned screen, so a
 * change on either shows on both. Each one can be edited, moved or cancelled.
 */
import { shownVisibility } from "../../libs/post-visibility";
import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import React, { useCallback, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ScheduleSheet from "../Upload/ScheduleSheet";
import EditPostModal from "../common/EditPostModal";
import Icon from "../ui/Icon";
import { ScenePane, useKitColors } from "../page/PageKit";
import { appLocale } from "../../libs/date.util";
import { countdownParts, useMinuteTick } from "../../libs/countdown";
import { getImageUrl } from "../../libs/misc";
import { toastError, toastSuccess } from "../../libs/toast";
import { deletePost, getNFT } from "../../services/nft.service";
import { getMyScheduledPosts, moveScheduledPost, type ScheduledPost } from "../../services/scheduled.service";
import ProfileEmptyState from "./ProfileEmptyState";
import { OnlyYouNote } from "./OwnerDraftsRoute";
import { PaneAnimatedScrollView } from "./profilePaneScroll";
import PageContentSkeleton from "../common/PageContentSkeleton";

export default function OwnerScheduledRoute({ address, listHeader, onScroll }: {
  address?: string;
  listHeader?: React.ReactElement | null;
  onScroll?: any;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const wallet = (address || "").toLowerCase();
  const queryClient = useQueryClient();
  const now = useMinuteTick();
  const locale = appLocale();
  const [moving, setMoving] = useState<ScheduledPost | null>(null);
  const [editing, setEditing] = useState<ScheduledPost | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const posts = useQuery({ queryKey: ["planned-posts", wallet], queryFn: getMyScheduledPosts, enabled: !!wallet, staleTime: 15_000 });
  const list = useMemo(
    () => (posts.data || [])
      .filter((p) => !Number.isNaN(new Date(p.scheduledAt).getTime()))
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()),
    [posts.data],
  );

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["planned-posts"] });
  }, [queryClient]);

  const run = async (post: ScheduledPost, job: () => Promise<unknown>, done?: string) => {
    if (busy != null) return;
    setBusy(post.tokenId);
    try {
      await job();
      if (done) toastSuccess(done);
      refresh();
    } catch (err: any) {
      toastError(err?.message || t("planned.moveFailed", { defaultValue: "Could not move it. Try again." }));
    } finally {
      setBusy(null);
      setConfirming(null);
    }
  };

  const cancel = (post: ScheduledPost) => {
    if (confirming !== post.tokenId) {
      setConfirming(post.tokenId);
      return;
    }
    void run(post, () => deletePost(post.tokenId), t("planned.cancelled", { defaultValue: "Cancelled" }));
  };

  const chip = (active = false) => [styles.chip, { backgroundColor: active ? c.activeBg : c.chipBg, borderWidth: c.isMinimal && !active ? 1 : 0, borderColor: c.hairline }];
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const dayLabel = (at: Date) =>
    at.toDateString() === today.toDateString()
      ? t("whenSheet.today", { defaultValue: "Today" })
      : at.toDateString() === tomorrow.toDateString()
        ? t("whenSheet.tomorrow", { defaultValue: "Tomorrow" })
        : at.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });

  return (
    <PaneAnimatedScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
      {listHeader}
      {posts.isLoading ? (
        <PageContentSkeleton section pane count={5} style={{ paddingVertical: 12 }} />
      ) : list.length === 0 ? (
        <ProfileEmptyState
          kind="posts"
          title={t("profile.ownerQueue.scheduledEmptyTitle", { defaultValue: "Nothing scheduled" })}
          subtitle={t("profile.ownerQueue.scheduledEmpty", { defaultValue: 'Schedule a post while making it and it waits here until it goes out. Only you can see it.' })}
        />
      ) : (
        <View style={{ paddingBottom: TAB_BAR_PAGE_END }}>
          <ScenePane edge>
          <OnlyYouNote />
          {list.map((post) => {
            const at = new Date(post.scheduledAt);
            const img = post.imageUrls?.[0] || post.imageUrl;
            const image = img ? getImageUrl(img, 120) : null;
            const countdown = countdownParts(at, now);
            const time = at.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
            const isBusy = busy === post.tokenId;
            const isConfirming = confirming === post.tokenId;
            return (
              <View key={post.tokenId} style={[styles.row, { borderBottomColor: c.hairline }]}>
                <View style={[styles.thumb, { backgroundColor: c.chipBg }]}>
                  {image ? (
                    <Image source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  ) : (
                    <Icon name="Clock" size={20} color="hsla(220,3%,45%,1)" />
                  )}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={styles.title}>
                    {post.name || post.description || t("planned.untitledPost", { defaultValue: "Post" })}
                  </Text>
                  <Text numberOfLines={1} style={styles.meta}>
                    {dayLabel(at)} · {time}
                    {countdown ? ` · ${t("whenSheet.startsIn", { defaultValue: "Starts in {{time}}", time: countdown })}` : ""}
                  </Text>
                  <View style={styles.actions}>
                    <Pressable disabled={isBusy} onPress={() => setEditing(post)} hitSlop={6}>
                      <View style={chip()}><Text style={[styles.chipText, { color: c.chipInk }]}>{t("common.edit", { defaultValue: "Edit" })}</Text></View>
                    </Pressable>
                    <Pressable disabled={isBusy} onPress={() => setMoving(post)} hitSlop={6}>
                      <View style={chip()}><Text style={[styles.chipText, { color: c.chipInk }]}>{t("planned.move", { defaultValue: "Move" })}</Text></View>
                    </Pressable>
                    <Pressable disabled={isBusy} onPress={() => cancel(post)} hitSlop={6}>
                      <View style={chip(isConfirming)}>
                        <Text style={[styles.chipText, { color: isConfirming ? c.activeInk : c.chipInk }]}>
                          {isConfirming
                            ? t("planned.confirmCancel", { defaultValue: "Tap again to cancel" })
                            : t("planned.cancel", { defaultValue: "Cancel" })}
                        </Text>
                      </View>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })}
          </ScenePane>
        </View>
      )}

      <ScheduleSheet
        visible={!!moving}
        onClose={() => setMoving(null)}
        scheduledDate={moving ? new Date(moving.scheduledAt) : null}
        kind="post"
        minimumMinutes={0}
        moving
        onSchedule={(date) => {
          const post = moving;
          setMoving(null);
          if (post && date) {
            void run(post, () => moveScheduledPost(post.tokenId, date), t("planned.moved", {
              defaultValue: "Moved to {{when}}",
              when: date.toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }),
            }));
          }
        }}
      />

      {editing ? (
        <ScheduledPostEditor key={editing.tokenId} post={editing} onClose={() => setEditing(null)} onSaved={refresh} />
      ) : null}
    </PaneAnimatedScrollView>
  );
}

/**
 * The ordinary edit sheet, filled from the post itself: the scheduled list
 * only carries a title and text, and the sheet shows (and compares against)
 * every setting, so it waits for the full post before it opens.
 */
function ScheduledPostEditor({ post, onClose, onSaved }: { post: ScheduledPost; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const info = useQuery({
    queryKey: ["scheduled-post-info", post.tokenId],
    queryFn: async () => (await getNFT(post.tokenId)).result as any,
    staleTime: 0,
  });
  React.useEffect(() => {
    if (!info.isError) return;
    toastError(t("common.failedToLoad", { defaultValue: "Couldn't load" }));
    onClose();
  }, [info.isError, onClose, t]);
  const nft = info.data;
  if (!nft) return null;
  const categories = Array.isArray(nft.category) ? nft.category : nft.category ? [nft.category] : [];
  return (
    <EditPostModal
      visible
      onClose={onClose}
      tokenId={post.tokenId}
      initialTitle={nft.name || nft.title || ""}
      initialDescription={nft.description || ""}
      initialCategories={categories}
      initialContentRating={nft.contentRating}
      initialForKids={nft.forKids}
      initialSpoilerText={nft.spoilerText}
      initialQuotePolicy={nft.quotePolicy}
      initialLicense={nft.license}
      initialReplyPolicy={nft.replyPolicy}
      initialVisibility={shownVisibility(nft)}
      initialShopLinks={nft.shopLinks}
      canReplaceVideo={nft.postType === "video"}
      onSuccess={() => { onClose(); onSaved(); }}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  thumb: { width: 48, height: 48, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  meta: { color: "rgba(255,255,255,0.55)", fontSize: 12, marginTop: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  chip: { height: 32, borderRadius: 10, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  chipText: { fontSize: 12, fontWeight: "600" },
});
