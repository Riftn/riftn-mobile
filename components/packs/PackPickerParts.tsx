/**
 * Creator packs inside the chat picker: the Stickers tab, and the pack row
 * above the GIF search — the mobile twin of dehubweb's
 * components/app/packs/PackPickerParts.tsx. Picking a sticker or a pack GIF
 * sends it down the same path as a GIPHY GIF (`onPick(url)`), so every chat
 * surface that already takes GIFs takes these with no changes of its own.
 */

import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { CHIP_FADE, FadeEdgeRow } from "../ui/FadeEdgeRow";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { useTranslation } from "react-i18next";
import SkeletonBlock from "../Feed/SkeletonBlock";
import SmartImage from "../common/SmartImage";
import Icon from "../ui/Icon";
import { usePickerPacks, type CreatorPack, type PackItem, type PackKind } from "../../libs/creator-packs/api";
import { packName } from "../../libs/creator-packs/name";
import { usePackWallet, usePacksNavigation } from "./PackGate";
import { IS_APP_STORE_BUILD } from "../../config/storefront";
import LoadErrorState from "../ui/LoadErrorState";

export function PackCover({ pack, size }: { pack: Pick<CreatorPack, "cover_url" | "name">; size: number }) {
  return pack.cover_url ? (
    <SmartImage
      source={{ uri: pack.cover_url }}
      recyclingKey={pack.cover_url}
      style={{ width: size, height: size }}
      contentFit="contain"
    />
  ) : (
    <View style={{ width: size, height: size }} className="items-center justify-center">
      <Text className="text-[10px] font-semibold text-theme-neutrals-400">{pack.name.slice(0, 2).toUpperCase()}</Text>
    </View>
  );
}

export function PackStrip({
  kind,
  packs,
  active,
  onChange,
  leading,
  saved,
  beforeLeave,
}: {
  kind: PackKind;
  packs: CreatorPack[];
  active: string | null;
  onChange: (id: string | null) => void;
  /** A first chip for the non-pack source (GIPHY), selected when `active` is null. */
  leading?: string;
  /** The Saved GIFs chip, first in the row. */
  saved?: { active: boolean; onPress: () => void };
  /** Closes the picker before the packs screen opens. */
  beforeLeave?: () => void;
}) {
  const { t } = useTranslation();
  const { openPacks } = usePacksNavigation(beforeLeave, kind);
  return (
    <FadeEdgeRow
      fadeWidth={CHIP_FADE}
      contentContainerStyle={{ gap: 4, paddingVertical: 6, alignItems: "center" }}
      style={{ flexGrow: 0, flexShrink: 0 }}
    >
      {saved && (
        <Pressable
          onPress={saved.onPress}
          accessibilityRole="tab"
          accessibilityState={{ selected: saved.active }}
          className={`h-9 px-3 rounded-lg flex-row items-center justify-center ${saved.active ? "bg-white" : ""}`}
          style={{ gap: 5 }}
        >
          <Icon name="Bookmark" size={13} color={saved.active ? "#000000" : "#A1A1AA"} />
          <Text className="text-[11px] font-semibold" style={{ color: saved.active ? "#000000" : "#A1A1AA" }}>
            {t("savedGifs.tab")}
          </Text>
        </Pressable>
      )}
      {leading && (
        <Pressable
          onPress={() => onChange(null)}
          accessibilityRole="tab"
          accessibilityState={{ selected: active === null && !saved?.active }}
          className={`h-9 px-3 rounded-lg items-center justify-center ${active === null && !saved?.active ? "bg-white" : ""}`}
        >
          <Text className={`text-[11px] font-semibold ${active === null && !saved?.active ? "text-black" : "text-theme-neutrals-400"}`}>
            {leading}
          </Text>
        </Pressable>
      )}
      {packs.map((p) => (
        <Pressable
          key={p.id}
          onPress={() => onChange(p.id)}
          accessibilityRole="tab"
          accessibilityLabel={packName(t, p)}
          accessibilityState={{ selected: active === p.id }}
          className={`w-9 h-9 rounded-lg overflow-hidden items-center justify-center ${
            active === p.id ? "bg-white/15 border border-white/40" : ""
          }`}
        >
          <PackCover pack={p} size={30} />
        </Pressable>
      ))}
      <Pressable
        onPress={openPacks}
        accessibilityRole="button"
        accessibilityLabel={t("creatorPacks.manage")}
        className="w-9 h-9 rounded-lg items-center justify-center"
      >
        <Icon name="Plus" size={16} color="#A1A1AA" />
      </Pressable>
    </FadeEdgeRow>
  );
}

