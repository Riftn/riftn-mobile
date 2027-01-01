/** Looks other creators share. Free to add, and a copy once added. The twin of the web Live Studio's PackGallery. */
import React, { useDeferredValue, useState, type ComponentType } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PersonName } from "../../common/PersonName";
import PageContentSkeleton from "../../common/PageContentSkeleton";
import { KitButton, PageTabs } from "../../page/PageKit";
import { SettingsOptionModal } from "../../Settings/SettingsPrimitives";
import LoadErrorState from "../../ui/LoadErrorState";
import { toastError, toastSuccess } from "../../../libs";
import { formatCount } from "../../../libs/format-count";
import type { CreatorPack, OwnFont, StudioFx } from "../../../libs/live-overlay/fx/config";
import { REPORT_REASONS, browsePacks, isMissing, moderatePack, reportPack, reportedPacks, takePack, type PackSort, type ReportReason, type SharedPack } from "../../../services/overlay-packs.service";
import { FIELD } from "../WidgetSettingsForm";
import { TextButton } from "./controls";

export const galleryKey = ["overlay-packs"] as const;
const reviewKey = ["overlay-packs-review"] as const;
/** A search box over a handful of looks is only in the way. */
const ENOUGH = 4;
/** Every look shown is one that moves, so they come a few at a time. */
const STEP = 6;

interface Props {
  fx: StudioFx;
  moderator: boolean;
  /** Missing on a build that cannot draw them. */
  Preview?: ComponentType<{ pack: CreatorPack["base"]; own?: CreatorPack; fonts?: readonly OwnFont[] }>;
  /** Put a look among the creator's own. */
  onAdd: (shared: SharedPack) => void;
}

