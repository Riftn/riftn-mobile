import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import BadgeArtwork from "./BadgeArtwork";
/**
 * Boost Sheet
 * ===========
 * Spending one of a badge holder's SuperPowers on a post. Opened from the post
 * options menu, which is where it will actually get used — nobody navigates to
 * a screen to boost something; they finish a post and want it seen.
 *
 * Mirror of web's `BoostModal`. Three decisions worth keeping:
 *
 * **It offers a choice.** The first cut inferred one power from the post's age,
 * which was right while Boost and Second Wind were the only two — they split
 * one job by age. Four of the six built have nothing to do with age, so
 * inferring silently hides most of what a holder has paid for. The age rule
 * survives where it belongs: Boost and Second Wind stay mutually exclusive and
 * only the one that suits the post is listed.
 *
 * **The server is the authority on what is spendable.** `status.powers` says
 * what is unlocked and what is built; nothing here keeps its own table. The
 * client draws a badge from a live read that deliberately over-reports, so a
 * local answer would offer powers the server refuses.
 *
 * **The copy never promises the top spot outright.** The slot rotates, weighted
 * by tier — what is bought is a window plus a share of voice inside it.
 */
import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View, Text, Pressable, ActivityIndicator, Image, TextInput } from "react-native";
import { useQuery } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import { badgeImage } from "../../libs";
import { getNFT } from "../../services/nft.service";
import { useBookBoost, useSuperpowerLadder, useSuperpowers } from "../../hooks/useSuperpowers";
import {
  spendablePowers,
  waitForSignalFlareReceipt,
  type SuperPowerKey,
} from "../../services/superpower.service";
import { toastError, toastPromise, toastSuccess } from "../../libs";
import { superpowerErrorText } from "../../libs/superpower-error-text";
import SuperPowerIcon from "./SuperPowerIcon";
import { appLocale, formatShortAgo } from "../../libs/date.util";
import BuyDhbSheet from "../Dpay/BuyDhbSheet";
import { DIGITAL_PURCHASES_ENABLED, TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import BuyTokensSheet from "../Wallet/BuyTokensSheet";
import { localizeSuperPower } from "../../i18n/superpower-copy";

export interface BoostSheetProps {
  visible: boolean;
  onClose: () => void;
  tokenId: number | string | undefined;
  postTitle?: string;
  /**
   * Whether the viewer wrote this post.
   *
   * Decides which HALF of the ladder is spendable on it: a gift only lands on
   * somebody else's post, everything else only on your own. Left undefined by
   * a caller that does not know, in which case nothing is hidden and the
   * server's refusal is still the authority.
   */
  isOwnPost?: boolean;
}

export default function BoostSheet({
  visible,
  onClose,
  tokenId,
  postTitle,
  isOwnPost,
}: BoostSheetProps) {
  const { t, i18n } = useTranslation();
  // A teammate can change the allowance while this sheet is closed.
  const { data: status, isLoading, isError } = useSuperpowers(visible, 0);
  const { data: ladder } = useSuperpowerLadder();
  const bookBoost = useBookBoost();

  const [chosen, setChosen] = useState<SuperPowerKey | null>(null);
  const [targetAccount, setTargetAccount] = useSurfaceDraft("components/common/BoostSheet.tsx:targetAccount", "", tokenId);
  const [targetTiers, setTargetTiers] = useState<string[]>([]);
  const [buyOpen, setBuyOpen] = useState(false);

  // The post's real timestamp, fetched rather than taken from the card a caller
  // happens to hold. Feed rows carry a display string in some places, and
  // getting the age wrong means offering the wrong half of the Boost/Second
  // Wind pair. One cached request when the sheet opens is the cheaper mistake.
  const { data: postInfo } = useQuery({
    queryKey: ["boosted-post", String(tokenId ?? "")],
    queryFn: () => getNFT(tokenId!),
    enabled: visible && tokenId != null,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const powers = useMemo(
    // The API names each power in English; the Superpowers page shows them in
    // the reader's language, and so does this sheet.
    () => spendablePowers(status, (postInfo as any)?.result?.createdAt, isOwnPost)
      .map(power => localizeSuperPower(power, i18n.language)),
    [status, postInfo, isOwnPost, i18n.language],
  );

  // Clear the choice on close so every opening starts neutral and the user
  // explicitly picks which power to spend.
  useEffect(() => {
    if (!visible) {
      setChosen(null);
      setTargetAccount.initialize("");
      setTargetTiers([]);
    }
  }, [visible, setTargetAccount]);

  const active = powers.find(p => p.key === chosen);
  const numericTokenId = Number(tokenId);

  const targetingSatisfied =
    active?.targeting === "account"
      ? targetAccount.trim().length > 0
      : active?.targeting === "tiers"
        ? targetTiers.length > 0
        : true;

  const canBook =
    !!status && !!active?.enabled && targetingSatisfied && Number.isFinite(numericTokenId);

  const badgeUrl = badgeImage(status?.tier);
  const tierNames = (ladder?.tiers ?? []).map(r => r.name).filter(Boolean) as string[];

  // Flares already sent on THIS post. The sender never receives their own
  // flare and the toast is gone in seconds, so reopening Boost on the post is
  // where people go to check it worked: answer them there.
  const sentFlares = useMemo(
    () =>
      (status?.bookings ?? [])
        .filter(
          booking =>
            (booking.power === "signal_flare" || booking.power === "harpoon") &&
            String(booking.tokenId) === String(tokenId) &&
            booking.status !== "cancelled",
        )
        .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
        .slice(0, 3),
    [status?.bookings, tokenId],
  );

  const refillsOn = status?.cycleEndsAt
    ? new Date(status.cycleEndsAt).toLocaleDateString(appLocale(), { day: "numeric", month: "short" })
    : null;

  const handleBoost = () => {
    if (!canBook || !chosen) return;
    bookBoost.mutate(
      {
        tokenId: numericTokenId,
        power: chosen,
        targetAccount: active?.targeting === "account" ? targetAccount.trim() : undefined,
        targetTiers: active?.targeting === "tiers" ? targetTiers : undefined,
      },
      {
        onSuccess: booking => {
          if (chosen === "signal_flare" || chosen === "harpoon") {
            const label = chosen === "harpoon" ? t("copy.58d9fe00d99c", { defaultValue: "Harpoon" }) : t("copy.6cbfc163d979", { defaultValue: "Signal Flare" });
            void toastPromise(waitForSignalFlareReceipt(booking.id), {
              loading: t("superpowers.countingNotifications"),
              success: recipients =>
                recipients === null
                  ? t("superpowers.flareSentPending", { label })
                  : t("superpowers.flareNotified", { label, count: recipients }),
            });
          } else {
            toastSuccess(t("superpowers.spentFor", { power: active?.label, minutes: booking.minutes }));
          }
          onClose();
        },
        // Known server sentences are translated; unknown ones fall back to a translated line.
        onError: (error: any) =>
          toastError(
            superpowerErrorText(
              error,
              t,
              i18n.language,
              chosen === "signal_flare" || chosen === "harpoon"
                ? "superpowers.errors.flareFailed"
                : "superpowers.boostPostFailed",
            ),
          ),
      },
    );
  };

  return (
    <>
    <GlassModal visible={visible && !buyOpen} onClose={onClose} presentation="bottom" dragFromContent>
      <View className="px-5 pb-8 pt-4" style={{ flexShrink: 1 }}>
        <View className="mb-4 flex-row items-center gap-2">
          <Icon name="Zap" size={20} color="#fff" />
          <Text className="text-lg font-semibold text-white">{t("superpowers.screenTitle")}</Text>
        </View>

        {isLoading ? (
          <View className="py-10">
            <ActivityIndicator color="#fff" />
          </View>
        ) : isError ? (
          // A failed request is not the same as no badge. Telling a Megalodon to
          // go and stake because the API blipped is worse than saying nothing.
          <View className="items-center gap-3 py-8">
            <Text className="text-center text-sm text-white">
              {t("superpowers.loadFailed")}
            </Text>
          </View>
        ) : !status?.tier ? (
          // No badge at all. Not an error — an invitation, with the one thing
          // they can do about it.
          <View className="items-center gap-4 py-4">
            <Icon name="Lock" size={28} color="#808089" />
            {/* The App Store build does not pitch holding or pooling tokens
                for a badge (config/storefront, guideline 3.1.1). */}
            <Text className="text-center text-sm text-white">
              {TOKEN_SPENDING_ENABLED ? t("superpowers.intro") : t("storefront.unavailable")}
            </Text>
            {TOKEN_SPENDING_ENABLED && <Pressable
              onPress={() => setBuyOpen(true)}
              className="rounded-xl border border-white/20 px-5 py-3"
            >
              <Text className="text-sm text-white">{t("superpowers.getDhb")}</Text>
            </Pressable>}
          </View>
        ) : (
          <SheetScrollView
            style={{ flexShrink: 1 }}
            contentContainerClassName="gap-4"
            keyboardShouldPersistTaps="handled"
          >
            {!!postTitle && (
              <Text numberOfLines={2} className="text-xs text-zinc-400">
                {postTitle}
              </Text>
            )}

            <View className="flex-row items-center gap-3 rounded-2xl bg-white/5 p-4">
              {!!badgeUrl && (
                <BadgeArtwork source={badgeUrl} style={{ width: 36, height: 36 }} resizeMode="contain" />
              )}
              <View className="min-w-0 flex-1">
                <Text className="text-sm font-medium text-white">{status.tier}</Text>
                {/* Two numbers when there are two pots. A Signal Flare comes
                    out of a second allowance the same size as the boost one,
                    so one figure covering both tells an Octopus who has spent
                    their boosts that they have no flares either. */}
                <Text className="text-xs text-zinc-400">
                  {t("superpowers.boostsLeftOf", { left: status.boostsLeft, total: status.boostsPerCycle })}
                  {status.signalsLeft !== undefined
                    ? ` · ${t("superpowers.flaresCount", { count: status.signalsLeft })}`
                    : ""}
                  {refillsOn ? ` · ${t("superpowers.refillsShort", { date: refillsOn })}` : ""}
                </Text>
              </View>
              <View className="items-end">
                <Text className="text-lg font-semibold text-white">{status.minutesPerBoost}</Text>
                <Text className="text-[10px] uppercase tracking-wider text-zinc-500">{t("superpowers.minutesUnit")}</Text>
              </View>
            </View>

            {sentFlares.length > 0 && (
              <View className="gap-1.5" testID="boost-sent-flares">
                {sentFlares.map(booking => {
                  const info = status.powers.find(power => power.key === booking.power);
                  const label = info ? localizeSuperPower(info, i18n.language).label : booking.power;
                  const line =
                    booking.signalDeliveryStatus === "sent"
                      ? t("superpowers.flareNotified", { label, count: booking.signalRecipients ?? 0 })
                      : booking.signalDeliveryStatus === "failed"
                        ? t("superpowers.deliveryRetrying")
                        : booking.power === "harpoon"
                          ? t("superpowers.notifyingBadgeHolders")
                          : t("superpowers.notifyingFollowers");
                  return (
                    <View
                      key={booking.id}
                      className="flex-row items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"
                    >
                      <SuperPowerIcon power={booking.power} style={{ width: 24, height: 24 }} />
                      <Text className="min-w-0 flex-1 text-[13px] leading-snug text-white">{line}</Text>
                      <Text className="text-[11px] text-zinc-400">{formatShortAgo(booking.startsAt)}</Text>
                      {booking.signalDeliveryStatus === "sent" && (
                        <Icon name="Check" size={13} color="#4ADE80" />
                      )}
                    </View>
                  );
                })}
              </View>
            )}

            {/* The chooser. Locked rungs are shown rather than hidden — seeing
                what the next tier buys is the reason to climb to it. */}
            <View className="gap-1.5">
              {powers.map(power => {
                const isChosen = power.key === chosen;
                return (
                  <Pressable
                    key={power.key}
                    onPress={() => power.enabled && setChosen(power.key)}
                    disabled={!power.enabled}
                    className={`flex-row items-start gap-3 rounded-xl border p-3 ${
                      isChosen ? "border-white/30 bg-white/10" : "border-white/10 bg-white/[0.02]"
                    } ${power.enabled ? "" : "opacity-50"}`}
                  >
                    <SuperPowerIcon power={power.key} style={{ width: 32, height: 32, marginTop: -4 }} />
                    <View className="min-w-0 flex-1">
                      <View className="flex-row items-center gap-2">
                        <Text className="text-sm text-white">{power.label}</Text>
                        {isChosen && power.enabled && (
                          <Icon name="Check" size={13} color="#F4F4F5" />
                        )}
                      </View>
                      <Text className="text-xs text-zinc-500">
                        {power.blockedReason || power.summary}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {active?.targeting === "account" && (
              <View className="gap-1.5">
                <Text className="text-xs text-zinc-400">{t("superpowers.aimAtAccount")}</Text>
                <TextInput
                  value={targetAccount}
                  onChangeText={setTargetAccount}
                  placeholder={t("superpowers.aimPlaceholder")}
                  placeholderTextColor="#52525B"
                  autoCapitalize="none"
                  autoCorrect={false}
                  className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white"
                />
              </View>
            )}

            {active?.targeting === "tiers" && (
              <View className="gap-1.5">
                <Text className="text-xs text-zinc-400">{t("superpowers.aimAtTiers")}</Text>
                <View className="flex-row flex-wrap gap-1.5">
                  {tierNames.map(name => {
                    const picked = targetTiers.includes(name);
                    return (
                      <Pressable
                        key={name}
                        onPress={() =>
                          setTargetTiers(prev =>
                            prev.includes(name) ? prev.filter(tier => tier !== name) : [...prev, name],
                          )
                        }
                        className={`rounded-lg border px-3 py-1 ${
                          picked ? "border-white/40 bg-white/15" : "border-white/10"
                        }`}
                      >
                        <Text className={`text-xs ${picked ? "text-white" : "text-zinc-400"}`}>
                          {name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {/* The honest sentence. The slot rotates and a higher tier is dealt
                more often, so what is bought is a window plus a share of voice
                — never sole possession of the top of the feed. */}
            {chosen !== "signal_flare" && (
              <Text className="text-xs text-zinc-500">
                {t("superpowers.rotationNote")}
              </Text>
            )}

            <Pressable
              onPress={handleBoost}
              disabled={!canBook || bookBoost.isPending}
              className={`items-center rounded-xl bg-white px-5 py-4 ${
                !canBook || bookBoost.isPending ? "opacity-40" : ""
              }`}
            >
              {bookBoost.isPending ? (
                <ActivityIndicator color="#09090B" />
              ) : (
                <Text className="text-sm font-semibold text-[#09090B]">
                  {/* The reason THIS power cannot be spent, rather than a flat
                      "no boosts left" that is wrong for a Signal Flare. */}
                  {!active?.enabled && active?.blockedReason
                    ? active.blockedReason
                    : chosen === "signal_flare"
                      ? t("superpowers.sendSignalFlare")
                      : t("superpowers.spendFor", { power: active?.label ?? t("superpowers.spend"), minutes: status.minutesPerBoost })}
                </Text>
              )}
            </Pressable>
          </SheetScrollView>
        )}
      </View>
    </GlassModal>
    {DIGITAL_PURCHASES_ENABLED && <BuyDhbSheet visible={visible && buyOpen} onClose={() => setBuyOpen(false)} />}
    {!DIGITAL_PURCHASES_ENABLED && TOKEN_SPENDING_ENABLED && <BuyTokensSheet open={visible && buyOpen} onClose={() => setBuyOpen(false)} />}
    </>
  );
}
