/**
 * Who tipped you, from /api/earnings/supporters: the top tipper and the latest
 * tips on Earnings > Overview, and the Supporters tab, a wall of faces that are
 * bigger the more they tipped. Somebody who tips without their name shows as
 * "Someone". Web has the same in src/components/app/earnings/Supporters.tsx.
 *
 * On iPhone both open from MyWeekScreen and show how many tips, never tokens.
 */
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Avatar from "../common/Avatar";
import { DeHubLoader } from "../DeHubLoader";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import { KitButton, PageEmpty, PageSection, PageTabs } from "../page/PageKit";
import { useUser } from "../../context/AuthContext";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { IS_APP_STORE_BUILD } from "../../config/storefront";
import { avatarRadius } from "../../libs/avatar-shape";
import { appLocale, formatShortAgo } from "../../libs/date.util";
import { faceSize, wallOrder } from "../../libs/earnings-insights";
import { formatCount } from "../../libs/format-count";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { getAvatarUrl } from "../../libs/misc";
import { personName, personUsername, someone } from "../../libs/person-name";
import { RTL_ALIGN, useRtlRows } from "../../libs/rtl-rows";
import { ScreenNames } from "../../navigation/ScreenNames";
import { getSupporters, type SupportersRange, type TipPerson, type Tipper } from "../../services/earnings.service";
import { theme } from "../../theme";
import { PostPicture } from "./EarningsHighlights";

const MUTED = "#A1A1AA";
const INK = "#FFFFFF";
const GOLD = "#e7b94a";
const SHOW_AMOUNTS = !IS_APP_STORE_BUILD;

const nameOf = (p: TipPerson | null) => (p ? personName(p) : someone());
const amountText = (n: number) => n.toLocaleString(appLocale() || "en", { maximumFractionDigits: 2 });

function useSupporters(days: SupportersRange) {
  const user = useUser();
  return useQuery({
    queryKey: ["earnings-supporters", (user?.walletAddress || user?.address)?.toLowerCase() ?? null, days],
    queryFn: () => getSupporters(days),
    staleTime: 60_000,
  });
}

function useOpenPerson() {
  const { showUserProfile } = useUserProfileSheet();
  return (p: TipPerson | null) => (p ? () => showUserProfile(personUsername(p) || p.address) : undefined);
}

function Face({ person, size, onPress }: { person: TipPerson | null; size: number; onPress?: () => void }) {
  if (person) return <Avatar uri={getAvatarUrl(person.avatarImageUrl)} name={nameOf(person)} size={size} onPress={onPress} />;
  return (
    <View style={[styles.nameless, { width: size, height: size, borderRadius: avatarRadius(size) }]}>
      <Text style={{ color: INK, fontSize: size * 0.4, lineHeight: size * 0.52, fontWeight: "700" }}>?</Text>
    </View>
  );
}

/** The gold frame and tag of whoever tipped most. */
function TopFace({ person, size, onPress }: { person: TipPerson | null; size: number; onPress?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ alignItems: "center" }}>
      <View style={{ padding: 3, borderRadius: avatarRadius(size + 6), backgroundColor: GOLD }}>
        <View style={[styles.under, { borderRadius: avatarRadius(size) }]}><Face person={person} size={size} onPress={onPress} /></View>
      </View>
      <KeepDarkScope>
        <View style={styles.tag}><Text style={styles.tagText}>{t("supporters.top", { defaultValue: "Top" })}</Text></View>
      </KeepDarkScope>
    </View>
  );
}

function Thank({ person }: { person: TipPerson | null }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  if (!person) return null;
  const username = personUsername(person) || undefined;
  return (
    <KitButton
      variant="quiet"
      label={t("earningsInsights.thank", { defaultValue: "Thank" })}
      onPress={() => navigation.navigate(ScreenNames.Chat, { targetAddress: person.address, title: nameOf(person), targetUser: { address: person.address, username, displayName: person.displayName || undefined, avatarImageUrl: person.avatarImageUrl || undefined }, focusComposer: true })}
    />
  );
}

function Row({ lead, title, body, amount, first, onPress }: { lead: React.ReactNode; title: string; body: string; amount: number; first: boolean; onPress?: () => void }) {
  const rtl = useRtlRows();
  return (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? "button" : undefined} style={({ pressed }) => [styles.row, !first && styles.line, rtl && styles.reverse, pressed && { opacity: 0.85 }]}>
      {lead}
      <View style={styles.main}>
        <Text style={[styles.title, rtl && RTL_ALIGN]} numberOfLines={1}>{title}</Text>
        <Text style={[styles.sub, rtl && RTL_ALIGN]} numberOfLines={1}>{body}</Text>
      </View>
      {SHOW_AMOUNTS ? <Text style={styles.value}>+{amountText(amount)}</Text> : null}
    </Pressable>
  );
}

