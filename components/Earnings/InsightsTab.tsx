/**
 * The Insights tab on Earnings: which kind of post does best, when to post,
 * the spikes and dips of the week with a switch to be told about them, and the
 * people who support you most. From /api/earnings/insights; web has the same
 * tab in src/components/app/earnings/InsightsTab.tsx.
 *
 * On iPhone it opens from MyWeekScreen and shows no token amounts, so kinds of
 * post compare by views there and people show what they did.
 */
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon, { type IconName } from "../ui/Icon";
import CustomSwitch from "../ui/CustomSwitch";
import Avatar from "../common/Avatar";
import { DeHubLoader } from "../DeHubLoader";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import { KitButton, PageEmpty, PageSection } from "../page/PageKit";
import { changeInk } from "../charts/TrendChart";
import { useUser } from "../../context/AuthContext";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { IS_APP_STORE_BUILD } from "../../config/storefront";
import { appLocale } from "../../libs/date.util";
import { formatCount } from "../../libs/format-count";
import { getAvatarUrl } from "../../libs/misc";
import { personName, personUsername } from "../../libs/person-name";
import { RTL_ALIGN, useRtlRows } from "../../libs/rtl-rows";
import { toastError } from "../../libs/toast";
import { kindMultiples, timesText, type PostKind } from "../../libs/earnings-insights";
import { ScreenNames } from "../../navigation/ScreenNames";
import { getEarningsInsights, setEarningsAlerts, type EarningsInsights, type InsightsPerson, type InsightsSwing } from "../../services/earnings.service";
import { theme } from "../../theme";
import { PostPicture, dayText, hourText, weekdayName } from "./EarningsHighlights";
import { holdPerson } from "../../libs/item-menu";

const MUTED = "#A1A1AA";
const INK = "#FFFFFF";

const KIND_ICON: Record<PostKind, IconName> = { video: "Video", live: "Radio", photo: "Images", music: "Music", text: "SquarePen" };
/** Written out, not built from a template, so the language packs carry them. */
function kindLabel(t: TFunction, kind: PostKind): string {
  switch (kind) {
    case "live": return t("earningsInsights.live", { defaultValue: "Lives" });
    case "photo": return t("earningsInsights.photo", { defaultValue: "Photos" });
    case "music": return t("earningsInsights.music", { defaultValue: "Music" });
    case "text": return t("earningsInsights.text", { defaultValue: "Text" });
    default: return t("earningsInsights.video", { defaultValue: "Videos" });
  }
}

function Row({ lead, title, body, end, first }: { lead: React.ReactNode; title: React.ReactNode; body: string; end?: React.ReactNode; first: boolean }) {
  const rtl = useRtlRows();
  return (
    <View style={[styles.row, !first && styles.line, rtl && styles.reverse]}>
      {lead}
      <View style={styles.main}>
        {title}
        <Text style={[styles.sub, rtl && RTL_ALIGN]} numberOfLines={2}>{body}</Text>
      </View>
      {end}
    </View>
  );
}

