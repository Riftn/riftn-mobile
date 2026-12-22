/**
 * My collection > Earnings.
 *
 * Fractions: what came in from fractions you hold, what your fraction sales
 * made and what your posts paid their holders, since the first payment, then
 * every one of those payments with its fee. NFTs: what your NFTs sold for, in
 * the coin each was sold in. Twin of riftn-web CollectionEarnings.tsx.
 */
import React, { useEffect, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { DhbCoin } from "../common/DhbCoin";
import { DeHubLoader } from "../DeHubLoader";
import { KitButton, PageEmpty, useKitColors } from "../page/PageKit";
import { NftArt, formatPrice } from "../NftMarket/NftTile";
import { appLocale } from "../../libs/date.util";
import { mergeLedger, paidRows, receivedRows, soldRows, type LedgerRow } from "../../libs/fraction-ledger";
import { orderNet, soldOrders } from "../../libs/market/nft-sales";
import { ppvTokenLabel } from "../../libs/token-label";
import { ScreenNames } from "../../navigation/ScreenNames";
import { getEarnings, getEarningsTransactions } from "../../services/earnings.service";
import { getFractionEarnings, type FractionEarningsRole } from "../../services/fraction-earnings.service";
import { CHAIN_LABEL, listingPostTokenId, nftMarket, type NftTarget } from "../../services/nft-market.service";
import { FractionArt } from "./FractionTile";

/** Money keeps its exact amount: grouped, never shortened. */
const money = (n: number) => n.toLocaleString(appLocale() || "en", { maximumFractionDigits: 6 });

/** Today and yesterday by name, then the date. */
function dayOf(t: TFunction, iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(at)) / 86_400_000);
  if (days === 0) return t("earnings.today", { defaultValue: "Today" });
  if (days === 1) return t("earnings.yesterday", { defaultValue: "Yesterday" });
  return at.toLocaleDateString(appLocale() || "en", { day: "numeric", month: "short", year: days > 300 ? "numeric" : undefined });
}

const Spinner = () => <View style={styles.center}><DeHubLoader size={48} /></View>;

/** A number of tokens with the coin after it. */
const Tokens: React.FC<{ value: string; big?: boolean }> = ({ value, big }) => (
  <View style={styles.tokens}>
    <Text style={big ? styles.big : styles.amount} numberOfLines={1} adjustsFontSizeToFit={big}>{value}</Text>
    <DhbCoin size={big ? 26 : 14} />
  </View>
);

const Line: React.FC<{ title: string; hint: string; children: React.ReactNode }> = ({ title, hint, children }) => {
  const c = useKitColors();
  return (
    <View style={[styles.line, { borderTopColor: c.hairline }]}>
      <View style={styles.main}>
        <Text style={styles.lineTitle}>{title}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
      {children}
    </View>
  );
};

/** One payment: picture, what happened, the amount and its fee. */
const Row: React.FC<{ art: React.ReactNode; title: string; what: string; amount: React.ReactNode; note: string; onPress?: () => void; testID?: string }> = ({ art, title, what, amount, note, onPress, testID }) => {
  const c = useKitColors();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} testID={testID} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <View style={[styles.row, { borderTopColor: c.hairline }]}>
        <View style={styles.thumb}>{art}</View>
        <View style={styles.main}>
          <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
          <Text style={styles.hint} numberOfLines={1}>{what}</Text>
        </View>
        <View style={styles.side}>
          {amount}
          {note ? <Text style={styles.note} numberOfLines={1}>{note}</Text> : null}
        </View>
      </View>
    </Pressable>
  );
};

function shareOf(t: TFunction, source: string | null, pct: string): string {
  if (source === "tip") return t("fractions.earnOfTip", { pct, defaultValue: "{{pct}}% of a tip" });
  if (source === "ppv") return t("fractions.earnOfPpv", { pct, defaultValue: "{{pct}}% of a paid unlock" });
  if (source === "ad") return t("fractions.earnOfAd", { pct, defaultValue: "{{pct}}% of an ad payment" });
  return t("fractions.earnOfPayment", { pct, defaultValue: "{{pct}}% of a payment" });
}

