import React, { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import { KitButton, useKitColors, useSideGap } from "../page/PageKit";
import { dropFromLists, dropPerson, readWholeView, refreshNetwork, waitOutBusy, type PeopleView } from "../../hooks/useNetworkPeople";
import { unfollowUsersBatch } from "../../services/user.service";
import { reportActionError } from "../../libs/error-feedback";
import { formatCount } from "../../libs/format-count";
import { haptic } from "../../libs/haptics";
import { toastInfo } from "../../libs/toast";
import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";

// 50 at a time: a list of thousands stays under the server's limit of 30 calls a minute.
const BATCH = 50;

export interface CleanUp {
  picked: ReadonlySet<string>;
  toggle: (address: string) => void;
  clear: () => void;
  selectAll: () => Promise<void>;
  selecting: boolean;
  unfollow: () => Promise<void>;
  /** How far a running clean-up is, or null. */
  progress: { done: number; total: number } | null;
}

/** Picking people in your Following list and unfollowing them together. */
export function useFollowingCleanUp(viewer: string | undefined, profile: string, view: PeopleView, on: boolean): CleanUp {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [selecting, setSelecting] = useState(false);
  const [progress, setProgress] = useState<CleanUp["progress"]>(null);
  const place = `${on}|${view.tab}|${view.filter ?? ""}`;
  const here = useRef(place);
  useEffect(() => { here.current = place; setPicked(new Set()); }, [place]);

  const toggle = useCallback((address: string) => {
    const key = address.toLowerCase();
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);
  const clear = useCallback(() => setPicked(new Set()), []);

  const selectAll = useCallback(async () => {
    setSelecting(true);
    const asked = here.current;
    try {
      const all = await readWholeView(profile, view);
      if (here.current === asked) setPicked(new Set(all));
    } catch (e) {
      reportActionError(e, t("network.actionFailed"));
    } finally {
      setSelecting(false);
    }
  }, [profile, view, t]);

  const unfollow = useCallback(async () => {
    if (!viewer) return;
    const people = [...picked];
    let done = 0;
    let failed = 0;
    setProgress({ done, total: people.length });
    try {
      for (let i = 0; i < people.length; i += BATCH) {
        const some = people.slice(i, i + BATCH);
        const kept = await waitOutBusy(() => unfollowUsersBatch(viewer, some));
        const gone = some.filter((address) => !kept.includes(address));
        gone.forEach((address) => {
          dropPerson(client, viewer, profile, address, ["following", "friends"]);
          dropFromLists(client, viewer, address);
        });
        setPicked((old) => new Set([...old].filter((address) => !gone.includes(address))));
        done += gone.length;
        failed += kept.length;
        setProgress({ done: done + failed, total: people.length });
      }
      if (!failed) haptic.success();
      toastInfo(failed ? t("follow.nonFollowers.doneSome", { done, failed }) : t("network.unfollowedMany", { count: done }));
    } catch (e) {
      reportActionError(e, t("network.actionFailed"));
    } finally {
      setProgress(null);
      refreshNetwork(client, viewer);
    }
  }, [picked, client, viewer, profile, t]);

  return { picked, toggle, clear, selectAll, selecting, unfollow, progress };
}

/** Select all and Unfollow, under the list being cleaned up. */
export function CleanUpBar({ cleanUp, total }: { cleanUp: CleanUp; total: number }) {
  const { t } = useTranslation();
  const kit = useKitColors();
  const side = useSideGap();
  const [asking, setAsking] = useState(false);
  const { picked, progress, selecting } = cleanUp;
  const count = picked.size;
  const everyone = count > 0 && count >= total;
  return (
    <>
      <View
        testID="following-cleanup"
        style={{ flexDirection: "row", gap: 8, paddingTop: 12, paddingHorizontal: side, paddingBottom: TAB_BAR_PAGE_END, borderTopWidth: 1, borderTopColor: kit.hairline }}
      >
        <KitButton
          variant="quiet"
          fit
          label={everyone ? t("network.selectNone") : t("migrate.selectAll")}
          disabled={selecting || !!progress}
          onPress={() => { if (everyone) cleanUp.clear(); else void cleanUp.selectAll(); }}
          style={{ flex: 1 }}
        />
        <KitButton
          fit
          label={progress
            ? t("follow.nonFollowers.working", { ...progress })
            : count ? t("assistantCards.unfollow", { count }) : t("network.unfollow")}
          disabled={!count || selecting || !!progress}
          onPress={() => setAsking(true)}
          style={{ flex: 1.4 }}
        />
      </View>
      <GlassModal visible={asking} onClose={() => setAsking(false)} presentation="center" maxHeight="40%">
        <View className="px-5 py-6 items-center">
          <Text className="text-white text-lg font-semibold text-center mb-6">
            {t("network.unfollowMany", { count, n: formatCount(count) })}
          </Text>
          <View className="flex-row gap-3 w-full">
            <KitButton variant="quiet" fit label={t("follow.cancel")} onPress={() => setAsking(false)} style={{ flex: 1 }} />
            <KitButton fit label={t("network.unfollow")} onPress={() => { setAsking(false); void cleanUp.unfollow(); }} style={{ flex: 1 }} />
          </View>
        </View>
      </GlassModal>
    </>
  );
}