function Works({ works }: { works: EarningsInsights["works"] }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  // Money when any kind earned something, else views. Always views on iPhone.
  const byMoney = !IS_APP_STORE_BUILD && works.some((w) => w.earned > 0);
  const result = kindMultiples(works.map((w) => ({ kind: w.kind, value: byMoney ? w.earned : w.views })));
  return (
    <PageSection title={t("earningsInsights.works", { defaultValue: "What works for you" })}>
      {!result ? <Text style={[styles.empty, rtl && RTL_ALIGN]}>{t("earningsInsights.worksEmpty", { defaultValue: "Post two or more of different kinds and see which does best." })}</Text> : (
        <>
          <Text style={[styles.sub, { marginBottom: 12 }, rtl && RTL_ALIGN]}>
            {byMoney
              ? t("earningsInsights.worksEarned", { defaultValue: "Average earned per post. {{kind}} = 1x", kind: kindLabel(t, result.base) })
              : t("earningsInsights.worksViews", { defaultValue: "Average views per post. {{kind}} = 1x", kind: kindLabel(t, result.base) })}
          </Text>
          <View style={{ gap: 10 }}>
            {result.rows.map((r, i) => (
              <View key={r.kind} style={[styles.kind, rtl && styles.reverse]}>
                <Icon name={KIND_ICON[r.kind]} size={20} color={INK} />
                <Text style={[styles.kindName, rtl && RTL_ALIGN]} numberOfLines={1}>{kindLabel(t, r.kind)}</Text>
                <View style={[styles.track, rtl && styles.reverse]}>
                  <View style={[styles.fill, { width: `${Math.max(1, r.share * 100)}%`, opacity: i > 0 ? 0.45 : 1 }]} />
                </View>
                <Text style={[styles.times, rtl && { textAlign: "left" }]}>{timesText((r.times - 1) * 100)}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </PageSection>
  );
}

function BestTime({ slots }: { slots: EarningsInsights["slots"] }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const max = Math.max(1, ...slots.grid.flat());
  return (
    <PageSection title={t("earningsInsights.bestTime", { defaultValue: "Best time to post" })}>
      <Text style={[styles.title, rtl && RTL_ALIGN]}>
        {slots.best
          ? t("earningsInsights.bestSlot", { defaultValue: "{{day}} around {{time}} is your best slot", day: weekdayName(slots.best.day, "long"), time: hourText(slots.best.hour) })
          : t("earningsInsights.slotsEmpty", { defaultValue: "Not enough views yet to name a best time." })}
      </Text>
      <Text style={[styles.sub, { marginTop: 2, marginBottom: 12 }, rtl && RTL_ALIGN]}>{t("earningsInsights.slotsNote", { defaultValue: "When people watched your posts in the last 90 days" })}</Text>
      {slots.total > 0 ? (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: 4 }}>
          {slots.grid.map((row, day) => (
            <View key={day} style={[styles.week, rtl && styles.reverse]}>
              <Text style={[styles.sub, styles.day, rtl && RTL_ALIGN]} numberOfLines={1}>{weekdayName(day, "short")}</Text>
              {row.map((n, block) => (
                <View key={block} style={styles.slot}>
                  <View style={[styles.slotFill, { opacity: 0.05 + 0.9 * (n / max) }]} />
                  {slots.best?.day === day && slots.best.hour === block * 3 ? <View style={styles.best} /> : null}
                </View>
              ))}
            </View>
          ))}
          <View style={[styles.week, rtl && styles.reverse]}>
            <View style={styles.day} />
            {[0, 2, 4, 6].map((b) => <Text key={b} style={[styles.hour, rtl && RTL_ALIGN]} numberOfLines={1}>{hourText(b * 3)}</Text>)}
          </View>
        </View>
      ) : null}
    </PageSection>
  );
}

function swingTitle(t: TFunction, s: InsightsSwing, today: string): string {
  const earned = s.metric === "earned";
  if (s.kind === "down") return earned ? t("earningsInsights.earnedDown", { defaultValue: "Earnings are quieter than usual" }) : t("earningsInsights.viewsDown", { defaultValue: "Views are quieter than usual" });
  const times = timesText(s.pct);
  if (s.date === today) {
    return earned
      ? t("earningsInsights.earnedUpToday", { defaultValue: "Earnings up {{times}} today", times })
      : t("earningsInsights.viewsUpToday", { defaultValue: "Views up {{times}} today", times });
  }
  const day = dayText(s.date, { weekday: "long" });
  return earned
    ? t("earningsInsights.earnedUpDay", { defaultValue: "Earnings up {{times}} on {{day}}", times, day })
    : t("earningsInsights.viewsUpDay", { defaultValue: "Views up {{times}} on {{day}}", times, day });
}

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function Alerts({ alerts, tz, queryKey }: { alerts: EarningsInsights["alerts"]; tz: string; queryKey: readonly unknown[] }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const client = useQueryClient();
  const today = localDay(new Date());
  const put = (on: boolean) => client.setQueryData<EarningsInsights>(queryKey, (old) => (old ? { ...old, alerts: { ...old.alerts, on } } : old));
  const save = useMutation({
    mutationFn: (on: boolean) => setEarningsAlerts(on, tz),
    onMutate: put,
    onError: (_e, on) => {
      put(!on);
      toastError(t("earningsInsights.alertsFailed", { defaultValue: "Couldn't change alerts" }));
    },
  });
  const lastPost = alerts.lastPostAt ? localDay(new Date(alerts.lastPostAt)) : null;
  const stale = lastPost && Date.parse(today) - Date.parse(lastPost) >= 2 * 86_400_000 ? lastPost : null;
  const tellMe = t("earningsInsights.tellMe", { defaultValue: "Tell me when it happens" });
  return (
    <PageSection title={t("earningsInsights.alerts", { defaultValue: "Alerts" })}>
      {alerts.items.length ? alerts.items.map((s, i) => {
        const up = s.kind === "up";
        const post = s.post && !s.post.deleted ? s.post : null;
        return (
          <Row
            key={`${s.metric}-${s.kind}-${s.date}`}
            first={i === 0}
            lead={<View style={styles.lead}>{post ? <PostPicture post={post} /> : <Icon name={up ? "TrendingUp" : "Clock"} size={20} color={INK} />}</View>}
            title={<Text style={[styles.title, rtl && RTL_ALIGN]}>{swingTitle(t, s, today)}</Text>}
            body={up
              ? post?.name?.trim()
                ? t("earningsView.bestDayPost", { defaultValue: 'Mostly from "{{post}}"', post: post.name.trim() })
                : t("earningsInsights.againstUsual", { defaultValue: "Against your usual day" })
              : stale
                ? t("earningsInsights.noPostSince", { defaultValue: "No new post since {{day}}", day: dayText(stale, { weekday: "long", day: "numeric", month: "short" }) })
                : t("earningsInsights.lastDays", { defaultValue: "The last 3 days against your usual" })}
            end={<Text style={[styles.pct, { color: changeInk(up) }]}>{up ? "▲" : "▼"} {Math.abs(s.pct) > 999 ? "999+" : Math.abs(s.pct)}%</Text>}
          />
        );
      }) : <Text style={[styles.empty, { paddingBottom: 10 }, rtl && RTL_ALIGN]}>{t("earningsInsights.calm", { defaultValue: "No spikes or dips this week." })}</Text>}
      <Row
        first={false}
        lead={null}
        title={<Text style={[styles.title, rtl && RTL_ALIGN]}>{tellMe}</Text>}
        body={t("earningsInsights.tellMeSub", { defaultValue: "One alert a day at most" })}
        end={<CustomSwitch value={alerts.on} disabled={save.isPending} onValueChange={(on) => save.mutate(on)} accessibilityLabel={tellMe} />}
      />
    </PageSection>
  );
}

/** "Tips: 14 · Comments: 9": the two things they did most. */
function whatTheyDid(t: TFunction, p: InsightsPerson): string {
  const all: Array<[string, number]> = [
    [t("earningsInsights.tips", { defaultValue: "Tips" }), p.tips],
    [t("earningsInsights.fractions", { defaultValue: "Fractions" }), p.fractions],
    [t("earningsInsights.unlocks", { defaultValue: "Unlocks" }), p.unlocks],
    [t("earningsInsights.reposts", { defaultValue: "Reposts" }), p.reposts],
    [t("earningsInsights.comments", { defaultValue: "Comments" }), p.comments],
    [t("earningsInsights.likes", { defaultValue: "Likes" }), p.likes],
  ];
  return all.filter(([, n]) => n > 0).slice(0, 2).map(([label, n]) => `${label}: ${formatCount(n)}`).join(" · ");
}

function People({ people }: { people: InsightsPerson[] }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const navigation = useNavigation<any>();
  const { showUserProfile } = useUserProfileSheet();
  return (
    <PageSection
      title={t("earningsInsights.people", { defaultValue: "Your top people" })}
      action={<Text style={styles.sub}>{t("earningsInsights.peopleSub", { defaultValue: "Last 30 days" })}</Text>}
    >
      {!people.length ? <Text style={[styles.empty, rtl && RTL_ALIGN]}>{t("earningsInsights.peopleEmpty", { defaultValue: "People who tip, comment and repost show up here." })}</Text> : people.map((p, i) => {
        const name = personName(p);
        const username = personUsername(p) || undefined;
        const open = () => showUserProfile(username || p.address);
        return (
          <Row
            key={p.address}
            first={i === 0}
            lead={<Avatar uri={getAvatarUrl(p.avatarImageUrl)} name={name} size={40} onPress={open} />}
            title={(
              <Pressable onPress={open} onLongPress={() => holdPerson({ ...p, username }, open)} accessibilityRole="link">
                <Text style={[styles.title, rtl && RTL_ALIGN]} numberOfLines={1}>{name}</Text>
              </Pressable>
            )}
            body={whatTheyDid(t, p)}
            end={(
              <View style={[styles.end, rtl && styles.reverse]}>
                {!IS_APP_STORE_BUILD && p.earned > 0 ? <Text style={styles.earned}>+{p.earned.toLocaleString(appLocale() || "en", { maximumFractionDigits: 2 })}</Text> : null}
                <KitButton
                  variant="quiet"
                  label={t("earningsInsights.thank", { defaultValue: "Thank" })}
                  onPress={() => navigation.navigate(ScreenNames.Chat, { targetAddress: p.address, title: name, targetUser: { address: p.address, username, displayName: p.displayName || undefined, avatarImageUrl: p.avatarImageUrl || undefined }, focusComposer: true })}
                />
              </View>
            )}
          />
        );
      })}
    </PageSection>
  );
}

export function InsightsTab({ tz }: { tz: string }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const user = useUser();
  const queryKey = ["earnings-insights", (user?.walletAddress || user?.address)?.toLowerCase() ?? null, tz] as const;
  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey,
    queryFn: () => getEarningsInsights(tz),
    staleTime: 5 * 60_000,
  });
  if (isLoading) return <View style={styles.center}><DeHubLoader size={56} /></View>;
  if (!data) {
    return (
      <PageEmpty
        icon="stats"
        title={t("earningsInsights.loadFailed", { defaultValue: "Couldn't load your insights" })}
        action={<KitButton label={t("common.retry", { defaultValue: "Retry" })} onPress={() => void refetch()} />}
      />
    );
  }
  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingTop: 4 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={theme.colors.accent} />}
      >
        <Works works={data.works} />
        <BestTime slots={data.slots} />
        <Alerts alerts={data.alerts} tz={tz} queryKey={queryKey} />
        <People people={data.people} />
      </ScrollView>
      <DeHubRefreshMark refreshing={isRefetching} />
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 48 },
  reverse: { flexDirection: "row-reverse" },
  main: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: INK, fontSize: 14, fontWeight: "600", lineHeight: 19 },
  sub: { color: MUTED, fontSize: 12, lineHeight: 16 },
  empty: { color: MUTED, fontSize: 13, lineHeight: 18 },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.1)" },
  lead: { width: 40, height: 40, borderRadius: 8, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.05)" },
  kind: { flexDirection: "row", alignItems: "center", gap: 12 },
  kindName: { width: 76, color: INK, fontSize: 13, fontWeight: "600" },
  track: { flex: 1, height: 10, borderRadius: 3, overflow: "hidden", flexDirection: "row", backgroundColor: "rgba(255,255,255,0.05)" },
  fill: { height: 10, borderRadius: 3, backgroundColor: INK },
  times: { width: 44, color: INK, fontSize: 13, fontWeight: "700", textAlign: "right", fontVariant: ["tabular-nums"] },
  week: { flexDirection: "row", alignItems: "center", gap: 4 },
  day: { width: 40 },
  slot: { flex: 1, height: 20 },
  slotFill: { ...StyleSheet.absoluteFillObject, borderRadius: 4, backgroundColor: INK },
  best: { position: "absolute", left: -3, right: -3, top: -3, bottom: -3, borderRadius: 7, borderWidth: 2, borderColor: INK },
  hour: { flex: 1, color: MUTED, fontSize: 11, lineHeight: 15 },
  pct: { fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  end: { flexDirection: "row", alignItems: "center", gap: 12 },
  earned: { color: INK, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
});
