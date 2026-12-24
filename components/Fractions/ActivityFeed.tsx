/**
 * The market's activity, and every payment, as a social feed: who did it (avatar, name, badge),
 * what they did, the item and its picture, the amount and when. Same rows as
 * web (components/app/fractions/ActivityFeed.tsx).
 *
 * Every row is one fixed height, and the loading rows are drawn at that height
 * too, so nothing moves when the data lands.
 */
import React, { memo, useEffect, useRef } from "react";
import { View, Text, Pressable, StyleSheet, Animated, Image } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useInfiniteQuery } from "@tanstack/react-query";
import Avatar from "../common/Avatar";
import BadgeArtwork from "../common/BadgeArtwork";
import { getAvatarUrl, getBadgeUrlFor, getBadgeHoverOpticalStyle } from "../../libs/misc";
import { cdnImage } from "../../libs/cdnImage";
import { ppvTokenLabel } from "../../libs/token-label";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { FractionArt } from "./FractionTile";
import { NftArt } from "../NftMarket/NftTile";
import { relativeTime, shortAddress } from "./fractionFormat";
import {
  collect,
  type MarketActivityEvent,
  type MarketActivityItem,
  type MarketActivityPerson,
} from "../../services/collect.service";
import type { NftTarget } from "../../services/nft-market.service";
import { personName } from "../../libs/person-name";
import { holdPerson } from "../../libs/item-menu";

const COIN = require("../../assets/web-icons/dehub-coin.png");

/** Row height: avatar, two text lines and the item picture. Same as web. */
export const ACTIVITY_ROW_H = 80;
export const MARKET_ACTIVITY_PAGE = 20;

/** The Fractions preview and detail share a cache, separate from the full menu feed. */
export function useMarketActivity(includePayments = false) {
  return useInfiniteQuery({
    queryKey: ["market-activity", includePayments ? "all" : "market", MARKET_ACTIVITY_PAGE],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => collect.activity({ includePayments, limit: MARKET_ACTIVITY_PAGE, before: pageParam }),
    getNextPageParam: (last) => last?.nextBefore ?? undefined,
    staleTime: 20_000,
  });
}

const nameOf = (p: MarketActivityPerson) => personName(p, shortAddress(p.address));

/** Money keeps its exact number (no 1.2K); only trailing noise is trimmed. */
const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: n >= 100 ? 0 : n >= 1 ? 2 : 4 });

const VERB: Record<MarketActivityEvent["verb"], [string, string]> = {
  bought: ["fractions.feed.bought", "bought"],
  claimed: ["fractions.feed.claimed", "claimed free fractions of"],
  listed: ["fractions.feed.listed", "listed"],
  fractioned: ["fractions.feed.fractioned", "fractioned"],
  offered: ["fractions.feed.offered", "made an offer on"],
  sent: ["fractions.feed.sent", "sent fractions of"],
  swapped: ["fractions.feed.swapped", "swapped"],
  auctioned: ["fractions.feed.auctioned", "started an auction for"],
  won: ["fractions.feed.won", "won the auction for"],
  dropped: ["fractions.feed.dropped", "dropped"],
  minted: ["fractions.feed.minted", "minted"],
  tipped: ["fractions.feed.tipped", "tipped"],
  sentTokens: ["fractions.feed.sentTokens", "sent tokens to"],
  unlocked: ["fractions.feed.unlocked", "unlocked"],
  staked: ["fractions.feed.staked", "staked tokens"],
  unstaked: ["fractions.feed.unstaked", "unstaked tokens"],
  earnedBounty: ["fractions.feed.earnedBounty", "earned a bounty on"],
  boughtUsername: ["fractions.feed.boughtUsername", "bought the username"],
  boughtAccount: ["fractions.feed.boughtAccount", "bought the account"],
};

/** Payments where the other person comes straight after the verb ("tipped @ana"). */
const PERSON_FIRST = new Set<MarketActivityEvent["verb"]>(["tipped", "sentTokens"]);
/** Verbs that read "... on <post>" when the payment was for a post. */
const ON_POST = new Set<MarketActivityEvent["verb"]>(["tipped", "staked"]);
/** Payments without a post or name have no item to show in the sentence. */
const hasItem = (e: MarketActivityEvent) => e.market !== "wallet" || !!(e.item.postId || e.item.name);