/** Overview: who tipped most in 30 days, and the five newest tips with their posts. Nothing until somebody tips. */
export function TippersOverview({ onAll }: { onAll: () => void }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const openPerson = useOpenPerson();
  const { data } = useSupporters("30");
  const top = data?.people[0];
  if (!top) return null;
  return (
    <>
      <PageSection>
        <View style={[styles.card, rtl && styles.reverse]}>
          <TopFace person={top.person} size={52} onPress={openPerson(top.person)} />
          <View style={styles.main}>
            <Text style={[styles.sub, rtl && RTL_ALIGN]}>{t("supporters.topTipper", { defaultValue: "Your top tipper, last 30 days" })}</Text>
            <Text style={[styles.topName, rtl && RTL_ALIGN]} numberOfLines={1}>{nameOf(top.person)}</Text>
            <Text style={[styles.sub, rtl && RTL_ALIGN]}>
              {SHOW_AMOUNTS
                ? t("supporters.tally", { defaultValue: "Tips: {{n}} · {{amount}} tokens", n: formatCount(top.tips), amount: amountText(top.amount) })
                : t("supporters.tips", { defaultValue: "Tips: {{n}}", n: formatCount(top.tips) })}
            </Text>
          </View>
          <Thank person={top.person} />
        </View>
      </PageSection>
      <PageSection
        title={t("supporters.latest", { defaultValue: "Latest tips" })}
        action={<Pressable onPress={onAll} hitSlop={14} accessibilityRole="button"><Text style={styles.all}>{t("supporters.seeAll", { defaultValue: "See all" })}</Text></Pressable>}
      >
        {data.latest.map((tip, i) => (
          <Row
            key={tip.id}
            first={i === 0}
            lead={(
              <View>
                <Face person={tip.person} size={40} />
                {tip.post ? <View style={styles.badge}><PostPicture post={tip.post} /></View> : null}
              </View>
            )}
            title={nameOf(tip.person)}
            body={tip.post?.name ? t("supporters.onPost", { defaultValue: 'On "{{post}}" · {{when}}', post: tip.post.name, when: formatShortAgo(tip.at) }) : formatShortAgo(tip.at)}
            amount={tip.amount}
            onPress={openPerson(tip.person)}
          />
        ))}
      </PageSection>
    </>
  );
}

function TheirTips({ who, top }: { who: Tipper; top: boolean }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const navigation = useNavigation<any>();
  const openPerson = useOpenPerson();
  const facts = [
    top ? t("supporters.topSupporter", { defaultValue: "Top supporter" }) : null,
    who.person ? null : t("supporters.nameless", { defaultValue: "Prefers not to be named" }),
    t("supporters.tips", { defaultValue: "Tips: {{n}}", n: formatCount(who.tips) }),
  ].filter(Boolean).join(" · ");
  return (
    <PageSection>
      <View style={[styles.head, rtl && styles.reverse]}>
        <Face person={who.person} size={44} onPress={openPerson(who.person)} />
        <View style={styles.main}>
          <Text style={[styles.topName, rtl && RTL_ALIGN]} numberOfLines={1}>{nameOf(who.person)}</Text>
          <Text style={[styles.sub, rtl && RTL_ALIGN]}>{facts}</Text>
        </View>
        {SHOW_AMOUNTS ? <Text style={styles.total}>{amountText(who.amount)}</Text> : null}
      </View>
      {who.recent.map((tip, i) => {
        const post = tip.post;
        return (
          <Row
            key={tip.id}
            first={i === 0}
            lead={post ? <View style={styles.lead}><PostPicture post={post} /></View> : <Face person={who.person} size={40} />}
            title={post ? post.name || t("fractions.postNumber", { defaultValue: "Post #{{id}}", id: post.tokenId }) : t("supporters.tip", { defaultValue: "Tip" })}
            body={formatShortAgo(tip.at)}
            amount={tip.amount}
            onPress={post && !post.deleted ? () => navigation.navigate(ScreenNames.FeedDetail, { postId: String(post.tokenId) }) : undefined}
          />
        );
      })}
      {who.person ? <View style={[styles.thank, rtl && { alignItems: "flex-end" }]}><Thank person={who.person} /></View> : null}
    </PageSection>
  );
}

