import { withSaleCheck } from './sale-check';
import { shortDay } from '../../libs/date.util';
import { TokenWord } from "../common/TokenAmount";
import { ppvTokenLabel } from '../../libs/token-label';
/**
 * One NFT: its live listing and offers, and what the viewer can do with it.
 *
 * Android trades here (buy, list, offer, accept, cancel) from the wallet the
 * app already holds, including price-drop listings and offers on any NFT of a
 * collection. iOS shows the same facts with no trade buttons; in the US
 * storefront it links out to dehub.io, which Apple allows there. Price alerts
 * are only notifications, so every platform can set them.
 */
import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, Pressable, Linking } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ethers } from "ethers";
import { FractionSheet as Sheet, Note, Panel, PanelRow, PrimaryButton, NumberField, sheetStyles } from "../Fractions/SheetParts";
import { NftArt, formatPrice } from "./NftTile";
import AuctionBox from "./AuctionBox";
import { collect } from "../../services/collect.service";
import OwnersSection from "../Fractions/OwnersSection";
import CollectorPanel, { useEditionSupply } from "../Collect/CollectorPanel";
import { toastError, toastSuccess } from "../../libs/toast";
import { WEBSITE_LINK } from "../../config/links";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import {
  CHAIN_LABEL,
  WrongChainError,
  burnNft,
  cancelOrder,
  checkChain,
  fillOrder,
  holding,
  isBuyable,
  listNft,
  listingCurrencies,
  nftMarket,
  NotEnoughCoinError,
  offerCurrency,
  offerOnNft,
  singleOwner,
  wrapNative,
  type MarketCurrency,
  type MarketOrder,
  type NftTarget,
  type Signer,
} from "../../services/nft-market.service";
import { NATIVE, buildListing, buildOffer, feeOf, priceNow, royaltyPaid, sellerProceeds } from "../../libs/market/seaport";
import { GlowTabButton } from "../ui/GlowTabs";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { PersonName } from "../common/PersonName";
import PageContentSkeleton from "../common/PageContentSkeleton";

const DAYS = [7, 30, 90] as const;

interface Props {
  target: NftTarget | null;
  onClose: () => void;
  onSignIn: () => void;
  signer: Signer | null;
  /** Android: trade in the app. */
  canTrade: boolean;
  /** iOS in the US: offer the website instead. */
  linkOut: boolean;
  /** Open straight into an offer on any NFT in the target's collection. */
  collectionOffer?: boolean;
}


function parseAmount(value: string, decimals: number): bigint | null {
  if (!value || !/^\d*\.?\d*$/.test(value)) return null;
  try {
    const wei = BigInt(ethers.utils.parseUnits(value, decimals).toString());
    return wei > 0n ? wei : null;
  } catch {
    return null;
  }
}

