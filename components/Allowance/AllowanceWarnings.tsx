import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Text, TouchableOpacity } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useUser } from "../../context/AuthContext";
import { homePostsLeft, replayKeepsSec, replayRoom } from "../../libs/replay-room";
import { toastInfo } from "../../libs/toast";
import { ScreenNames } from "../../navigation/ScreenNames";
import { getPostQuota, type PostQuotaStatus } from "../../services/post-quota.service";
import { formatBytes } from "../../libs/badgePerks";
import { revealSetting } from "../../libs/settings-search";

function Line({ text }: { text: string }) {
  const navigation = useNavigation<any>();
  return (
    <TouchableOpacity
      accessibilityRole="link"
      onPress={() => {
        Keyboard.dismiss();
        navigation.navigate(ScreenNames.AccountSettings, { initialTab: "profile" });
        revealSetting("daily-allowance");
      }}
      className="px-4 py-2 justify-center"
      style={{ minHeight: 40 }}
    >
      <Text className="text-white/70 text-[13px]" style={{ lineHeight: 18 }}>{text}</Text>
    </TouchableOpacity>
  );
}

/** While writing a public post: Home is nearly or fully used up for today. With a badge only text posts are counted. */
export function HomePostsWarning({ quota, text }: { quota: PostQuotaStatus | null | undefined; text: boolean }) {
  const { t } = useTranslation();
  if (!quota || quota.textPostsPerDay <= 0 || (quota.tier && !text)) return null;
  const left = Math.max(0, quota.homePostsRemaining ?? quota.textPostsPerDay - quota.textPostsUsed);
  const state = homePostsLeft(left, quota.textPostsPerDay);
  if (state === "plenty") return null;
  return <Line text={state === "none" ? t("dailyAllowance.homeUsed") : t("dailyAllowance.homeLow", { count: left })} />;
}

/** Before a live: how much of it the replay will hold. */
export function ReplayKeepsLine({ quota, whole }: { quota: PostQuotaStatus | null | undefined; whole: boolean }) {
  const { t } = useTranslation();
  if (!quota) return null;
  const left = quota.mediaBytesPerDay - quota.mediaBytesUsed;
  return (
    <Line text={whole
      ? t("goLive.replayWhole")
      : left < 1024 * 1024 ? t("goLive.replayTwoHours") : t("goLive.replayTwoHoursMore", { size: formatBytes(left) })}
    />
  );
}

/** While live: how long the replay still holds, once that is running out. */
export function ReplayRoomText({ since, kbps, whole }: {
  since: number | null;
  /** What the live really weighs, where the phone sends it. */
  kbps?: number;
  /** A minted live is kept whole. */
  whole: boolean;
}) {
  const { t } = useTranslation();
  const address = useUser()?.address?.toLowerCase() ?? null;
  const on = !whole && since !== null;
  const { data: quota } = useQuery({
    queryKey: ["post-quota", address],
    queryFn: getPostQuota,
    enabled: on && !!address,
    staleTime: 15_000,
    refetchInterval: 5 * 60_000,
  });
  const [now, setNow] = useState(() => Date.now());
  // The weight of the whole live so far: one weak minute must not move the end.
  const latest = useRef(kbps);
  latest.current = kbps;
  const weight = useRef({ sum: 0, samples: 0 });
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => {
      if (latest.current) weight.current = { sum: weight.current.sum + latest.current, samples: weight.current.samples + 1 };
      setNow(Date.now());
    }, 10_000);
    return () => clearInterval(id);
  }, [on]);

  const room = on && quota
    ? replayRoom((now - since) / 1000, replayKeepsSec(quota.mediaBytesPerDay - quota.mediaBytesUsed, weight.current.samples ? weight.current.sum / weight.current.samples : null))
    : { state: "ok" as const };
  const full = room.state === "full";
  const told = useRef(false);
  useEffect(() => {
    if (!full || told.current) return;
    told.current = true;
    toastInfo(t("dailyAllowance.replayFullToast"));
  }, [full, t]);

  if (room.state === "ok") return null;
  return (
    <Text className="text-white text-[11px] font-semibold" numberOfLines={1}>
      {room.state === "full" ? t("dailyAllowance.replayFull") : t("dailyAllowance.replaySoon", { count: room.minutes })}
    </Text>
  );
}