function verbText(e: MarketActivityEvent, t: TFunction) {
  if (e.verb === "listed" && e.market === "fractions") return t("fractions.feed.listedFractions", { defaultValue: "listed fractions of" });
  const [key, en] = VERB[e.verb];
  return t(key, { defaultValue: en });
}

function otherPrep(e: MarketActivityEvent, t: TFunction): string | null {
  if (!e.other) return null;
  if (e.verb === "bought" || e.verb === "claimed" || e.verb === "won") return t("fractions.feed.from", { defaultValue: "from" });
  if (e.verb === "sent") return t("fractions.feed.to", { defaultValue: "to" });
  if (e.verb === "boughtUsername" || e.verb === "boughtAccount") return t("fractions.feed.from", { defaultValue: "from" });
  if (e.verb === "swapped") return t("fractions.feed.with", { defaultValue: "with" });
  return null;
}

const itemTitle = (item: MarketActivityItem, t: TFunction) =>
  item.name?.trim() || (item.postId ? t("fractions.postNumber", { id: item.postId }) : `#${item.tokenId ?? ""}`);

interface RowProps {
  event: MarketActivityEvent;
  onOpenPost: (tokenId: string) => void;
  onOpenNft?: (n: NftTarget) => void;
}

export const ActivityRow = memo(function ActivityRow({ event: e, onOpenPost, onOpenNft }: RowProps) {
  const { t } = useTranslation();
  const { showUserProfile } = useUserProfileSheet();
  const openPerson = (p: MarketActivityPerson) => showUserProfile(p.username || p.address, { source: "market-activity" });
  const open = (item: MarketActivityItem) => {
    if (e.market === "nft" && item.chainId && item.contract && item.tokenId && onOpenNft) {
      onOpenNft({ chainId: item.chainId, contract: item.contract, tokenId: item.tokenId } as NftTarget);
    } else if (item.postId) {
      onOpenPost(item.postId);
    } else if (e.market === "wallet") {
      // A bought name now belongs to the buyer; a send or tip goes to the other person.
      const sale = e.verb === "boughtUsername" || e.verb === "boughtAccount";
      openPerson(sale ? e.actor : (e.other ?? e.actor));
    }
  };
  const personFirst = PERSON_FIRST.has(e.verb);
  const showItem = hasItem(e);
  const otherText = e.other ? (
    <Text style={styles.strong} onPress={() => openPerson(e.other!)}>
      {e.other.username ? `@${e.other.username}` : nameOf(e.other)}
    </Text>
  ) : null;
  const badge = getBadgeUrlFor(e.actor as unknown as Record<string, unknown>);
  const prep = otherPrep(e, t);

  const meta: string[] = [relativeTime(e.at, t)];
  if (e.dropNumber) meta.push(t("fractions.feed.dropNumber", { defaultValue: "Drop #{{number}}", number: e.dropNumber }));
  if (e.quantity && (e.market === "fractions" || e.quantity > 1)) {
    meta.push(
      e.market === "fractions"
        ? t("fractions.fractionCount", { count: e.quantity })
        : t("fractions.feed.copies", { count: e.quantity, defaultValue: "{{count}} copies" }),
    );
  }
  const amount =
    e.amount === null ? null : e.amount > 0 ? `${money(e.amount)} ${ppvTokenLabel(e.symbol || "DHB")}` : t("fractions.freeBadge");

  const art = !e.item.postId && !e.item.image ? (
    <Image source={COIN} style={styles.coin} resizeMode="contain" />
  ) : e.item.postId ? (
    <FractionArt compact tokenId={e.item.postId} title={e.item.name} imageUrl={e.item.image ? cdnImage(e.item.image, { width: 120 }) : null} />
  ) : (
    <NftArt uri={e.item.image} style={styles.artFill} width={120} />
  );

  return (
    <View style={styles.row} testID="activity-row">
      <Pressable onPress={() => openPerson(e.actor)} onLongPress={() => holdPerson(e.actor, () => openPerson(e.actor))} hitSlop={4} accessibilityRole="button" accessibilityLabel={nameOf(e.actor)} style={({ pressed }) => pressed && { opacity: 0.85 }}>
        <Avatar uri={getAvatarUrl(e.actor.avatarImageUrl ?? undefined)} size={40} name={nameOf(e.actor)} />
      </Pressable>
      <View style={styles.body}>
        <Text numberOfLines={2} style={styles.line}>
          <Text style={styles.strong} onPress={() => openPerson(e.actor)}>
            {nameOf(e.actor)}
          </Text>
          {badge ? (
            <>
              {" "}
              <BadgeArtwork source={badge} style={getBadgeHoverOpticalStyle(badge, 13, 0, 18)} contentFit="contain" />
            </>
          ) : null}
          {` ${verbText(e, t)}`}
          {personFirst && otherText ? <>{" "}{otherText}</> : null}
          {showItem ? (
            <>
              {e.commentId
                ? ` ${t("fractions.feed.onComment", { defaultValue: "for a comment on" })} `
                : personFirst || ON_POST.has(e.verb) ? ` ${t("fractions.feed.on", { defaultValue: "on" })} ` : " "}
              <Text style={styles.strong} onPress={() => open(e.item)}>
                {itemTitle(e.item, t)}
              </Text>
            </>
          ) : null}
          {e.item2 ? (
            <>
              {` ${t("fractions.feed.for", { defaultValue: "for" })} `}
              <Text style={styles.strong} onPress={() => open(e.item2!)}>
                {itemTitle(e.item2, t)}
              </Text>
            </>
          ) : null}
          {!personFirst && prep && otherText ? (
            <>
              {` ${prep} `}
              {otherText}
            </>
          ) : null}
        </Text>
        <Text numberOfLines={1} style={styles.meta}>
          {meta.join(" · ")}
          {amount ? (
            <>
              {" · "}
              <Text style={styles.amount}>{amount}</Text>
            </>
          ) : null}
        </Text>
      </View>
      <Pressable
        onPress={() => open(e.item)}
        accessibilityRole="button"
        accessibilityLabel={itemTitle(e.item, t)}
        style={({ pressed }) => [styles.art, pressed && { opacity: 0.85 }]}
      >
        {art}
      </Pressable>
    </View>
  );
});