const LedgerLine: React.FC<{ row: LedgerRow; onOpenPost: (tokenId: string) => void }> = ({ row, onOpenPost }) => {
  const { t } = useTranslation();
  const { tokenId } = row;
  const what = row.kind === "received"
    ? [t("fractions.earnReceived", { defaultValue: "Received" }), row.percent === null ? null : shareOf(t, row.source, money(row.percent))]
    : row.kind === "sold"
      ? [row.pieces ? t("fractions.earnSold", { count: row.pieces, defaultValue: "Sold {{count}} fractions" }) : t("fractions.earnSales", { defaultValue: "Sales" })]
      : [t("fractions.earnPaidPeople", { count: row.people, defaultValue: "Paid {{count}} holders" })];
  const note = !row.settled
    ? t("fractions.earnNotPaid", { defaultValue: "Not paid yet" })
    : row.kind === "paid"
      ? row.from === null ? "" : t("fractions.earnFrom", { amount: money(row.from), defaultValue: "From {{amount}} earned" })
      : row.fee
        ? t("fractions.earnFee", { amount: money(row.fee), defaultValue: "Fee {{amount}}" })
        : t("fractions.earnNoFee", { defaultValue: "No fee" });
  return (
    <Row
      testID={`ledger-${row.kind}`}
      art={tokenId ? <FractionArt compact tokenId={tokenId} title={row.title} postType={row.postType} /> : null}
      title={row.title ?? (tokenId ? t("fractions.postNumber", { id: tokenId }) : t("fractions.title", { defaultValue: "Fractions" }))}
      what={[...what, dayOf(t, row.at)].filter(Boolean).join(" · ")}
      amount={<Tokens value={`${row.kind === "paid" ? "−" : "+"}${money(row.amount)}`} />}
      note={note}
      onPress={tokenId && !row.deleted ? () => onOpenPost(tokenId) : undefined}
    />
  );
};