export function PackGallery({ fx, moderator, Preview, onAdd }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<PackSort>("new");
  const [text, setText] = useState("");
  const [room, setRoom] = useState(STEP);
  const [reporting, setReporting] = useState<SharedPack | null>(null);
  const q = useDeferredValue(text.trim());
  const found = useInfiniteQuery({
    queryKey: [...galleryKey, sort, q],
    queryFn: ({ pageParam }) => browsePacks(sort, q, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 60_000,
    retry: (count, err) => !isMissing(err) && count < 2,
  });
  const review = useQuery({ queryKey: reviewKey, queryFn: reportedPacks, enabled: moderator, staleTime: 30_000, retry: false });

  const take = useMutation({
    mutationFn: (card: SharedPack) => takePack(card.id),
    onSuccess: onAdd,
    onError: (err) => toastError(t(isMissing(err) ? "liveStudio.fx.gallery.gone" : "liveStudio.fx.gallery.failed")),
  });
  const report = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: ReportReason }) => reportPack(id, reason),
    onSuccess: () => toastSuccess(t("liveStudio.fx.gallery.reported")),
    onError: () => toastError(t("liveStudio.fx.gallery.failed")),
  });
  const judge = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "keep" | "remove" }) => moderatePack(id, action),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: reviewKey });
      void queryClient.invalidateQueries({ queryKey: galleryKey });
    },
    onError: () => toastError(t("liveStudio.fx.gallery.failed")),
  });

  if (found.error && isMissing(found.error)) return <Text className="text-theme-neutrals-400 text-sm">{t("liveStudio.fx.gallery.soon")}</Text>;
  const cards = found.data?.pages.flatMap((p) => p.items) ?? [];
  const has = (card: SharedPack) => fx.packs.some((p) => p.from?.id === card.id);
  const browsing = text !== "" || sort !== "new" || cards.length >= ENOUGH;
  const picture = (card: SharedPack) => (Preview ? <View pointerEvents="none"><Preview pack={card.pack.base} own={card.pack} fonts={card.font ? [card.font] : undefined} /></View> : null);
  const more = () => {
    setRoom((n) => n + STEP);
    if (room + STEP > cards.length && found.hasNextPage) void found.fetchNextPage();
  };

  return (
    <View className="gap-3">
      {review.data?.length ? (
        <View className="gap-2 border-b border-theme-neutrals-700 pb-3">
          <Text className="text-white text-sm font-semibold">{t("liveStudio.fx.gallery.review")}</Text>
          {review.data.slice(0, STEP).map((card) => (
            <View key={card.id} className="flex-row items-center gap-3">
              <View style={{ width: 112 }}>{picture(card)}</View>
              <View className="flex-1">
                <Text className="text-white text-sm font-medium" numberOfLines={1}>{card.pack.name}</Text>
                <Text className="text-theme-neutrals-400 text-xs" numberOfLines={1}>{[...new Set(card.reasons.map((r) => r.reason))].map((r) => t(`liveStudio.fx.gallery.reasons.${r}`, r)).join(", ")}</Text>
                <View className="flex-row flex-wrap gap-3">
                  <TextButton disabled={judge.isPending} label={`${t("liveStudio.fx.gallery.keep")}: ${card.pack.name}`} onPress={() => judge.mutate({ id: card.id, action: "keep" })}>{t("liveStudio.fx.gallery.keep")}</TextButton>
                  <TextButton disabled={judge.isPending} label={`${t("liveStudio.fx.gallery.takeDown")}: ${card.pack.name}`} onPress={() => judge.mutate({ id: card.id, action: "remove" })}>{t("liveStudio.fx.gallery.takeDown")}</TextButton>
                </View>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {browsing ? (
        <>
          <PageTabs<PackSort>
            size="sm"
            style={{ paddingHorizontal: 0, paddingVertical: 0 }}
            value={sort}
            onChange={(next) => {
              setSort(next);
              setRoom(STEP);
            }}
            tabs={(["new", "top"] as const).map((id) => ({ id, label: t(`liveStudio.fx.gallery.${id}`) }))}
          />
          <TextInput className={FIELD} style={{ height: 44 }} value={text} maxLength={40} autoCorrect={false} accessibilityLabel={t("liveStudio.fx.gallery.search")} placeholder={t("liveStudio.fx.gallery.search")} placeholderTextColor="#71717a" onChangeText={setText} />
        </>
      ) : null}
      {found.isLoading ? (
        <PageContentSkeleton section shape="grid" count={4} columns={2} />
      ) : found.isError && !cards.length ? (
        <LoadErrorState compact onRetry={() => found.refetch()} />
      ) : !cards.length ? (
        <Text className="text-theme-neutrals-400 text-sm">{t(q ? "liveStudio.fx.gallery.none" : "liveStudio.fx.gallery.empty")}</Text>
      ) : (
        <View className="flex-row flex-wrap justify-between" style={{ rowGap: 12 }}>
          {cards.slice(0, room).map((card) => (
            <View key={card.id} style={{ width: "48.5%" }}>
              {picture(card)}
              <Text className="text-white text-sm font-medium pt-1.5" numberOfLines={1}>{card.pack.name}</Text>
              <Text className="text-theme-neutrals-400 text-xs" numberOfLines={1}>
                <PersonName address={card.creator.address} person={card.creator} handle />
                {card.imports > 0 ? ` · ${t("liveStudio.fx.gallery.added", { count: card.imports, n: formatCount(card.imports) })}` : ""}
              </Text>
              {!card.mine ? (
                <View className="flex-row flex-wrap gap-2">
                  <TextButton disabled={has(card) || take.isPending} label={`${t("liveStudio.fx.gallery.add")}: ${card.pack.name}`} onPress={() => take.mutate(card)}>{t(has(card) ? "liveStudio.fx.gallery.have" : "liveStudio.fx.gallery.add")}</TextButton>
                  <TextButton label={`${t("liveStudio.fx.gallery.report")}: ${card.pack.name}`} onPress={() => setReporting(card)}>{t("liveStudio.fx.gallery.report")}</TextButton>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      )}
      {cards.length > room || found.hasNextPage ? <KitButton variant="quiet" disabled={found.isFetchingNextPage} label={t("common.loadMore")} onPress={more} /> : null}
      <SettingsOptionModal
        visible={!!reporting}
        onClose={() => setReporting(null)}
        title={t("liveStudio.fx.gallery.report")}
        value=""
        options={REPORT_REASONS.map((r) => ({ value: r, label: t(`liveStudio.fx.gallery.reasons.${r}`) }))}
        onSelect={(reason) => reporting && report.mutate({ id: reporting.id, reason: reason as ReportReason })}
      />
    </View>
  );
}
