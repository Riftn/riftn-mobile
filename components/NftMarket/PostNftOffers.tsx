import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { STREAM_COLLECTION_CONTRACT_ADDRESSES } from "../../config/web3.constants";
import { useUser } from "../../context/AuthContext";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import { formatCount } from "../../libs/format-count";
import { priceNow } from "../../libs/market/seaport";
import { ppvTokenLabel } from "../../libs/token-label";
import { holding, isBuyable, nftMarket, offerCurrency, type MarketOrder, type NftTarget } from "../../services/nft-market.service";
import { PersonName } from "../common/PersonName";
import SendFractionsSheet, { type SendTarget } from "../Fractions/SendFractionsSheet";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { KitButton } from "../page/PageKit";
import LoadErrorState from "../ui/LoadErrorState";
import { formatPrice } from "./NftTile";
import WalletNftSheet from "./WalletNftSheet";

interface Props {
  tokenId: string;
  chainId: number;
  name?: string | null;
  image?: string | null;
  /** How many copies there are. */
  supply?: number;
}

/** Post info of an NFT: what is for sale, the offers on it, and the way to buy, offer or list. */
export default function PostNftOffers({ tokenId, chainId, name, image, supply }: Props) {
  const { t } = useTranslation();
  const user = useUser();
  const openSignIn = useOpenSignIn();
  const [target, setTarget] = useState<NftTarget | null>(null);
  const [sending, setSending] = useState<SendTarget | null>(null);
  const me = (user?.walletAddress || user?.address || "").toLowerCase();
  const contract = (STREAM_COLLECTION_CONTRACT_ADDRESSES as Record<number, string | undefined>)[chainId] ?? "";
  const nft: NftTarget = { chainId, contract, tokenId, standard: "erc1155", name, image, postTokenId: tokenId };
  // Same keys as the sheet, so it opens on what is already here.
  const key = `${chainId}:${contract}:${tokenId}`;
  const detail = useQuery({
    queryKey: ["nft-market", "nft", key],
    queryFn: () => nftMarket.nft(chainId, contract, tokenId),
    enabled: !!contract,
  });
  const held = useQuery({
    queryKey: ["nft-market", "held", key, me],
    queryFn: () => holding(me, nft),
    enabled: !!contract && !!me,
  });
  const config = useQuery({ queryKey: ["nft-market", "config"], queryFn: nftMarket.config, staleTime: 10 * 60_000 });
  if (!contract) return null;
  if (detail.isLoading || held.isLoading || config.isLoading) {
    return <PageContentSkeleton section={false} shape="controls" count={2} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />;
  }
  if (detail.isLoadingError) return <LoadErrorState compact onRetry={detail.refetch} />;

  const listings = detail.data?.listings.filter((o) => isBuyable(o)) ?? [];
  const mine = !!me && listings.some((o) => o.maker.toLowerCase() === me);
  const offers = detail.data?.offers.filter((o) => isBuyable(o)) ?? [];
  const holds = (held.data ?? 0n) > 0n;
  // Offers pay in a chain's wrapped coin; one chain has none.
  const canOffer = !!offerCurrency(config.data?.chains.find((c) => c.chainId === chainId)?.currencies ?? []);
  const open = (start?: NftTarget["start"]) => (me ? setTarget({ ...nft, start }) : openSignIn());
  const row = (o: MarketOrder, wei = o.price) => (
    <Pressable key={o.orderHash} style={[styles.row, styles.offer]} onPress={() => open()} accessibilityRole="button">
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.name} numberOfLines={1}><PersonName address={o.maker} person={o.makerProfile} /></Text>
        {Number(o.amount) > 1 ? <Text style={styles.none}>{t("collect.copiesPill", { copies: formatCount(Number(o.amount)), defaultValue: "{{copies}} copies" })}</Text> : null}
      </View>
      <Text style={styles.price}>{formatPrice(wei, o.currencyDecimals)} {ppvTokenLabel(o.currencySymbol)}</Text>
    </Pressable>
  );

  return (
    <View style={styles.root} testID="post-nft-offers">
      <Text style={styles.title}>{t("postInfo.forSale")}</Text>
      {listings.length ? listings.map((o) => row(o, priceNow(o))) : <Text style={styles.none}>{t("nftMarket.noneForSale")}</Text>}
      {offers.length ? <Text style={styles.title}>{t("nftMarket.offers", { defaultValue: "Offers" })}</Text> : null}
      {offers.map((o) => row(o))}
      <View style={styles.buttons}>
        {holds ? (
          <>
            <KitButton
              style={styles.button}
              label={mine ? t("nftMarket.cancelListing", { defaultValue: "Cancel listing" }) : t("nftMarket.listForSale", { defaultValue: "List for sale" })}
              variant="quiet"
              onPress={() => open(mine ? undefined : "list")}
            />
            {/* One on sale has to come off sale first. */}
            {mine ? null : (
              <KitButton
                style={styles.button}
                label={t("commandCentre.transfer", "Transfer")}
                variant="quiet"
                onPress={() => setSending({ tokenId, chainId, copies: supply ?? 1, post: { title: name ?? undefined, imageUrl: image ?? undefined } })}
              />
            )}
          </>
        ) : (
          <>
            {listings.length ? <KitButton style={styles.button} label={t("nftMarket.buyNow", { defaultValue: "Buy now" })} onPress={() => open()} /> : null}
            {canOffer ? (
              <KitButton style={styles.button} label={t("nftMarket.makeOffer", { defaultValue: "Make an offer" })} variant="quiet" onPress={() => open("offer")} />
            ) : null}
          </>
        )}
      </View>
      <WalletNftSheet target={target} onClose={() => setTarget(null)} />
      <SendFractionsSheet target={sending} onClose={() => setSending(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  offer: { minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.1)" },
  title: { color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: "600" },
  name: { color: "#FFFFFF", fontSize: 14, flexShrink: 1 },
  price: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  none: { color: "#A1A1AA", fontSize: 14 },
  buttons: { gap: 8 },
  button: { alignSelf: "stretch" },
});
