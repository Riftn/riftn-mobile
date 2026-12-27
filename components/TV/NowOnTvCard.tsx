import React, { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import ThemePanel from "../ui/ThemePanel";
import Icon from "../ui/Icon";
import { GLASS_SHADOW } from "../ui/GlassIndicator";
import { KitButton } from "../page/PageKit";
import GlassTipSheet from "../Tip/GlassTipSheet";
import { formatCompactNumber, toastSuccess } from "../../libs";
import { useFocusedInterval } from "../../hooks/useFocusedInterval";
import { getTvNowPlaying, tellTvAboutTip, type TvNowPlaying } from "../../services/tvRequest.service";

/** The TV reports every 10 seconds, so asking more often learns nothing. */
const POLL_MS = 10_000;

/**
 * What is on this account's TV right now, with a Tip button beside it, so
 * nobody needs the remote. The tip is an ordinary one from this phone; the TV
 * is only told about it afterwards.
 */
const NowOnTvCard: React.FC<{ onChange?: (playing: boolean) => void }> = ({ onChange }) => {
  const { t } = useTranslation();
  const [playing, setPlaying] = useState<TvNowPlaying[]>([]);
  const [tipping, setTipping] = useState<TvNowPlaying | null>(null);

  const load = useCallback(async () => {
    const next = await getTvNowPlaying();
    setPlaying(next);
    onChange?.(next.length > 0);
  }, [onChange]);
  useEffect(() => { void load(); }, [load]);
  useFocusedInterval(() => void load(), POLL_MS, { catchUp: true });

  return (
    <>
      {playing.map((item) => (
        <View key={item.id} className="rounded-xl overflow-hidden mb-3" style={GLASS_SHADOW}>
          <ThemePanel frost={10.5} className="bg-theme-neutrals-800 border border-theme-neutrals-700 rounded-xl px-4 py-4">
            <View className="flex-row items-center">
              <View className="w-10 h-10 rounded-xl bg-theme-neutrals-700/50 items-center justify-center mr-3">
                <Icon name="Tv" size={20} color="#9ca3af" />
              </View>
              <View className="flex-1 mr-3">
                <Text className="text-theme-neutrals-300 text-xs" numberOfLines={1}>
                  {t("tv.nowOn", { device: item.deviceName, defaultValue: "Now on {{device}}" })}
                </Text>
                {!!item.title && (
                  <Text className="text-white text-sm font-semibold mt-0.5" numberOfLines={2}>{item.title}</Text>
                )}
                {!!item.creatorName && (
                  <Text className="text-theme-neutrals-300 text-xs mt-0.5" numberOfLines={1}>{item.creatorName}</Text>
                )}
              </View>
              <KitButton label={t("tv.tipNow", { defaultValue: "Tip" })} onPress={() => setTipping(item)} />
            </View>
          </ThemePanel>
        </View>
      ))}
      {!!tipping && (
        <GlassTipSheet
          // Held from the moment Tip was pressed: if the TV moves on to another
          // post, the money still goes to the creator named in the sheet.
          key={`${tipping.id}:${tipping.tokenId}`}
          visible
          onClose={() => setTipping(null)}
          toAddress={tipping.creatorAddress}
          tokenId={tipping.tokenId}
          recipientName={tipping.creatorName ?? undefined}
          onSuccess={(amount) => {
            const to = tipping;
            setTipping(null);
            toastSuccess(t("tv.sentAmount", { amount: formatCompactNumber(amount) }));
            void tellTvAboutTip(to.id, amount, to.creatorName);
          }}
        />
      )}
    </>
  );
};

export default NowOnTvCard;
