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
import { formatCount } from "../../libs/format-count";
import { getAvatarUrl } from "../../libs/misc";
import { ownerRows, type OwnerRow } from "../../libs/owner-rows";
import { personName } from "../../libs/person-name";
import { getFractionHistory } from "../../services/fraction-history.service";

const SHOWN = 5;
/** iPhone: a profile can only come up once the sheet over the page has gone. */
const AFTER_SHEET_MS = Platform.OS === "ios" ? 420 : 0;

function Row({ row, supply, past, onLeave }: { row: OwnerRow; supply: number; past?: boolean; onLeave?: () => void }) {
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
        <Avatar uri={getAvatarUrl(row.avatar ?? found?.avatarImageUrl, 32)} name={personName(found ?? row, row.address)} size={32} />
        <Text style={styles.name} numberOfLines={1}><PersonName address={row.address} person={row} /></Text>
      </View>
      {!past && supply > 1 ? <Text style={styles.share}>{formatCount(row.balance)} · {row.percent}%</Text> : null}
    </Pressable>
  );
}

function Group({ title, rows, ...rest }: { title: string; rows: OwnerRow[]; supply: number; past?: boolean; onLeave?: () => void }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const more = !all && rows.length > SHOWN;
  return (
    <View>
      <Text style={styles.title}>{title}</Text>
      {(all ? rows : rows.slice(0, SHOWN)).map((r) => <Row key={r.address} row={r} {...rest} />)}
      {more ? (
        <Pressable onPress={() => setAll(true)} accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
          <Text style={styles.share}>{t("nftMarket.showAll", { defaultValue: "Show all" })}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function OwnersSection({ tokenId, readOwner, readKey, onLeave, wrap = (owners) => owners }: {
  /** The Riftn post or NFT. */
  tokenId?: string | number | null;
  /** An NFT from another collection: reads its single owner from the chain. */
  readOwner?: () => Promise<string | null>;
  readKey?: string;
  /** Inside a sheet: closes it, so the profile isn't left underneath. */
  onLeave?: () => void;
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
  return wrap(
    <View style={{ gap: 12 }} testID="owners">
      <Group title={title} rows={rows.now} supply={supply} onLeave={onLeave} />
      <Group title={t("nftMarket.pastOwners", { defaultValue: "Past owners" })} rows={rows.past} supply={supply} past onLeave={onLeave} />
    </View>,
  );
}

const styles = StyleSheet.create({
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingVertical: 6 },
  person: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  name: { flex: 1, minWidth: 0, color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  share: { color: "#A1A1AA", fontSize: 13 },
  more: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
