/**
 * The fractions you own, as tiles, with chips on top to narrow them down
 * (photos, videos, music, posts that earn, hidden). Same as web.
 *
 * Hide from list keeps the post yours and only takes it out of sight: it waits
 * under Hidden, and leaves your profile's Cards tab too (one shared list).
 * Hold a tile (or pick Select from its menu) to hide or sell several at once.
 *
 * Posts you deleted while holding all their fractions get a chip of their own,
 * where the fractions can be deleted too.
 *
 * The bar for the selection floats above the scroll, so the state lives in
 * `useOwnedFractions` and the page places both parts.
 */
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon, { type IconName } from "../ui/Icon";
import { PageTabs } from "../page/PageKit";
import type { FractionListing } from "../../hooks/useFractionMarket";
import type { PortfolioPosition } from "../../hooks/useFractionPortfolio";
import { useHiddenCards } from "../../hooks/useHiddenCards";
import { formatCount } from "../../libs/format-count";
import { haptic } from "../../libs/haptics";
import { cardKey } from "../../libs/hidden-cards";
import { fractionAsks, type NftAsk } from "../../libs/my-asks";
import { filterOwned, type OwnedFilter } from "../../libs/owned-fractions";
import { getEarningPosts } from "../../services/earnings.service";
import ThemeSurface from "../ui/ThemeSurface";
import DeletedFractions from "./DeletedFractions";
import BulkDeleteSheet from "./BulkDeleteSheet";
import BulkSellSheet from "./BulkSellSheet";
import { ActionRow } from "./FractionActionsSheet";
import FractionPositionGrid from "./FractionPositionGrid";
import { FractionSheet } from "./SheetParts";

const NO_LISTINGS: FractionListing[] = [];