export function SupportersTab() {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const insets = useSafeAreaInsets();
  const [days, setDays] = useState<SupportersRange>("30");
  const [picked, setPicked] = useState<string | null>(null);
  const { data, isLoading, refetch, isRefetching } = useSupporters(days);
  const people = data?.people ?? [];
  const who = people.find((p) => p.id === picked) ?? people[0];
  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, paddingTop: 4 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={theme.colors.accent} />}
      >
        <PageSection
          title={t("supporters.tab", { defaultValue: "Supporters" })}
          action={data && data.total > 0 ? <Text style={styles.sub}>{t("supporters.people", { defaultValue: "People: {{n}}", n: formatCount(data.total) })}</Text> : undefined}
        >
          <PageTabs
            size="sm"
            value={days}
            onChange={setDays}
            tabs={[
              { id: "7" as const, label: t("earnings.last7", { defaultValue: "7 days" }) },
              { id: "30" as const, label: t("earnings.last30", { defaultValue: "30 days" }) },
              { id: "all" as const, label: t("earnings.allTime", { defaultValue: "All time" }) },
            ]}
            style={{ paddingHorizontal: 0 }}
          />
          {isLoading ? <View style={styles.center}><DeHubLoader size={56} /></View> : !data ? (
            <PageEmpty
              icon="stats"
              title={t("supporters.loadFailed", { defaultValue: "Couldn't load your supporters" })}
              action={<KitButton label={t("common.retry", { defaultValue: "Retry" })} onPress={() => void refetch()} />}
            />
          ) : !people.length ? (
            <Text style={[styles.empty, rtl && RTL_ALIGN]}>{t("supporters.empty", { defaultValue: "Nobody tipped in this time. People who tip you show up here." })}</Text>
          ) : (
            <>
              <View style={styles.wall}>
                {wallOrder(people).map((p) => {
                  const size = faceSize(p.amount, people[0].amount);
                  const on = p.id === who?.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setPicked(p.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={nameOf(p.person)}
                      style={({ pressed }) => [styles.face, { opacity: on ? 1 : pressed ? 0.6 : 0.7 }]}
                    >
                      {p === people[0] ? <TopFace person={p.person} size={size} /> : <Face person={p.person} size={size} />}
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.sub, { textAlign: "center" }]}>{t("supporters.hint", { defaultValue: "A bigger picture means more tips. Tap one to see theirs." })}</Text>
            </>
          )}
        </PageSection>
        {who ? <TheirTips who={who} top={who === people[0]} /> : null}
        <Text style={[styles.sub, styles.foot, rtl && RTL_ALIGN]}>{t("supporters.onlyYou", { defaultValue: "Only you can see this page." })}</Text>
      </ScrollView>
      <DeHubRefreshMark refreshing={isRefetching} />
    </>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 48 },
  reverse: { flexDirection: "row-reverse" },
  main: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: INK, fontSize: 14, fontWeight: "600", lineHeight: 19 },
  topName: { color: INK, fontSize: 17, fontWeight: "700", lineHeight: 23 },
  sub: { color: MUTED, fontSize: 12, lineHeight: 16 },
  all: { color: INK, fontSize: 13, fontWeight: "600", lineHeight: 18 },
  empty: { color: MUTED, fontSize: 13, lineHeight: 18, paddingTop: 16 },
  value: { color: INK, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  total: { color: INK, fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  card: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: "rgba(231,185,74,0.45)", backgroundColor: "rgba(231,185,74,0.13)" },
  under: { overflow: "hidden", backgroundColor: "#0B0B0D" },
  tag: { position: "absolute", bottom: -8, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: GOLD },
  tagText: { color: "#17120a", fontSize: 11, lineHeight: 15, fontWeight: "700" },
  nameless: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.4)", backgroundColor: "rgba(255,255,255,0.05)" },
  badge: { position: "absolute", right: -6, bottom: -4, width: 20, height: 20, borderRadius: 5, overflow: "hidden", backgroundColor: "#18181B" },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.1)" },
  lead: { width: 40, height: 40, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.05)" },
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 4 },
  thank: { marginTop: 10, alignItems: "flex-start" },
  wall: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 14, paddingTop: 20, paddingBottom: 14, maxWidth: 440, alignSelf: "center" },
  face: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  foot: { paddingHorizontal: 16, paddingTop: 8 },
});