const NftSheet: React.FC<Props> = ({ target, onClose, onSignIn, signer, canTrade, linkOut, collectionOffer }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const visible = !!target;
  const key = target ? `${target.chainId}:${target.contract}:${target.tokenId}` : "";
  const me = signer?.account?.toLowerCase() ?? "";

  const detail = useQuery({
    queryKey: ["nft-market", "nft", key],
    queryFn: () => nftMarket.nft(target!.chainId, target!.contract, target!.tokenId),
    enabled: visible,
  });
  // Create-tab NFTs carry copies, royalties and owner extras; posts do not.
  const edition = useEditionSupply(visible && detail.data?.isDehub ? target?.tokenId : undefined);
  const config = useQuery({ queryKey: ["nft-market", "config"], queryFn: nftMarket.config, staleTime: 10 * 60_000 });
  const held = useQuery({
    queryKey: ["nft-market", "held", key, me],
    queryFn: () => holding(me, { ...target!, standard: (detail.data?.nft.standard as NftTarget["standard"]) ?? target!.standard }),
    enabled: visible && !!me && (!!detail.data || !!target?.standard),
  });

  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<"none" | "list" | "offer" | "alert" | "burn">("none");
  // Deciding which part to open on; the loading shape shows until then.
  const [starting, setStarting] = useState(!!target?.start);
  const [burnSure, setBurnSure] = useState(false);
  const [drop, setDrop] = useState(false);
  const [endPrice, setEndPrice] = useState("");
  const [wholeCollection, setWholeCollection] = useState(false);
  const [price, setPrice] = useState("");
  const [currencyAddr, setCurrencyAddr] = useState<string>(NATIVE);
  const [days, setDays] = useState<number>(30);
  useEffect(() => {
    const straightToOffer = !!collectionOffer && canTrade;
    setMode(straightToOffer ? "offer" : target?.burn ? "burn" : "none");
    setPrice("");
    setCurrencyAddr(NATIVE);
    setDays(30);
    setDrop(false);
    setEndPrice("");
    setWholeCollection(straightToOffer);
    setBurnSure(false);
    setStarting(!!target?.start && canTrade);
  }, [key, collectionOffer, canTrade, target?.burn, target?.start]);
  // Nothing left to burn (sold or burned elsewhere): the sheet shows as usual.
  useEffect(() => {
    if (mode === "burn" && held.data === 0n) setMode("none");
  }, [mode, held.data]);

  const chainId = target?.chainId ?? 0;
  const standard = ((detail.data?.nft.standard as NftTarget["standard"]) ?? target?.standard ?? "erc721") as "erc721" | "erc1155";
  const currencies: MarketCurrency[] = config.data?.chains.find((c) => c.chainId === chainId)?.currencies ?? [];
  // Listings in the chain's coin (ETH / BNB / POL); offers in its wrapped coin.
  const listCurrencies = listingCurrencies(currencies);
  const offerCur = offerCurrency(currencies);
  const offerCurrencies = offerCur ? [offerCur] : [];
  const currency = (mode === "offer" ? offerCurrencies : listCurrencies).find((c) => c.address.toLowerCase() === currencyAddr.toLowerCase())
    ?? (mode === "offer" ? offerCurrencies[0] : listCurrencies[0]);
  const amount = currency ? parseAmount(price, currency.decimals) : null;
  const endAmount = currency && drop ? parseAmount(endPrice, currency.decimals) : null;
  const dropBad = mode === "list" && drop && (!endAmount || !amount || endAmount >= amount);

  const debouncedAmount = useDebouncedValue(amount?.toString() ?? "", 400);
  const terms = useQuery({
    queryKey: ["nft-market", "terms", key, debouncedAmount, currency?.address],
    queryFn: () => nftMarket.terms({ chainId, contract: target!.contract, tokenId: target!.tokenId, price: debouncedAmount, currency: currency!.address }),
    enabled: visible && (mode === "list" || mode === "offer") && !!debouncedAmount && !!currency,
  });

  const listings = detail.data?.listings ?? [];
  const offers = detail.data?.offers ?? [];
  // Old DHB listings can't be bought; only their seller still sees them, to cancel.
  const best = listings.find((l) => isBuyable(l) || l.maker.toLowerCase() === me) ?? null;
  const holds = (held.data ?? 0n) > 0n;
  const auction = useQuery({
    queryKey: ["nft-market", "auction", chainId, target?.contract.toLowerCase(), target?.tokenId],
    queryFn: () => collect.auctionForNft(chainId, target!.contract, target!.tokenId),
    enabled: visible && !!target && ((starting && target.start === "offerUnlisted") || !!detail.data?.isDehub),
    staleTime: 15_000,
  });
  const singlePost = (detail.data?.isDehub || target?.postTokenId) && edition.data?.supply === 1;
  const listed = !!singlePost && listings.some(order => order.status === 'active');
  const saleBlocked = listed || (singlePost && auction.data?.auction?.status === 'live');
  const startKnown = !detail.isLoading && !config.isLoading && !held.isLoading && !auction.isLoading;
  const offerAddr = offerCur?.address;
  useEffect(() => {
    if (!starting || !startKnown) return;
    setStarting(false);
    if (!me || detail.isError) return;
    if (target?.start === "list") {
      if (holds && !saleBlocked) setMode("list");
    } else if (!holds && offerAddr && (target?.start === "offer" || (!best && auction.data?.auction?.status !== "live"))) {
      setMode("offer");
      setCurrencyAddr(offerAddr);
    }
  }, [starting, startKnown, me, detail.isError, target?.start, holds, offerAddr, best, auction.data, saleBlocked]);
  const name = detail.data?.nft.name ?? target?.name ?? `#${target?.tokenId ?? ""}`;
  const image = detail.data?.nft.image ?? target?.image ?? null;
  const collection = detail.data?.nft.collectionName ?? target?.collectionName ?? null;
  // Power first: it is what collectors compare.
  const traits = [...(detail.data?.nft.attributes ?? [])].sort((a, b) => Number(/power/i.test(b.trait)) - Number(/power/i.test(a.trait)));

  // Formatting a date builds a locale formatter each time; this sheet
  // re-renders on every key typed into the price box.
  const dropEnds = best && best.endPrice && best.endPrice !== best.price ? best.endTime : null;
  const dropDate = useMemo(() => (dropEnds == null ? "" : shortDay(dropEnds)), [dropEnds]);

  const wrongChain = useMemo(() => {
    if (!signer || !target) return null;
    try {
      checkChain(signer, target.chainId);
      return null;
    } catch (e) {
      return e instanceof WrongChainError ? e.message : null;
    }
  }, [signer, target]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["nft-market"] });
  };

  const run = async (label: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(label);
    try {
      await fn();
      toastSuccess(done);
      setMode("none");
      setPrice("");
      setEndPrice("");
      setDrop(false);
      refresh();
    } catch (e) {
      const msg = e instanceof WrongChainError
        ? t("nftMarket.wrongChain", { chain: e.message, defaultValue: "Switch your wallet to {{chain}} to trade this" })
        : (e as Error)?.message || t("nftMarket.failed", { defaultValue: "That didn't go through. Try again." });
      toastError(/user rejected|denied|cancel/i.test(msg) ? t("nftMarket.cancelled", { defaultValue: "Cancelled" }) : msg);
    } finally {
      setBusy(null);
    }
  };

  const buy = (o: MarketOrder) => {
    if (!signer) return onSignIn();
    void run(`fill:${o.orderHash}`, () => fillOrder(signer, o), t("nftMarket.bought", { defaultValue: "It's yours" }));
  };
  const accept = (o: MarketOrder) => {
    if (!signer) return onSignIn();
    // A collection offer takes whichever of yours this sheet is open on.
    void run(`fill:${o.orderHash}`, () => fillOrder(signer, o, target?.tokenId), t("nftMarket.sold", { defaultValue: "Sold" }));
  };
  const burn = () => {
    if (!signer || !target) return onSignIn();
    const copies = standard === "erc1155" ? (held.data ?? 0n) : 1n;
    void run("burn", async () => {
      await burnNft(signer, { ...target, standard }, copies);
      void queryClient.invalidateQueries({ queryKey: ["collected-nfts"] });
      onClose();
    }, t("nftMarket.burned", { defaultValue: "Burned. It has left your wallet for good." }));
  };
  const cancel = (o: MarketOrder) => {
    if (!signer) return onSignIn();
    void run(`cancel:${o.orderHash}`, () => cancelOrder(signer, o), t("nftMarket.cancelledOrder", { defaultValue: "Cancelled on-chain" }));
  };

  const saveAlert = () => {
    if (!signer) return onSignIn();
    if (!target) return;
    const max = price.trim() ? Number(price.trim()) : null;
    void run("alert", () => nftMarket.addAlert({
      chainId: target.chainId,
      contract: target.contract,
      tokenId: wholeCollection ? null : target.tokenId,
      maxPrice: max && max > 0 ? max : null,
      currency: max && currency ? currency.address : null,
    }), t("nftMarket.alertSaved", { defaultValue: "Alert on. We will tell you when one is listed." }));
  };

  const submit = () => {
    if (mode === "alert") return saveAlert();
    if (!signer || !target || !currency || !amount) return;
    if (dropBad) return;
    if (!terms.data || debouncedAmount !== amount.toString()) return;
    const feeTerms = { feeRecipient: terms.data.feeRecipient, feeBps: terms.data.feeBps, royalty: terms.data.royalty };
    const nft = { contract: target.contract, tokenId: target.tokenId, standard, amount: "1" };
    if (mode === "list") {
      void run("list", () => withSaleCheck([target], t('nftMarket.saleBusy', { defaultValue: 'A sale or auction is already in progress.' }), () => listNft(signer, target.contract, (counter) =>
        buildListing({ seller: me, nft, currency: currency.address, price: amount, endPrice: endAmount ?? undefined, terms: feeTerms, days, counter }))),
      t("nftMarket.listed", { defaultValue: "Listed for sale" }));
    } else {
      void run("offer", async () => {
        // Offers pay in the wrapped coin: wrap what is missing from the plain coin first.
        try {
          await wrapNative(signer, currency.address, amount);
        } catch (e) {
          if (e instanceof NotEnoughCoinError) {
            throw new Error(t("nftMarket.notEnough", { symbol: listCurrencies[0]?.symbol ?? "ETH", defaultValue: "Not enough {{symbol}} in your wallet" }));
          }
          throw e;
        }
        return offerOnNft(signer, currency.address, amount, (counter) =>
          buildOffer({ buyer: me, nft, currency: currency.address, price: amount, terms: feeTerms, days, counter, holder: wholeCollection ? undefined : best?.maker, collection: wholeCollection }));
      }, t("nftMarket.offerSent", { defaultValue: "Offer sent" }));
    }
  };

  const tradeLocked = !!busy || !!wrongChain;
  const webUrl = target ? `${WEBSITE_LINK}/nfts?chain=${target.chainId}&contract=${target.contract}&token=${target.tokenId}` : WEBSITE_LINK;

  const breakdown = (() => {
    if (!terms.data || !amount || !currency) return null;
    const feeTerms = { feeRecipient: terms.data.feeRecipient, feeBps: terms.data.feeBps, royalty: terms.data.royalty };
    const seller = mode === "list" ? me : best?.maker ?? NATIVE;
    const keep = sellerProceeds(amount, feeTerms, seller);
    const fmt = (v: bigint) => `${formatPrice(v.toString(), currency.decimals)} ${ppvTokenLabel(currency.symbol)}`;
    return (
      <Panel>
        <PanelRow label={t("nftMarket.feeRow", { pct: (terms.data.feeBps / 100).toString(), defaultValue: "Riftn fee ({{pct}}%)" })}>
          <Text style={sheetStyles.value}>{fmt(feeOf(amount, feeTerms))}</Text>
        </PanelRow>
        {royaltyPaid(feeTerms, seller) > 0n ? (
          <PanelRow label={t("nftMarket.royaltyRow", { defaultValue: "Creator royalty" })}>
            <Text style={sheetStyles.value}>{fmt(royaltyPaid(feeTerms, seller))}</Text>
          </PanelRow>
        ) : null}
        <PanelRow strong label={mode === "list" ? t("nftMarket.youGet", { defaultValue: "You get" }) : t("nftMarket.holderGets", { defaultValue: "Holder gets" })}>
          <Text style={sheetStyles.valueStrong}>{keep > 0n ? fmt(keep) : "—"}</Text>
        </PanelRow>
      </Panel>
    );
  })();

  return (
    <Sheet visible={visible} onClose={onClose} busy={!!busy} title={name}>
      {/* The forms put the picture away so the fields fit on the screen. */}
      {mode === "none" && !starting ? <View style={styles.artWrap}>
        <NftArt uri={image} postTokenId={target?.postTokenId} style={styles.art} width={400} />
      </View> : null}
      <Text style={styles.sub}>
        {[collection, CHAIN_LABEL[chainId], standard === "erc1155" ? "ERC-1155" : "ERC-721"].filter(Boolean).join(" · ")}
      </Text>

      {detail.isLoading || starting ? <PageContentSkeleton section={false} shape="controls" count={3} style={{ paddingHorizontal: 0, paddingVertical: 8 }} /> : null}

      {starting ? null : best ? (
        <Panel>
          <PanelRow strong label={t("nftMarket.price", { defaultValue: "Price" })}>
            <Text style={sheetStyles.valueStrong}>{formatPrice(priceNow(best), best.currencyDecimals)} {isBuyable(best) ? <TokenWord symbol={best.currencySymbol} /> : "DHB"}</Text>
          </PanelRow>
          {best.endPrice && best.endPrice !== best.price ? (
            <Text style={styles.offerMeta}>
              {t("nftMarket.dropsTo", {
                price: `${formatPrice(best.endPrice, best.currencyDecimals)} ${ppvTokenLabel(best.currencySymbol)}`,
                date: dropDate,
                defaultValue: "Price drops to {{price}} by {{date}}",
              })}
            </Text>
          ) : null}
          {(best.items?.length ?? 1) > 1 ? (
            <Text style={styles.offerMeta}>
              {t("nftMarket.inBundle", { n: best.items!.length, defaultValue: "Sold as a bundle of {{n}}" })}
              {": "}
              {best.items!.map((i) => i.name || `#${i.tokenId}`).join(", ")}
            </Text>
          ) : null}
          <PanelRow label={t("nftMarket.seller", { defaultValue: "Seller" })}>
            <Text style={sheetStyles.value}><PersonName address={best.maker} person={best.makerProfile} handle /></Text>
          </PanelRow>
          {!isBuyable(best) ? (
            <Note text={t("nftMarket.dhbPausedNote", { coin: listCurrencies[0]?.symbol ?? "ETH", defaultValue: "Priced in old DHB, which can't be sent right now, so nobody can buy it. Cancel and relist in {{coin}}." })} />
          ) : null}
          {canTrade ? (
            best.maker.toLowerCase() === me ? (
              <PrimaryButton secondary label={t("nftMarket.cancelListing", { defaultValue: "Cancel listing" })} onPress={() => cancel(best)} loading={busy === `cancel:${best.orderHash}`} disabled={tradeLocked} />
            ) : (
              <PrimaryButton label={t("nftMarket.buyNow", { defaultValue: "Buy now" })} icon="Wallet" onPress={() => buy(best)} loading={busy === `fill:${best.orderHash}`} disabled={tradeLocked} />
            )
          ) : null}
        </Panel>
      ) : detail.data ? (
        <Note text={t("nftMarket.notListed", { defaultValue: "Not listed for sale right now." })} />
      ) : null}

      {target && detail.data && !starting ? (
        <AuctionBox
          listed={listed}
          target={target}
          signer={signer}
          canTrade={canTrade && !wrongChain}
          holds={holds}
          standard={standard}
          dhb={offerCur}
          offers={offers}
          name={name}
          image={image}
          disabled={tradeLocked}
        />
      ) : null}

      {target && detail.data?.isDehub && (edition.data?.nftOnly || edition.data?.madeInCreate) && edition.data?.creationKind !== "fraction" ? <CollectorPanel tokenId={target.tokenId} /> : null}

      {traits.length ? (
        <Panel>
          <Text style={styles.panelTitle}>{t("nftMarket.traits", { defaultValue: "Traits" })}</Text>
          <View>
            {traits.map((a, i) => (
              <View key={`${a.trait}:${i}`} style={styles.trait}>
                <Text style={styles.traitLabel} numberOfLines={1}>{a.trait || "·"}</Text>
                <Text style={styles.traitValue} numberOfLines={1}>{a.value}</Text>
              </View>
            ))}
          </View>
        </Panel>
      ) : null}

      {!target || detail.isLoading ? null : detail.data?.isDehub ? (
        <OwnersSection tokenId={target.tokenId} onLeave={onClose} />
      ) : (
        <OwnersSection readKey={key} readOwner={() => singleOwner({ ...target, standard })} onLeave={onClose} />
      )}

      {offers.length ? (
        <Panel>
          <Text style={styles.panelTitle}>{t("nftMarket.offers", { defaultValue: "Offers" })}</Text>
          {offers.slice(0, 5).map((o) => {
            const mine = o.maker.toLowerCase() === me;
            return (
              <View key={o.orderHash} style={styles.offerRow}>
                <View style={{ flex: 1 }}>
                  <Text style={sheetStyles.value}>{formatPrice(o.price, o.currencyDecimals)} <TokenWord symbol={o.currencySymbol} /></Text>
                  <Text style={styles.offerMeta}>
                    <PersonName address={o.maker} person={o.makerProfile} handle />
                    {o.isCollection ? ` · ${t("nftMarket.anyInCollection", { defaultValue: "Any in collection" })}` : ""}
                  </Text>
                </View>
                {canTrade && mine ? (
                  <Pressable onPress={() => cancel(o)} disabled={tradeLocked} hitSlop={12} accessibilityRole="button">
                    <Text style={sheetStyles.link}>{t("nftMarket.cancel", { defaultValue: "Cancel" })}</Text>
                  </Pressable>
                ) : canTrade && holds && isBuyable(o) ? (
                  <Pressable onPress={() => accept(o)} disabled={tradeLocked} hitSlop={12} accessibilityRole="button">
                    <Text style={[sheetStyles.link, styles.accept, tradeLocked && { opacity: 0.45 }]}>{t("nftMarket.accept", { defaultValue: "Accept" })}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </Panel>
      ) : null}

      {canTrade && wrongChain ? (
        <Note warn text={t("nftMarket.wrongChain", { chain: wrongChain, defaultValue: "Switch your wallet to {{chain}} to trade this" })} />
      ) : null}

      {canTrade && !signer ? (
        <PrimaryButton label={t("nftMarket.signInToTrade", { defaultValue: "Sign in to trade" })} onPress={onSignIn} />
      ) : null}

      {canTrade && signer && mode === "none" && detail.data && !starting ? (
        holds ? (
          !saleBlocked && !listings.some((l) => l.maker.toLowerCase() === me) ? (
            <PrimaryButton secondary label={t("nftMarket.listForSale", { defaultValue: "List for sale" })} onPress={() => { setMode("list"); setCurrencyAddr(NATIVE); }} disabled={tradeLocked} />
          ) : null
        ) : offerCurrencies.length ? (
          <PrimaryButton secondary label={t("nftMarket.makeOffer", { defaultValue: "Make an offer" })} onPress={() => { setMode("offer"); setCurrencyAddr(offerCurrencies[0].address); }} disabled={tradeLocked} />
        ) : null
      ) : null}

      {signer && mode === "none" && holds && !starting ? (
        <PrimaryButton secondary icon="Flame" label={t("nftMarket.burn", { defaultValue: "Burn" })} onPress={() => { setBurnSure(false); setMode("burn"); }} disabled={!!busy || !!wrongChain} />
      ) : null}

      {signer && mode === "burn" && holds ? (
        <View style={{ gap: 12 }} testID="nft-burn">
          <Text style={styles.burnTitle}>{t("nftMarket.burnTitle", { name, defaultValue: "Burn {{name}}?" })}</Text>
          <Note
            warn
            text={standard === "erc1155" && (held.data ?? 0n) > 1n
              ? t("nftMarket.burnBodyMany", { n: (held.data ?? 0n).toString(), chain: CHAIN_LABEL[chainId], defaultValue: "All {{n}} copies you hold on {{chain}} go to the burn address, where nobody can ever move them again." })
              : t("nftMarket.burnBody", { chain: CHAIN_LABEL[chainId], defaultValue: "It goes to the burn address on {{chain}}, where nobody can ever move it again." })}
          />
          {target?.postTokenId ? (
            <Note text={t("nftMarket.burnRiftnPost", { defaultValue: "These are fractions of a Riftn post. Burned fractions stop earning and can’t be sold." })} />
          ) : null}
          <SwitchLine style={styles.burnSureRow}>
            <Text style={styles.burnSureText}>{t("nftMarket.burnSure", { defaultValue: "I understand this can’t be undone" })}</Text>
            <CustomSwitch value={burnSure} onValueChange={setBurnSure} disabled={!!busy} accessibilityLabel={t("nftMarket.burnSure", { defaultValue: "I understand this can’t be undone" })} />
          </SwitchLine>
          <PrimaryButton icon="Flame" label={t("nftMarket.burn", { defaultValue: "Burn" })} onPress={burn} loading={busy === "burn"} disabled={!burnSure || !!busy || !!wrongChain} />
          <PrimaryButton secondary label={t("nftMarket.back", { defaultValue: "Back" })} onPress={() => setMode("none")} disabled={!!busy} />
        </View>
      ) : null}

      {signer && mode === "none" && detail.data && !holds && !starting ? (
        <PrimaryButton secondary icon="Bell" label={t("nftMarket.priceAlert", { defaultValue: "Price alert" })} onPress={() => { setMode("alert"); setPrice(""); setCurrencyAddr(NATIVE); }} disabled={!!busy} />
      ) : null}

      {signer && mode === "alert" ? (
        <View style={{ gap: 12 }}>
          <View style={styles.chips}>
            <Chip label={t("nftMarket.thisNft", { defaultValue: "This NFT" })} active={!wholeCollection} onPress={() => setWholeCollection(false)} />
            <Chip label={t("nftMarket.anyInCollection", { defaultValue: "Any in collection" })} active={wholeCollection} onPress={() => setWholeCollection(true)} />
          </View>
          {listCurrencies.length > 1 ? <View style={styles.chips}>
            {listCurrencies.map((c) => (
              <Chip key={c.address} label={c.symbol} active={currency?.address === c.address} onPress={() => setCurrencyAddr(c.address)} />
            ))}
          </View> : null}
          <NumberField
            label={t("nftMarket.alertUnder", { symbol: currency ? ppvTokenLabel(currency.symbol) : "", defaultValue: "Tell me when listed at or under ({{symbol}}, optional)" })}
            value={price}
            onChange={setPrice}
            decimal
            unit={<Text style={styles.unit}>{currency && ppvTokenLabel(currency.symbol)}</Text>}
          />
          <PrimaryButton icon="Bell" label={t("nftMarket.turnOnAlert", { defaultValue: "Turn on alert" })} onPress={submit} loading={busy === "alert"} disabled={!!busy} />
          <PrimaryButton secondary label={t("nftMarket.back", { defaultValue: "Back" })} onPress={() => setMode("none")} disabled={!!busy} />
        </View>
      ) : null}

      {canTrade && signer && (mode === "list" || mode === "offer") ? (
        <View style={{ gap: 12 }}>
          {mode === "offer" ? (
            <View style={styles.chips}>
              <Chip label={t("nftMarket.thisNft", { defaultValue: "This NFT" })} active={!wholeCollection} onPress={() => setWholeCollection(false)} />
              <Chip label={t("nftMarket.anyInCollection", { defaultValue: "Any in collection" })} active={wholeCollection} onPress={() => setWholeCollection(true)} />
            </View>
          ) : null}
          <View style={styles.chips}>
            {(mode === "offer" ? offerCurrencies : listCurrencies).map((c) => (
              <Chip key={c.address} label={`${c.symbol} · ${c.feeBps / 100}%`} active={currency?.address === c.address} onPress={() => setCurrencyAddr(c.address)} />
            ))}
          </View>
          <NumberField
            label={mode === "list" ? t("nftMarket.priceLabel", { defaultValue: "Price the buyer pays" }) : t("nftMarket.offerLabel", { defaultValue: "Your offer" })}
            value={price}
            onChange={setPrice}
            decimal
            unit={<Text style={styles.unit}>{currency && ppvTokenLabel(currency.symbol)}</Text>}
          />
          {mode === "list" ? (
            <Pressable onPress={() => setDrop((d) => !d)} style={styles.toggleRow} accessibilityRole="switch" accessibilityState={{ checked: drop }}>
              <Text style={styles.toggleText}>{t("nftMarket.priceDrop", { defaultValue: "Price drops over time" })}</Text>
              <View style={[styles.toggle, drop && styles.toggleOn]}>
                <View style={[styles.knob, drop && styles.knobOn]} />
              </View>
            </Pressable>
          ) : null}
          {mode === "list" && drop ? (
            <NumberField
              label={t("nftMarket.endPrice", { symbol: currency ? ppvTokenLabel(currency.symbol) : "", defaultValue: "Lowest price, reached at the end ({{symbol}})" })}
              value={endPrice}
              onChange={setEndPrice}
              decimal
              unit={<Text style={styles.unit}>{currency && ppvTokenLabel(currency.symbol)}</Text>}
            />
          ) : null}
          <View style={styles.chips}>
            {DAYS.map((d) => (
              <Chip key={d} label={t("nftMarket.days", { count: d, defaultValue: "{{count}} days" })} active={days === d} onPress={() => setDays(d)} />
            ))}
          </View>
          {breakdown}
          <PrimaryButton
            label={mode === "list" ? t("nftMarket.list", { defaultValue: "List it" }) : t("nftMarket.sendOffer", { defaultValue: "Send offer" })}
            onPress={submit}
            loading={busy === "list" || busy === "offer"}
            disabled={tradeLocked || !amount || !terms.data || terms.isFetching || dropBad}
          />
          <PrimaryButton secondary label={t("nftMarket.back", { defaultValue: "Back" })} onPress={() => setMode("none")} disabled={!!busy} />
          <Text style={sheetStyles.footnote}>
            {mode === "list"
              ? t("nftMarket.listHint", { defaultValue: "Signing is free. The first sale from a collection asks you to approve it once." })
              : t("nftMarket.offerHint", { defaultValue: "Signing is free. Your tokens stay in your wallet until the holder accepts." })}
          </Text>
        </View>
      ) : null}

      {!canTrade ? (
        <View style={{ gap: 10 }}>
          <Note text={t("nftMarket.viewOnly", { defaultValue: "Buying and selling NFTs isn't available in this app." })} />
          {linkOut ? (
            <PrimaryButton secondary label={t("nftMarket.tradeOnWeb", { defaultValue: "Trade on riftn.com" })} icon="ExternalLink" onPress={() => { void Linking.openURL(webUrl); }} />
          ) : null}
        </View>
      ) : null}

    </Sheet>
  );
};

// Picked = the glowing underline (like Messages tabs), never a filled chip.
const Chip: React.FC<{ label: string; active: boolean; onPress: () => void }> = ({ label, active, onPress }) => (
  <GlowTabButton label={label} on={active} onPress={onPress} />
);

const styles = StyleSheet.create({
  artWrap: { width: "100%", aspectRatio: 1, borderRadius: 14, overflow: "hidden" },
  art: { width: "100%", height: "100%" },
  sub: { color: "#808089", fontSize: 12, marginTop: -4 },
  panelTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  burnTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  burnSureRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 },
  burnSureText: { color: "#FFFFFF", fontSize: 14, flex: 1, minWidth: 0 },
  offerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  trait: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.14)" },
  traitLabel: { color: "#A1A1AA", fontSize: 13, flexShrink: 1 },
  traitValue: { color: "#FFFFFF", fontSize: 13, fontWeight: "600", flexShrink: 1 },
  offerMeta: { color: "#808089", fontSize: 11, marginTop: 2 },
  accept: { color: "#FFFFFF" },
  chips: { flexDirection: "row", flexWrap: "wrap", marginLeft: -12 },
  unit: { color: "#A1A1AA", fontSize: 14, fontWeight: "600" },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 36 },
  toggleText: { color: "#FFFFFF", fontSize: 14 },
  toggle: { width: 40, height: 24, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.12)", padding: 2, justifyContent: "center" },
  toggleOn: { backgroundColor: "#FFFFFF" },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: "#FFFFFF" },
  knobOn: { backgroundColor: "#000000", alignSelf: "flex-end" },
});

export default NftSheet;