export function useOwnedFractions(wallet: string | null | undefined, positions: PortfolioPosition[], deletedPosts: PortfolioPosition[] = [], listings: FractionListing[] = NO_LISTINGS, nftPrices?: Map<string, NftAsk>) {
  const [chip, setFilterState] = useState<OwnedFilter>("all");
  /** Null = not selecting. */
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const { hidden, setHidden, saving } = useHiddenCards(wallet);
  const asks = useMemo(() => new Map<string, number | NftAsk>([...(nftPrices ?? []), ...fractionAsks(listings)]), [nftPrices, listings]);
  const visible = positions.filter((p) => !hidden.has(cardKey(p)));
  const onSale = visible.filter((p) => asks.has(cardKey(p))).length;
  // A chip goes away with the last deleted post, or the last one for sale.
  const filter = (chip === "deleted" && !deletedPosts.length) || ((chip === "sale" || chip === "unsold") && !onSale) ? "all" : chip;
  const { data: earners } = useQuery({
    queryKey: ["earning-posts", wallet?.toLowerCase()],
    queryFn: getEarningPosts,
    enabled: !!wallet,
    staleTime: 5 * 60_000,
  });
  const earning = useMemo(() => (earners ? new Set(earners.map((e) => String(e.tokenId))) : null), [earners]);
  const shown = useMemo(() => filterOwned(positions, filter, hidden, earning, asks), [positions, filter, hidden, earning, asks]);
  const hiddenCount = useMemo(() => positions.filter((p) => hidden.has(cardKey(p))).length, [positions, hidden]);
  return {
    filter,
    setFilter: (id: OwnedFilter) => {
      setFilterState(id);
      setPicked(null);
    },
    picked,
    setPicked,
    toggle: (key: string) =>
      setPicked((prev) => {
        const next = new Set(prev ?? []);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    chosen: picked ? shown.filter((p) => picked.has(cardKey(p))) : [],
    hidden,
    setHidden,
    saving,
    hiddenCount,
    asks,
    onSale,
    unsold: visible.length - onSale,
    hasEarning: !!earning,
    shown,
    deletedPosts,
  };
}
type Owned = ReturnType<typeof useOwnedFractions>;

export function OwnedFractions({ owned, onOpen, onSell, onSend }: {
  owned: Owned;
  onOpen: (tokenId: string) => void;
  onSell: (position: PortfolioPosition) => void;
  onSend: (position: PortfolioPosition) => void;
}) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState<PortfolioPosition | null>(null);
  const { filter, picked, hidden, shown, deletedPosts } = owned;
  const inHidden = filter === "hidden";
  const select = (p: PortfolioPosition) => {
    haptic.press();
    owned.setPicked(new Set([cardKey(p)]));
  };
  const menuHidden = !!menu && hidden.has(cardKey(menu));

  return (
    <View style={styles.wrap}>
      <PageTabs<OwnedFilter>
        wrap
        size="sm"
        style={styles.chips}
        value={filter}
        onChange={owned.setFilter}
        tabs={[
          { id: "all", label: t("fractions.all") },
          ...(owned.onSale ? [
            { id: "sale" as const, label: t("fractions.forSaleTab", { defaultValue: "For sale" }), count: owned.onSale },
            { id: "unsold" as const, label: t("fractions.notForSale", { defaultValue: "Not for sale" }), count: owned.unsold || undefined },
          ] : []),
          { id: "photos", label: t("fractions.ownPhotos", { defaultValue: "Photos" }) },
          { id: "videos", label: t("fractions.ownVideos", { defaultValue: "Videos" }) },
          { id: "music", label: t("fractions.ownMusic", { defaultValue: "Music" }) },
          ...(owned.hasEarning ? [{ id: "earning" as const, label: t("fractions.ownEarning", { defaultValue: "With earnings" }) }] : []),
          { id: "hidden", label: t("fractions.ownHidden", { defaultValue: "Hidden" }), count: owned.hiddenCount || undefined },
          ...(deletedPosts.length ? [{ id: "deleted" as const, label: t("fractions.delDeleted", { defaultValue: "Deleted posts" }), count: deletedPosts.length }] : []),
        ]}
      />
      {filter === "deleted" ? (
        <DeletedFractions positions={deletedPosts} />
      ) : shown.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            {inHidden ? t("fractions.ownNoneHidden", { defaultValue: "Nothing hidden" }) : t("fractions.ownNoneMatch", { defaultValue: "None of your fractions here" })}
          </Text>
          {inHidden ? (
            <Text style={styles.emptyHint}>
              {t("fractions.ownNoneHiddenHint", { defaultValue: "Posts you hide from this list wait here. They leave your profile too, and you still own them." })}
            </Text>
          ) : null}
        </View>
      ) : (
        <FractionPositionGrid
          positions={shown}
          asks={owned.asks}
          onOpen={onOpen}
          onSell={onSell}
          onSend={onSend}
          onMore={setMenu}
          onHold={select}
          picked={picked}
          onToggle={(p) => {
            haptic.select();
            owned.toggle(cardKey(p));
          }}
        />
      )}
      <FractionSheet
        visible={!!menu}
        onClose={() => setMenu(null)}
        title={menu?.title?.trim() || t("fractions.postNumber", { id: menu?.tokenId ?? "" })}
      >
        <View style={styles.menu}>
          <ActionRow
            icon={menuHidden ? "Eye" : "EyeOff"}
            title={menuHidden ? t("fractions.ownShow", { defaultValue: "Show in list" }) : t("fractions.ownHide", { defaultValue: "Hide from list" })}
            hint={menuHidden
              ? t("cards.showOnListHint", { defaultValue: "Visitors see this card on your profile again." })
              : t("cards.removeFromListHint", { defaultValue: "Hides it from your profile. You still own it." })}
            onPress={() => {
              if (menu) void owned.setHidden(menu, !menuHidden);
              setMenu(null);
            }}
            testID="owned-fraction-hide"
          />
          <ActionRow
            icon="Check"
            title={t("fractions.ownSelect", { defaultValue: "Select" })}
            onPress={() => {
              if (menu) select(menu);
              setMenu(null);
            }}
            testID="owned-fraction-select"
          />
        </View>
      </FractionSheet>
    </View>
  );
}