export function PackGrid({ kind, items, onSelect }: { kind: PackKind; items: PackItem[]; onSelect: (url: string) => void }) {
  const gif = kind === "gif";
  // A GIF fills its tile, so the tile waits in the loading wash. A sticker has no tile.
  const Tile = gif ? SkeletonBlock : View;
  return (
    <View className="flex-row flex-wrap">
      {items.map((it) => (
        <Pressable
          key={it.id}
          onPress={() => onSelect(it.image_url)}
          accessibilityRole="button"
          accessibilityLabel={it.emoji ?? undefined}
          className={gif ? "w-1/2 p-1" : "w-1/4 p-1"}
        >
          <Tile
            className={`w-full rounded-lg overflow-hidden ${gif ? "" : "p-1"}`}
            style={{ aspectRatio: gif ? 16 / 9 : 1 }}
          >
            <SmartImage
              source={{ uri: it.image_url }}
              recyclingKey={it.image_url}
              style={{ width: "100%", height: "100%" }}
              contentFit={gif ? "cover" : "contain"}
            />
          </Tile>
        </Pressable>
      ))}
    </View>
  );
}

function EmptyPacks({ kind, beforeLeave }: { kind: PackKind; beforeLeave?: () => void }) {
  const { t } = useTranslation();
  const { openPacks } = usePacksNavigation(beforeLeave, kind);
  return (
    <View className="items-center px-4 py-8" style={{ gap: 10 }}>
      <Text className="text-xs text-theme-neutrals-400 text-center">
        {/* The sticker hint says a badge creates packs; the App Store build doesn't. */}
        {t(kind === "gif" ? "creatorPacks.emptyGifs" : IS_APP_STORE_BUILD ? "creatorPacks.noneYet" : "creatorPacks.emptyStickers")}
      </Text>
      <Pressable
        onPress={openPacks}
        accessibilityRole="button"
        className="h-8 px-3 rounded-lg bg-white items-center justify-center"
      >
        <Text className="text-black text-xs font-semibold">
          {t(IS_APP_STORE_BUILD ? "creatorPacks.browse" : "creatorPacks.browseCreate")}
        </Text>
      </Pressable>
    </View>
  );
}

/** The Stickers tab. */
export function StickerPanel({ onSelect, beforeLeave }: { onSelect: (url: string) => void; beforeLeave?: () => void }) {
  const wallet = usePackWallet();
  const { packs, items, loading, failed, refetch } = usePickerPacks(wallet, "sticker");
  const [active, setActive] = useState<string | null>(null);
  const current = active && packs.some((p) => p.id === active) ? active : packs[0]?.id ?? null;

  if (loading) {
    return (
      <PageContentSkeleton section shape="grid" columns={4} count={12} style={{ paddingHorizontal: 8, paddingTop: 8 }} />
    );
  }
  if (failed && !(current && items[current])) return <LoadErrorState compact onRetry={refetch} />;
  if (!packs.length) return <EmptyPacks kind="sticker" beforeLeave={beforeLeave} />;
  return (
    <View className="flex-1">
      <PackStrip kind="sticker" packs={packs} active={current} onChange={setActive} beforeLeave={beforeLeave} />
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
        <PackGrid kind="sticker" items={(current && items[current]) || []} onSelect={onSelect} />
      </ScrollView>
    </View>
  );
}

/** GIF packs for the GIF tab: the strip, and the selected pack's items (null = show GIPHY). */
export function useGifPacks() {
  const wallet = usePackWallet();
  const { packs, items } = usePickerPacks(wallet, "gif");
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (active && !packs.some((p) => p.id === active)) setActive(null);
  }, [active, packs]);
  return { packs, items: active ? items[active] ?? [] : null, active, setActive };
}