function useShares(me: string, role: FractionEarningsRole) {
  return useInfiniteQuery({
    queryKey: ["fraction-earnings", me, role],
    queryFn: ({ pageParam }) => getFractionEarnings(role, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextBefore,
    enabled: !!me,
    staleTime: 30_000,
  });
}

export function FractionEarnings({ me, onOpenPost }: { me: string; onOpenPost: (tokenId: string) => void }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  const summary = useQuery({
    queryKey: ["earnings", "all-time", me, timeZone],
    queryFn: () => getEarnings({ all: true }, timeZone),
    enabled: !!me,
    staleTime: 60_000,
  });
  const received = useShares(me, "holder");
  const paid = useShares(me, "creator");
  const sold = useInfiniteQuery({
    queryKey: ["earnings", "fraction-sales", me, timeZone],
    queryFn: ({ pageParam }) => getEarningsTransactions({ all: true }, timeZone, { source: "fractionSales", offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    enabled: !!me,
    staleTime: 60_000,
  });

  const lists = [received, sold, paid];
  const ledger = useMemo(() => mergeLedger([
    { rows: receivedRows(received.data?.pages.flatMap((p) => p.items) ?? []), more: !!received.hasNextPage },
    { rows: soldRows(sold.data?.pages.flatMap((p) => p.items) ?? []), more: !!sold.hasNextPage },
    { rows: paidRows(paid.data?.pages.flatMap((p) => p.items) ?? []), more: !!paid.hasNextPage },
  ]), [received.data, received.hasNextPage, sold.data, sold.hasNextPage, paid.data, paid.hasNextPage]);

  const all = [summary, ...lists];
  if (all.some((q) => q.isLoading)) return <Spinner />;
  // One missing part would make the total wrong, so it is all or nothing.
  if (!summary.data || !received.data || !paid.data || !sold.data) {
    return (
      <PageEmpty
        icon="fractions"
        title={t("fractionEarnings.loadFailed", { defaultValue: "Couldn't load your fraction earnings" })}
        action={<KitButton variant="quiet" label={t("common.retry", { defaultValue: "Retry" })} onPress={() => all.forEach((q) => { if (!q.data) void q.refetch(); })} />}
      />
    );
  }

  const got = received.data.pages[0].totals;
  const out = paid.data.pages[0].totals;
  const sales = summary.data.sources.find((s) => s.source === "fractionSales");
  const since = summary.data.lifetime.since;
  const kept = Math.round((Number(got.paid) + (sales?.net ?? 0) - Number(out.paid)) * 1e6) / 1e6;
  const withOwed = (hint: string, owed: string) => Number(owed) > 0
    ? `${hint} · ${t("fractions.earnOwed", { amount: money(Number(owed)), defaultValue: "{{amount}} not paid yet" })}`
    : hint;
  const loadingMore = lists.some((q) => q.isFetchingNextPage);

  return (
    <View style={styles.wrap} testID="fraction-earnings">
      <Text style={styles.hint}>
        {since
          ? t("fractions.earnKeptSince", { date: new Date(since).toLocaleDateString(appLocale() || "en", { day: "numeric", month: "long", year: "numeric" }), defaultValue: "Kept since {{date}}" })
          : t("fractions.earnKept", { defaultValue: "Kept so far" })}
      </Text>
      <View style={styles.kept}>
        <Tokens big value={kept < 0 ? `−${money(-kept)}` : money(kept)} />
      </View>
      <Line
        title={t("fractions.earnReceived", { defaultValue: "Received" })}
        hint={withOwed(t("fractions.earnReceivedHint", { count: got.posts, defaultValue: "From {{count}} posts you own fractions of" }), got.owed)}
      >
        <Tokens value={`+${money(Number(got.paid))}`} />
      </Line>
      <Line
        title={t("fractions.earnSales", { defaultValue: "Sales" })}
        hint={[
          t("fractions.earnSalesHint", { count: sales?.count ?? 0, defaultValue: "{{count}} sales of your fractions" }),
          sales?.fees ? t("fractions.earnFee", { amount: money(sales.fees), defaultValue: "Fee {{amount}}" }) : null,
        ].filter(Boolean).join(" · ")}
      >
        <Tokens value={`+${money(sales?.net ?? 0)}`} />
      </Line>
      <Line
        title={t("fractions.earnPaidOut", { defaultValue: "Paid out" })}
        hint={withOwed(t("fractions.earnPaidOutHint", { defaultValue: "To people holding fractions of your posts" }), out.owed)}
      >
        <Tokens value={`−${money(Number(out.paid))}`} />
      </Line>
      <View style={styles.link}>
        <KitButton variant="quiet" label={t("fractions.earnOpenPage", { defaultValue: "Open Earnings page" })} onPress={() => navigation.navigate(ScreenNames.Earnings)} />
      </View>
      <Text style={styles.heading}>{t("fractions.earnEvery", { defaultValue: "Every transaction" })}</Text>
      {ledger.rows.map((row) => <LedgerLine key={row.id} row={row} onOpenPost={onOpenPost} />)}
      {!ledger.rows.length && !ledger.next.length ? (
        <Text style={[styles.hint, styles.none]}>{t("fractions.earnNone", { defaultValue: "Nothing yet. Shares of tips and unlocks, and your sales, show up here." })}</Text>
      ) : null}
      {ledger.next.length ? (
        <View style={styles.more}>
          <KitButton
            variant="quiet"
            disabled={loadingMore}
            label={loadingMore ? "…" : t("fractionEarnings.loadMore", { defaultValue: "Load more" })}
            onPress={() => ledger.next.forEach((i) => void lists[i].fetchNextPage())}
          />
        </View>
      ) : null}
    </View>
  );
}

export function NftEarnings({ me, onOpenNft }: { me: string; onOpenNft: (n: NftTarget) => void }) {
  const { t } = useTranslation();
  const sales = useInfiniteQuery({
    queryKey: ["nft-market", "my-sales", me],
    // Your listings somebody bought, and other people's offers you accepted.
    queryFn: async ({ pageParam }) => {
      const page = { status: "filled", limit: 60, offset: pageParam };
      const [listed, accepted] = await Promise.all([
        nftMarket.orders({ ...page, kind: "listing", maker: me }),
        nftMarket.orders({ ...page, kind: "offer", taker: me }),
      ]);
      // A server that does not know `taker` sends everyone's: stop there.
      const mine = accepted.items.filter((o) => o.taker?.toLowerCase() === me);
      return { items: [...listed.items, ...mine], more: listed.hasMore || (accepted.hasMore && mine.length === accepted.items.length) };
    },
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.more ? pages.length * 60 : undefined),
    enabled: !!me,
    staleTime: 60_000,
  });
  // The totals need every sale, so keep reading until the last page.
  const { data, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = sales;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);
  const { rows, totals } = useMemo(() => soldOrders(data?.pages.flatMap((p) => p.items) ?? []), [data]);

  if (sales.isLoading || (hasNextPage && !isFetchNextPageError)) return <Spinner />;
  if (!data || isFetchNextPageError) {
    return (
      <PageEmpty
        icon="nfts"
        title={t("common.failedToLoad")}
        action={<KitButton variant="quiet" label={t("common.retry", { defaultValue: "Retry" })} onPress={() => void sales.refetch()} />}
      />
    );
  }
  if (!rows.length) {
    return (
      <PageEmpty
        icon="nfts"
        title={t("fractions.nftEarnNone", { defaultValue: "No NFT sales yet" })}
        body={t("fractions.mineNoNftForSaleHint", { defaultValue: "Open an NFT you own to list it or start an auction." })}
      />
    );
  }
  const price = (wei: bigint, o: { currencyDecimals: number; currencySymbol: string }) => (
    <Text style={styles.amount} numberOfLines={1}>{formatPrice(wei.toString(), o.currencyDecimals)} {ppvTokenLabel(o.currencySymbol)}</Text>
  );
  return (
    <View style={styles.wrap} testID="nft-earnings">
      <Text style={[styles.hint, styles.kept]}>{t("fractions.nftEarnSold", { count: rows.length, defaultValue: "Kept from {{count}} NFT sales" })}</Text>
      {totals.map((c) => (
        <Line
          key={c.key}
          title={CHAIN_LABEL[c.chainId] ?? c.currencySymbol}
          hint={t("fractions.nftEarnChainHint", { count: c.sales, defaultValue: "{{count}} sales, after fees" })}
        >
          {price(c.net, c)}
        </Line>
      ))}
      <Text style={styles.heading}>{t("fractions.earnEvery", { defaultValue: "Every transaction" })}</Text>
      {rows.map((o) => {
        const cut = BigInt(o.price) - orderNet(o);
        return (
          <Row
            key={o.orderHash}
            art={<NftArt uri={o.nftImage} postTokenId={listingPostTokenId(o)} style={styles.art} width={40} />}
            title={o.nftName?.trim() || `#${o.tokenId}`}
            what={[t("nftMarket.actSale", { defaultValue: "Sale" }), CHAIN_LABEL[o.chainId], dayOf(t, o.filledAt ?? o.createdAt)].filter(Boolean).join(" · ")}
            amount={price(orderNet(o), o)}
            note={cut > 0n
              ? t("fractions.earnFee", { amount: formatPrice(cut.toString(), o.currencyDecimals), defaultValue: "Fee {{amount}}" })
              : t("fractions.earnNoFee", { defaultValue: "No fee" })}
            onPress={() => onOpenNft({ chainId: o.chainId, contract: o.contract, tokenId: o.tokenId, name: o.nftName, image: o.nftImage })}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 8 },
  center: { alignItems: "center", paddingVertical: 48 },
  tokens: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 0, maxWidth: "100%" },
  big: { color: "#FFFFFF", fontSize: 28, lineHeight: 34, fontWeight: "700", flexShrink: 1, fontVariant: ["tabular-nums"] },
  amount: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "600", fontVariant: ["tabular-nums"] },
  kept: { paddingTop: 2, paddingBottom: 12 },
  line: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderTopWidth: 1 },
  main: { flex: 1, minWidth: 0, gap: 2 },
  lineTitle: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "600" },
  hint: { color: "#A1A1AA", fontSize: 12, lineHeight: 16 },
  link: { paddingTop: 4, paddingBottom: 4 },
  heading: { color: "#FFFFFF", fontSize: 15, lineHeight: 20, fontWeight: "700", paddingBottom: 10, paddingTop: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 10, borderTopWidth: 1 },
  thumb: { width: 40, height: 40, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.05)" },
  art: { width: 40, height: 40 },
  rowTitle: { color: "#FFFFFF", fontSize: 13.5, lineHeight: 18, fontWeight: "600" },
  side: { alignItems: "flex-end", gap: 1, flexShrink: 0, maxWidth: "45%" },
  note: { color: "#A1A1AA", fontSize: 11.5, lineHeight: 15, fontVariant: ["tabular-nums"] },
  none: { paddingVertical: 20 },
  more: { alignItems: "center", paddingTop: 12 },
});