const BarButton: React.FC<{ icon: IconName; label: string; onPress: () => void; disabled?: boolean; iconOnly?: boolean }> = ({ icon, label, onPress, disabled, iconOnly }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={label}
    style={({ pressed }) => ({ opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}
  >
    <View style={styles.barButton}>
      <Icon name={icon} size={16} color="#FFFFFF" />
      {iconOnly ? null : <Text style={styles.barButtonText}>{label}</Text>}
    </View>
  </Pressable>
);

/** Hide and Sell for the selection. Placed by the page, over its scroll. */
export function OwnedFractionsBar({ owned, listings, bottom }: { owned: Owned; listings: FractionListing[]; bottom: number }) {
  const { t } = useTranslation();
  const [selling, setSelling] = useState(false);
  const [removing, setRemoving] = useState(false);
  const { picked, chosen, setPicked } = owned;
  const inHidden = owned.filter === "hidden";
  return (
    <>
      {picked ? (
        <Animated.View entering={FadeInDown.duration(180)} exiting={FadeOutDown.duration(140)} style={[styles.barSlot, { bottom }]} accessibilityRole="toolbar" testID="owned-bulk-bar">
          <View style={styles.bar}>
            <ThemeSurface radius={12} />
            <Text style={styles.barText} numberOfLines={1}>
              {t("fractions.ownSelected", { n: formatCount(chosen.length), defaultValue: "{{n}} selected" })}
            </Text>
            <BarButton
              icon={inHidden ? "Eye" : "EyeOff"}
              label={inHidden ? t("fractions.ownShowShort", { defaultValue: "Show" }) : t("fractions.ownHideShort", { defaultValue: "Hide" })}
              disabled={!chosen.length || owned.saving}
              onPress={() => {
                void owned.setHidden(chosen, !inHidden).then((saved) => {
                  if (saved) setPicked(null);
                });
              }}
            />
            <BarButton icon="Tag" label={t("fractions.sell")} disabled={!chosen.length} onPress={() => setSelling(true)} />
            <BarButton icon="Trash2" iconOnly label={t("fractions.delFractions", { defaultValue: "Delete fractions" })} disabled={!chosen.length} onPress={() => setRemoving(true)} />
            <BarButton icon="X" iconOnly label={t("fractions.cancel")} onPress={() => setPicked(null)} />
          </View>
        </Animated.View>
      ) : null}
      <BulkDeleteSheet
        visible={removing}
        onClose={() => setRemoving(false)}
        positions={chosen}
        onDone={() => {
          setRemoving(false);
          setPicked(null);
        }}
      />
      <BulkSellSheet
        visible={selling}
        onClose={() => setSelling(false)}
        positions={chosen}
        listings={listings}
        onDone={() => {
          setSelling(false);
          setPicked(null);
        }}
        onPartial={(keys) => setPicked((prev) => new Set([...(prev ?? [])].filter((k) => !keys.includes(k))))}
      />
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  chips: { paddingHorizontal: 0, paddingVertical: 0 },
  empty: { alignItems: "center", gap: 6, paddingVertical: 28, paddingHorizontal: 20 },
  emptyText: { color: "#D4D4D8", fontSize: 13, textAlign: "center" },
  emptyHint: { color: "#A1A1AA", fontSize: 12, textAlign: "center", lineHeight: 17 },
  menu: { gap: 8 },
  barSlot: { position: "absolute", left: 16, right: 16 },
  bar: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    padding: 6,
    borderRadius: 12,
    overflow: "hidden",
  },
  barText: { flex: 1, color: "#FFFFFF", fontSize: 13, fontWeight: "600", paddingStart: 8 },
  barButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, height: 40, minWidth: 40, paddingHorizontal: 10 },
  barButtonText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
});
