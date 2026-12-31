/** Who owns an NFT or a post's fractions: everyone holding some now, then people who used to. */
import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import Avatar from "../common/Avatar";
import { PersonName } from "../common/PersonName";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { useMaybeUserProfileSheet } from "../../context/UserProfileSheetContext";
import { usePersonLookup } from "../../hooks/usePersonName";
import { fractionDistribution } from "../../libs/fractionOwnership";
import Icon from "../ui/Icon";
import FractionHistorySheet from "./FractionHistorySheet";
import { formatCount } from "../../libs/format-count";
import { getAvatarUrl } from "../../libs/misc";
import { ownerRows, type OwnerRow } from "../../libs/owner-rows";
import { personName } from "../../libs/person-name";
import { getFractionHistory } from "../../services/fraction-history.service";

const SHOWN = 5;
/** iPhone: a profile can only come up once the sheet over the page has gone. */
const AFTER_SHEET_MS = Platform.OS === "ios" ? 420 : 0;

function Row({ row, supply, past, color, onLeave }: { row: OwnerRow; supply: number; past?: boolean; color?: string; onLeave?: () => void }) {
<<<<<<< z849
=======
  const { t } = useTranslation();
>>>>>>> origin/p5790
  const profile = useMaybeUserProfileSheet();
  const found = usePersonLookup(row.address, row);
  const open = () => {
    const show = () => profile?.showUserProfile(row.username || found?.username || row.address);
    if (!onLeave) return show();
    onLeave();
    setTimeout(show, AFTER_SHEET_MS);
  };
  return (
    <Pressable
      onPress={open}
      disabled={!profile}
      accessibilityRole="button"
      testID={past ? "past-owner" : "owner"}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
    >
      <View style={[styles.person, past && { opacity: 0.6 }]}>
        {color ? <View style={[styles.marker, { backgroundColor: color }]} /> : null}
        <Avatar uri={getAvatarUrl(row.avatar ?? found?.avatarImageUrl, 32)} name={personName(found ?? row, row.address)} size={32} />
        {color ? (
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.held} numberOfLines={1}><PersonName address={row.address} person={row} /></Text>
<<<<<<< z849
            <Text style={styles.share}>{row.balance}/{supply} ({row.percent}%)</Text>
=======
            <Text style={styles.share}>{t("postInfo.copiesOf", { n: row.balance, supply, percent: row.percent })}</Text>
>>>>>>> origin/p5790
          </View>
        ) : (
          <Text style={styles.name} numberOfLines={1}><PersonName address={row.address} person={row} /></Text>
        )}
      </View>
      {!past && !color && supply > 1 ? <Text style={styles.share}>{formatCount(row.balance)} · {row.percent}%</Text> : null}
    </Pressable>
  );
}

function Group({ title, rows, colors, ...rest }: { title?: string; colors?: Map<string, string>; rows: OwnerRow[]; supply: number; past?: boolean; onLeave?: () => void }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  return (
    <View>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {(all ? rows : rows.slice(0, SHOWN)).map((r) => <Row key={r.address} row={r} color={colors?.get(r.address)} {...rest} />)}
      {!all && SHOWN < rows.length ? (
        <Pressable onPress={() => setAll(true)} accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
          <Text style={styles.share}>{t("nftMarket.showAll", { defaultValue: "Show all" })}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function OwnersSection({ tokenId, readOwner, readKey, onLeave, page, wrap = (owners) => owners }: {
  /** The Riftn post or NFT. */
  tokenId?: string | number | null;
  /** An NFT from another collection: reads its single owner from the chain. */
  readOwner?: () => Promise<string | null>;
  readKey?: string;
  /** Inside a sheet: closes it, so the profile isn't left underneath. */
  onLeave?: () => void;
  /** On a post's page: laid out like a post's fractions, each owner in their own colour. */
  page?: boolean;
  /** On a page: the box the page puts its sections in. */
  wrap?: (owners: React.ReactElement) => React.ReactElement;
}) {
  const { t } = useTranslation();
  const id = tokenId == null ? "" : String(tokenId);
  const history = useQuery({
    queryKey: ["fraction-history", id],
    queryFn: () => getFractionHistory(id),
    enabled: !!id,
    staleTime: 30_000,
    retry: 1,
  });
  const single = useQuery({
    queryKey: ["nft-owner", readKey],
    queryFn: async () => (await readOwner!()) || null,
    enabled: !id && !!readOwner && !!readKey,
    staleTime: 30_000,
    retry: 1,
  });
  const [historyOpen, setHistoryOpen] = useState(false);
  const supply = id ? history.data?.supply ?? 1 : 1;
  const rows = id
    ? ownerRows(history.data)
    : single.data
      ? { now: [{ address: single.data, username: null, displayName: null, avatar: null, balance: 1, percent: 100 }], past: [] }
      : null;
  const title = t("nftPro.colOwners", { defaultValue: "Owners" });

  if (id ? history.isLoading : single.isLoading) {
    return wrap(
      <View>
        <Text style={styles.title}>{title}</Text>
        <PageContentSkeleton section style={{ paddingHorizontal: 0 }} />
      </View>,
    );
  }
  if (!rows || (!rows.now.length && !rows.past.length)) return null;
  if (page && supply > 1) {
    const shares = fractionDistribution(rows.now.map((r) => ({ ...r, name: personName(r, r.address) })), supply);
    return wrap(
      <View style={{ gap: 10 }} testID="owners">
        <View style={styles.between}>
<<<<<<< z849
          <Text style={styles.head}>{title}</Text>
=======
          <Text style={styles.head}>{t("postInfo.postOwnership")}</Text>
>>>>>>> origin/p5790
          <Pressable onPress={() => setHistoryOpen(true)} accessibilityRole="button" testID="fraction-history-button" hitSlop={8} style={styles.history}>
            <Icon name="Network" size={13} color="#fff" />
            <Text style={styles.historyText}>{t("fractionHistory.button")}</Text>
          </Pressable>
        </View>
        <FractionHistorySheet tokenId={id} visible={historyOpen} onClose={() => setHistoryOpen(false)} />
        <View style={styles.between}>
          <Text style={styles.head}>{t("postInfo.distribution")}</Text>
          <Text style={styles.historyText}>{t("postInfo.owner", { count: rows.now.length })}</Text>
        </View>
        <View style={styles.bar}>
          {shares.map((r) => <View key={r.address} style={{ width: r.width, backgroundColor: r.color }} />)}
        </View>
        <Group rows={rows.now} supply={supply} colors={new Map(shares.map((r) => [r.address, r.color]))} onLeave={onLeave} />
        <Group title={t("nftMarket.pastOwners", { defaultValue: "Past owners" })} rows={rows.past} supply={supply} past onLeave={onLeave} />
      </View>,
    );
  }
  return wrap(
    <View style={{ gap: 12 }} testID="owners">
      <Group title={title} rows={rows.now} supply={supply} onLeave={onLeave} />
      <Group title={t("nftMarket.pastOwners", { defaultValue: "Past owners" })} rows={rows.past} supply={supply} past onLeave={onLeave} />
    </View>,
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  head: { color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: "600" },
  history: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.12)" },
  historyText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  bar: { flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.1)" },
  marker: { width: 10, height: 10, borderRadius: 5 },
  held: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingVertical: 6 },
  person: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  name: { flex: 1, minWidth: 0, color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  share: { color: "#A1A1AA", fontSize: 13 },
  more: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
