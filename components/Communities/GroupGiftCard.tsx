import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { BASE_GIFT_TIER, GIFT_TIERS } from "../../config/gift-tiers";
import { APP_TOKENS_QUERY_KEY } from "../../hooks/useAppTokens";
import { getAvatarUrl, getWalletAvatarUrl } from "../../libs/misc";
import { personName } from "../../libs/person-name";
import { toastError } from "../../libs/toast";
import { claimGroupGift, readGroupGift, type GroupGift } from "../../services/group-gifts.service";
import Avatar from "../common/Avatar";
import { KitButton, useKitColors } from "../page/PageKit";
import GiftPicture from "../Tip/GiftPicture";

const COIN = require("../../assets/web-icons/dehub-coin.png");

export const groupGiftKey = (id: string, wallet?: string | null) => ["group-gift", id, wallet?.toLowerCase() ?? "guest"];

const count = (value: string | number) => Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });

/** A gift dropped in a group chat. Each of the first people to tap gets the same share. */
export default function GroupGiftCard({ id, communityId, walletAddress, canTake, onLongPress }: {
  id: string;
  communityId: string;
  walletAddress?: string | null;
  /** Signed in and in the group. */
  canTake: boolean;
  /** The line's own menu. */
  onLongPress?: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const colors = useKitColors();
  const [taking, setTaking] = useState(false);
  const { data: gift, isLoading } = useQuery({
    queryKey: groupGiftKey(id, walletAddress),
    queryFn: () => readGroupGift(id, !!walletAddress),
    staleTime: 10_000,
    // Others take shares while you look. A closed gift never changes.
    refetchInterval: (query) => ((query.state.data as GroupGift | null | undefined)?.open ? 10_000 : false),
    retry: 1,
  });
  if (isLoading) return <View style={[styles.card, styles.waiting]} />;
  // A line can only wear a gift that was sent to its own group.
  if (!gift || gift.communityId !== communityId) return null;

  const tier = GIFT_TIERS.find((one) => one.key === gift.tier) ?? BASE_GIFT_TIER;
  const own = !!walletAddress && gift.sender.address?.toLowerCase() === walletAddress.toLowerCase();
  const take = async () => {
    if (!walletAddress || taking) return;
    setTaking(true);
    try {
      const answer = await claimGroupGift(walletAddress, id);
      queryClient.setQueryData(groupGiftKey(id, walletAddress), answer.gift);
      void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
    } catch (err: any) {
      toastError(err?.code === "GONE" ? t("groupGift.allTaken", { defaultValue: "Every share is taken" })
        : err?.code === "ENDED" || err?.code === "NO_GIFT" ? t("groupGift.ended", { defaultValue: "This gift has ended" })
          : err?.code === "NEW_ACCOUNT" ? t("groupGift.newAccount", { defaultValue: "Your account has to be a week old to take a gift here" })
          : t("groupGift.takeFailed", { defaultValue: "Couldn't get your share. Try again." }));
      void queryClient.invalidateQueries({ queryKey: groupGiftKey(id, walletAddress) });
    } finally {
      setTaking(false);
    }
  };

  return (
    <Pressable testID="group-gift" onLongPress={onLongPress} delayLongPress={300} style={styles.card}>
      <GiftPicture tierKey={tier.key} emoji={tier.emoji} amount={count(gift.amount)} coin={COIN} size={96} />
      <Text style={styles.split}>
        {t("groupGift.split", { people: gift.people, share: count(gift.share), taken: gift.taken, defaultValue: "{{share}} each for {{people}}, {{taken}} taken" })}
      </Text>
      {gift.faces.length > 0 && (
        <View style={styles.faces}>
          {gift.faces.map((person, i) => (
            <View key={person.address} style={i ? { marginLeft: -6 } : undefined}>
              <Avatar uri={getAvatarUrl(person.avatarImageUrl)} fallbackUri={getWalletAvatarUrl(person.address)} size={28} name={personName(person)} />
            </View>
          ))}
        </View>
      )}
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: gift.people, now: gift.taken }} style={styles.track}>
        <View style={{ backgroundColor: colors.activeBg, height: 6, borderRadius: 3, width: `${(gift.taken / gift.people) * 100}%` }} />
      </View>
      {gift.mine ? (
        <Text style={styles.got}>{t("groupGift.youGot", { share: count(gift.share), defaultValue: "You got {{share}} Tokens" })}</Text>
      ) : !gift.open ? (
        <Text style={styles.over}>
          {gift.taken >= gift.people ? t("groupGift.allTaken", { defaultValue: "Every share is taken" }) : t("groupGift.ended", { defaultValue: "This gift has ended" })}
        </Text>
      ) : canTake && !own ? (
        <KitButton style={{ alignSelf: "stretch", marginTop: 12 }} disabled={taking} onPress={() => void take()}
          icon={taking ? <ActivityIndicator size="small" color="#A1A1AA" /> : undefined}
          label={t("groupGift.take", { defaultValue: "Get your share" })} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 270, maxWidth: "100%", marginTop: 4, marginBottom: 4, padding: 16, borderRadius: 16, alignItems: "center",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.06)",
  },
  waiting: { height: 272 },
  split: { marginTop: 2, color: "#A1A1AA", fontSize: 13, lineHeight: 18, textAlign: "center" },
  faces: { flexDirection: "row", marginTop: 12 },
  track: { alignSelf: "stretch", marginTop: 12, height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.15)" },
  got: { marginTop: 12, color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  over: { marginTop: 12, color: "#A1A1AA", fontSize: 14 },
});
