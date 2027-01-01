/**
 * Fraction ownership history as a family tree: the creator on top, a branch
 * to everyone who ever got some, each line labelled with when, how many and
 * the price paid. People who sold out stay in the tree, greyed.
 * Port of web's FractionHistoryDrawer.
 */
import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useQuery } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import PersonAvatar from "../common/PersonAvatar";
import { useThemeRootStyle } from "../../context/ThemeContext";
import { getAvatarUrl } from "../../libs/misc";
import { personName } from "../../libs/person-name";
import { TOTAL_FRACTIONS } from "../../hooks/useFractionMarket";
import { formatCount } from "../../libs/format-count";
import { getFractionHistory, type FractionHistoryNode, type FractionMove } from "../../services/fraction-history.service";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { shortDay } from "../../libs/date.util";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const nameOf = (n: FractionHistoryNode) => personName(n, short(n.address));

function moveLabel(m: FractionMove, t: TFunction, copies: boolean): string {
  const date = shortDay(m.at);
  const amountText = copies ? formatCount(m.quantity) : t("fractionHistory.count", { count: m.quantity, formatted: formatCount(m.quantity) });
  const how =
    m.kind === "trade"
      ? m.pricePerFraction != null && m.pricePerFraction > 0
        ? t("fractionHistory.boughtAt", { price: formatCount(m.pricePerFraction) })
        : t("fractionHistory.claimedFree")
      : t(`fractionHistory.${m.kind}`);
  return `${date} · ${amountText} · ${how}`;
}

function Branch({ node, kids, supply, known, onLeave, isCreator }: {
  node: FractionHistoryNode;
  kids: Map<string, FractionHistoryNode[]>;
  supply: number;
  known: boolean;
  onLeave: () => void;
  isCreator?: boolean;
}) {
  const { t } = useTranslation();
  // An NFT's copies: a plain number, without the word fractions.
  const copies = supply !== TOTAL_FRACTIONS;
  const children = kids.get(node.address) ?? [];
  const former = known && node.balance <= 0;
  return (
    <View style={{ gap: 4 }}>
      {node.via ? (
        <Text style={styles.line}>{moveLabel(node.via, t, copies)}</Text>
      ) : !isCreator ? (
        <Text style={styles.line}>{t("fractionHistory.noRecord")}</Text>
      ) : null}
      <View style={[styles.card, former && { opacity: 0.45 }]} testID={former ? "history-former" : "history-holder"}>
        <PersonAvatar person={node} onLeave={onLeave} uri={getAvatarUrl(node.avatar, 36)} name={nameOf(node)} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.name} numberOfLines={1}>{nameOf(node)}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {isCreator ? `${t("fractionHistory.creator")} · ` : ""}
            {!known
              ? t("fractionHistory.balanceUnknown")
              : former
                ? t("fractionHistory.soldOut")
                : t("fractionHistory.holds", { count: node.balance, formatted: formatCount(node.balance), pct: Math.round((node.balance / supply) * 1000) / 10 })}
          </Text>
        </View>
      </View>
      {node.received.slice(1).map((m, i) => (
        <Text key={i} style={[styles.line, { paddingLeft: 12 }]}>
          {t("fractionHistory.alsoFrom", { line: moveLabel(m, t, copies) })}
        </Text>
      ))}
      {children.length > 0 && (
        <View style={styles.children}>
          {children.map((c) => (
            <Branch key={c.address} node={c} kids={kids} supply={supply} known={known} onLeave={onLeave} />
          ))}
        </View>
      )}
    </View>
  );
}

export default function FractionHistorySheet({ tokenId, visible, onClose }: { tokenId: number | string; visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const rootStyle = useThemeRootStyle();
  const { data, isLoading } = useQuery({
    queryKey: ["fraction-history", String(tokenId)],
    queryFn: () => getFractionHistory(tokenId),
    enabled: visible,
    staleTime: 30_000,
    retry: 1,
  });
  const { root, kids } = useMemo(() => {
    const kids = new Map<string, FractionHistoryNode[]>();
    let root: FractionHistoryNode | undefined;
    for (const n of data?.nodes ?? []) {
      if (!n.parent) { root = n; continue; }
      const list = kids.get(n.parent) ?? [];
      list.push(n);
      kids.set(n.parent, list);
    }
    for (const list of kids.values()) list.sort((a, b) => (a.via?.at ?? "~").localeCompare(b.via?.at ?? "~"));
    return { root, kids };
  }, [data]);

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" scrollable>
      <View style={[{ paddingHorizontal: 16, paddingBottom: 28, gap: 12 }, rootStyle]} testID="fraction-history-sheet">
        <View style={{ alignItems: "center", paddingTop: 12 }}>
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)" }} />
        </View>
        <Text style={styles.title}>{t("fractionHistory.title")}</Text>
        {isLoading ? (
          <PageContentSkeleton section style={{ paddingHorizontal: 0 }} />
        ) : !data || !root ? (
          <Text style={[styles.sub, { textAlign: "center", paddingVertical: 20 }]}>{t("fractionHistory.unavailable")}</Text>
        ) : (
          <>
            <Branch node={root} kids={kids} supply={data.supply} known={data.balancesKnown} onLeave={onClose} isCreator />
            {data.untracked > 0 && (
              <Text style={styles.line}>{data.supply !== TOTAL_FRACTIONS ? t("fractionHistory.untrackedCopies", { formatted: formatCount(data.untracked), defaultValue: "Moved outside Riftn: {{formatted}}" }) : t("fractionHistory.untracked", { count: data.untracked, formatted: formatCount(data.untracked) })}</Text>
            )}
          </>
        )}
      </View>
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "600" },
  name: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  sub: { color: "#A1A1AA", fontSize: 12 },
  line: { color: "#A1A1AA", fontSize: 11 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.1)",
    paddingVertical: 10,
  },
  children: {
    marginLeft: 14,
    marginTop: 6,
    paddingLeft: 14,
    borderLeftWidth: 1,
    borderLeftColor: "rgba(255,255,255,0.15)",
    gap: 12,
  },
});