/** Loading row: same height and parts as a real one. */
export function ActivityRowSkeleton({ index = 0, invisible }: { index?: number; invisible?: boolean }) {
  const fade = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    if (invisible) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(fade, { toValue: 1, duration: 650, delay: index * 60, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0.5, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [fade, index, invisible]);
  return (
    <Animated.View style={[styles.row, { opacity: invisible ? 0 : fade }]} testID="activity-row-loading">
      <View style={[styles.skel, { width: 40, height: 40, borderRadius: 8 }]} />
      <View style={[styles.body, { gap: 8 }]}>
        <View style={[styles.skel, { width: "80%", height: 12, borderRadius: 4 }]} />
        <View style={[styles.skel, { width: "40%", height: 12, borderRadius: 4, opacity: 0.7 }]} />
      </View>
      <View style={[styles.skel, styles.art]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { height: ACTIVITY_ROW_H, flexDirection: "row", alignItems: "center", gap: 12 },
  body: { flex: 1, minWidth: 0 },
  line: { fontSize: 13, lineHeight: 18, color: "rgba(255,255,255,0.7)" },
  strong: { fontWeight: "600", color: "#FFFFFF" },
  meta: { marginTop: 2, fontSize: 12, lineHeight: 16, color: "rgba(255,255,255,0.55)" },
  amount: { fontWeight: "600", color: "#FFFFFF" },
  art: { width: 56, height: 56, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.05)" },
  artFill: { width: "100%", height: "100%" },
  coin: { width: "100%", height: "100%", transform: [{ scale: 0.64 }] },
  skel: { backgroundColor: "rgba(255,255,255,0.10)" },
});
