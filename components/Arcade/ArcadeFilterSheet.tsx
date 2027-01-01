/** Every filter of the Arcade's list in one sheet. Twin of riftn-web components/app/arcade/ArcadeFinder.tsx. */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import NameBadge from "../common/NameBadge";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { SheetScrollView } from "../ui/DraggableSheet";
import { KitButton } from "../page/PageKit";
import { MarketChip } from "../NftMarket/MarketChips";
import { factsOf, SORTS, WAYS, type Genre, type Look, type Sort, type Way } from "../../config/arcade-finder";
import { formatCount } from "../../libs/format-count";
import type { AccountSummary } from "../../services/user.service";

export interface ArcadeMaker { name: string; handle?: string; avatar?: string; profile?: AccountSummary }

export const WAY_ICON = { single: "User", multi: "Users", online: "Globe" } as const;

/** Single player, multiplayer, online: all that a game has. */
export function Ways({ id, words, ink }: { id: string; words: Record<Way, string>; ink?: object }) {
  const { ways } = factsOf(id);
  return (
    <View style={styles.ways}>
      {WAYS.filter((way) => ways.includes(way)).map((way) => (
        <View key={way} style={styles.way}>
          <Icon name={WAY_ICON[way]} size={13} color={(ink as { color?: string } | undefined)?.color ?? "#D4D4D8"} />
          <Text style={[styles.wayWord, ink]}>{words[way]}</Text>
        </View>
      ))}
    </View>
  );
}

/** Face, name, badge and @username, as a post shows its author. */
export function MakerLine({ maker, size = 36 }: { maker: ArcadeMaker; size?: number }) {
  return (
    <View style={styles.maker}>
      <Avatar uri={maker.avatar} name={maker.name.replace(/^@/, "")} size={size} />
      <View style={styles.makerWords}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>{maker.name}</Text>
          {/* A tap on the badge belongs to the row. */}
          <View pointerEvents="none"><NameBadge address={maker.profile?.address} user={badgeUser(maker)} size={14} lineHeight={20} /></View>
        </View>
        {maker.handle && maker.name !== `@${maker.handle}` ? <Text style={styles.handle} numberOfLines={1}>{`@${maker.handle}`}</Text> : null}
      </View>
    </View>
  );
}
export const badgeUser = ({ profile, handle }: ArcadeMaker) => profile ? { address: profile.address, username: handle, badgeBalance: profile.badgeBalance ?? undefined, badgeLock: profile.badgeLock } : null;

export default function ArcadeFilterSheet({ visible, onClose, look, onChange, onClear, left, found, genres, makers, words }: {
  visible: boolean;
  onClose: () => void;
  look: Look;
  onChange: (next: Partial<Look>) => void;
  onClear: () => void;
  /** How many games are left with this picked too. */
  left: (next: Partial<Look>) => number;
  found: number;
  genres: Genre[];
  makers: ArcadeMaker[];
  words: { way: Record<Way, string>; genre: Record<Genre, string>; sort: Record<Sort, string> };
}) {
  const { t } = useTranslation();
  const row = (key: string, on: boolean, games: number, press: () => void, inside: React.ReactNode) => (
    <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !on && !games }} disabled={!on && !games} onPress={press}
      style={({ pressed }) => ({ opacity: !on && !games ? 0.45 : pressed ? 0.85 : 1 })}>
      <View style={[styles.row, on && styles.rowOn]}>
        {inside}
        {games > 0 && <Text style={styles.total}>{formatCount(games)}</Text>}
      </View>
    </Pressable>
  );
  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" surface="theme">
      <Text style={styles.title}>{t("arcade.filters")}</Text>
      <SheetScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <View>
          <Text style={styles.head}>{t("arcade.howYouPlay")}</Text>
          {WAYS.map((way) => row(way, look.way === way, left({ way }), () => onChange({ way: look.way === way ? null : way }), (
            <>
              <Icon name={WAY_ICON[way]} size={18} color="#FFFFFF" />
              <Text style={styles.word}>{words.way[way]}</Text>
            </>
          )))}
        </View>
        <View>
          <Text style={styles.head}>{t("arcade.genre")}</Text>
          <View style={styles.chips}>
            {genres.map((genre) => {
              const on = look.genre === genre, empty = !on && !left({ genre });
              return (
                <View key={genre} pointerEvents={empty ? "none" : "auto"} accessibilityElementsHidden={empty} style={empty && styles.empty}>
                  <MarketChip label={words.genre[genre]} on={on} onPress={() => onChange({ genre: on ? null : genre })} />
                </View>
              );
            })}
          </View>
        </View>
        <View>
          <Text style={styles.head}>{t("arcade.creator")}</Text>
          {makers.map((maker) => row(maker.name, look.creator === maker.name, left({ creator: maker.name }), () => onChange({ creator: look.creator === maker.name ? null : maker.name }), <MakerLine maker={maker} />))}
        </View>
        <View>
          <Text style={styles.head}>{t("arcade.sort")}</Text>
          <View style={styles.chips}>
            {SORTS.map((sort) => <MarketChip key={sort} label={words.sort[sort]} on={look.sort === sort} onPress={() => onChange({ sort })} />)}
          </View>
        </View>
      </SheetScrollView>
      <View style={styles.foot}>
        <KitButton variant="quiet" label={t("arcade.clearFilters")} disabled={!look.way && !look.genre && !look.creator} onPress={onClear} />
        <KitButton style={styles.done} label={t("arcade.showGames", { count: found })} onPress={onClose} />
      </View>
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  title: { color: "#FFFFFF", fontSize: 18, lineHeight: 24, fontWeight: "700", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
  scroll: { maxHeight: 520 },
  body: { paddingHorizontal: 16, paddingBottom: 16, gap: 22 },
  head: { color: "#FFFFFF", fontSize: 14, lineHeight: 20, fontWeight: "600", marginBottom: 8 },
  row: { minHeight: 44, marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8, flexDirection: "row", alignItems: "center", gap: 12 },
  rowOn: { backgroundColor: "rgba(255,255,255,0.16)" },
  word: { flex: 1, color: "#FFFFFF", fontSize: 14, lineHeight: 20 },
  total: { color: "#D4D4D8", fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] },
  empty: { opacity: 0.45 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  maker: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  makerWords: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: "row", alignItems: "center" },
  name: { flexShrink: 1, color: "#FFFFFF", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  handle: { color: "#D4D4D8", fontSize: 13, lineHeight: 18 },
  ways: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 2 },
  way: { flexDirection: "row", alignItems: "center", gap: 4 },
  wayWord: { color: "#D4D4D8", fontSize: 12, lineHeight: 16 },
  foot: { flexDirection: "row", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  done: { flex: 1 },
});
