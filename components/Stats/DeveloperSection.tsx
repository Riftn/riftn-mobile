/**
 * Stats > Developer ecosystem: what the community asked for and got built,
 * who had the ideas, what is answering right now and the latest release.
 * Same as web's DeveloperEcosystem.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import { TrendChart } from "../charts/TrendChart";
import { KitButton, PageSection, useKitColors } from "../page/PageKit";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { appLocale } from "../../libs/date.util";
import { checkService, releaseNote, shippedPerDay, topMakers, windowStart, type ServiceCheck, type ShipRow } from "../../libs/dev-ecosystem";
import { formatCount } from "../../libs/format-count";
import { storedAvatarSources } from "../../libs/misc";
import { personHandle, someone } from "../../libs/person-name";
import { TEAM_ACCOUNTS } from "../../libs/top-builders";
import { ScreenNames } from "../../navigation/ScreenNames";
import { supabase } from "../../services/supabase";
import { getAccountSummaries, type AccountSummary } from "../../services/user.service";

const PAGE = 1000;
const LISTED = 5;
const SHIPPED = ["shipped", "completed"];
const SERVICES = [
  { id: "site", address: "riftn.com", url: "https://riftn.com/version.json" },
  { id: "api", address: "api.dehub.io", url: "https://api.dehub.io/api/health" },
  { id: "mcp", address: "riftn.com/mcp", url: "https://riftn.com/mcp" },
] as const;

interface Person { wallet: string; username: string | null; avatar: string | null }
interface AskedFor { title: string; author_wallet_address: string | null; author_username: string | null; author_avatar: string | null }

async function shippedSince(since: Date): Promise<ShipRow[]> {
  const rows: ShipRow[] = [];
  for (;;) {
    const { data, error } = await supabase.from("feature_request_ship_dates")
      .select("shipped_at,feature_requests!inner(author_wallet_address,status)")
      .in("feature_requests.status", SHIPPED)
      .gte("shipped_at", since.toISOString())
      .order("shipped_at").order("request_id")
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as { shipped_at: string; feature_requests: Pick<AskedFor, "author_wallet_address"> }[];
    rows.push(...page.map((row) => ({ shipped_at: row.shipped_at, wallet: row.feature_requests.author_wallet_address })));
    if (page.length < PAGE) return rows;
  }
}

async function fetchShipped() {
  const now = Date.now();
  const [rows, total, latest] = await Promise.all([
    shippedSince(windowStart(now)),
    supabase.from("feature_requests").select("id", { count: "exact", head: true }).in("status", SHIPPED),
    supabase.from("feature_request_ship_dates")
      .select("request_id,feature_requests!inner(title,author_wallet_address,author_username,author_avatar,status)")
      .in("feature_requests.status", SHIPPED)
      .order("shipped_at", { ascending: false }).order("request_id")
      .limit(LISTED),
  ]);
  if (total.error) throw total.error;
  if (latest.error) throw latest.error;
  const recent = (latest.data ?? []) as unknown as { request_id: string; feature_requests: AskedFor }[];
  const makers = topMakers(rows, TEAM_ACCOUNTS, LISTED);
  const wallets = [...makers.map((maker) => maker.wallet), ...recent.map((row) => row.feature_requests.author_wallet_address ?? "")].filter(Boolean);
  const accounts = await getAccountSummaries(wallets).catch(() => [] as AccountSummary[]);
  const byWallet = new Map(accounts.map((account) => [account.address.toLowerCase(), account] as const));
  // Today's handle and picture; what the request stored is only a stand-in.
  const person = (wallet: string, username: string | null = null, avatar: string | null = null): Person => {
    const account = byWallet.get(wallet.toLowerCase());
    return { wallet, username: account?.username ?? username, avatar: account?.avatarImageUrl ?? avatar };
  };
  return {
    total: total.count ?? 0,
    lastMonth: rows.length,
    days: shippedPerDay(rows, now),
    makers: makers.map((maker) => ({ ...person(maker.wallet), shipped: maker.shipped })),
    recent: recent.map(({ request_id, feature_requests: r }) => ({ id: request_id, title: r.title, by: person(r.author_wallet_address ?? "", r.author_username, r.author_avatar) })),
  };
}

async function fetchRelease() {
  const release = await fetch("https://riftn.com/version.json", { cache: "no-store" }).then((response) => (response.ok ? response.json() : null)).catch(() => null) as { note?: string; revision?: string } | null;
  return release?.note ? { note: releaseNote(release.note), revision: release.revision?.slice(0, 7) ?? "" } : null;
}

export default function DeveloperSection({ children }: { children?: React.ReactNode }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { showUserProfile } = useUserProfileSheet();
  const shipped = useQuery({ queryKey: ["dev-ecosystem", "shipped"], queryFn: fetchShipped, staleTime: 60_000, refetchInterval: 5 * 60_000 }).data;
  const status = useQuery({
    queryKey: ["dev-ecosystem", "status"],
    queryFn: () => Promise.all(SERVICES.map((service) => checkService(service.url))),
    staleTime: 30_000,
    refetchInterval: 60_000,
  }).data;
  const release = useQuery({ queryKey: ["dev-ecosystem", "release"], queryFn: fetchRelease, staleTime: 60_000, refetchInterval: 5 * 60_000 }).data;
  const day = (at: number, weekday?: "short") => new Date(at).toLocaleDateString(appLocale(), { weekday, day: "numeric", month: "short" });

  return (
    <>
      <PageSection title={t("stats.dev.shippedTitle")}>
        <Text style={styles.big}>{shipped ? formatCount(shipped.total) : " "}</Text>
        <Text style={styles.sub}>{shipped ? t("stats.dev.shippedLast30", { n: formatCount(shipped.lastMonth) }) : " "}</Text>
        <View style={styles.chart}>
          {shipped ? (
            <TrendChart kind="bars" label={t("stats.dev.shippedChart")} parts={[t("stats.dev.shippedChart")]}
              points={shipped.days.map((entry) => ({ tick: day(entry.day), title: day(entry.day, "short"), values: [entry.shipped] }))} />
          ) : null}
        </View>
      </PageSection>

      {shipped?.recent.length ? (
        <PageSection title={t("stats.dev.justShipped")}>
          {shipped.recent.map((item, i) => (
            <Row key={item.id} first={i === 0} person={item.by} title={item.title}
              detail={t("stats.dev.askedBy", { name: personHandle(item.by, someone()) })}
              onPress={() => navigation.navigate(ScreenNames.FeatureRequests, { requestId: item.id })} />
          ))}
          <View style={styles.button}>
            <KitButton variant="quiet" label={t("stats.dev.openBuild")} onPress={() => navigation.navigate(ScreenNames.FeatureRequests)} />
          </View>
        </PageSection>
      ) : null}

      {shipped?.makers.length ? (
        <PageSection title={t("stats.dev.makers")}>
          <Text style={[styles.sub, styles.hint]}>{t("stats.dev.makersHint")}</Text>
          {shipped.makers.map((maker, i) => (
            <Row key={maker.wallet} first={i === 0} person={maker} title={personHandle(maker, someone())} end={formatCount(maker.shipped)}
              onPress={() => showUserProfile(maker.wallet)} />
          ))}
        </PageSection>
      ) : null}

      <PageSection title={t(!status ? "stats.dev.statusChecking" : status.every((check) => check.ok) ? "stats.dev.statusOk" : "stats.dev.statusBad")}>
        {SERVICES.map((service, i) => <Service key={service.id} first={i === 0} name={t(`stats.dev.${service.id}`)} address={service.address} check={status?.[i]} />)}
      </PageSection>

      {children}

      {release ? (
        <PageSection title={t("stats.dev.latestRelease")} action={<Text style={styles.sub}>{release.revision}</Text>}>
          <Text style={styles.title}>{release.note}</Text>
        </PageSection>
      ) : null}
    </>
  );
}

function useDivider(first: boolean) {
  const { hairline } = useKitColors();
  return first ? null : { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: hairline };
}

function Row({ person, title, detail, end, first, onPress }: { person: Person; title: string; detail?: string; end?: string; first: boolean; onPress: () => void }) {
  const divider = useDivider(first);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={[title, detail, end].filter(Boolean).join(", ")} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <View style={[styles.row, divider]}>
        <Avatar {...storedAvatarSources(person.avatar, person.wallet, 32)} size={32} name={personHandle(person, someone()).replace("@", "")} />
        <View style={styles.words}>
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          {detail ? <Text style={styles.sub} numberOfLines={1}>{detail}</Text> : null}
        </View>
        {end ? <Text style={styles.end}>{end}</Text> : null}
      </View>
    </Pressable>
  );
}

function Service({ name, address, check, first }: { name: string; address: string; check?: ServiceCheck; first: boolean }) {
  const { t } = useTranslation();
  const divider = useDivider(first);
  return (
    <View style={[styles.row, divider]}>
      <View style={[styles.dot, { backgroundColor: !check ? "#8B8D90" : check.ok ? "#22C55E" : "#EF4444" }]} />
      <View style={styles.words}>
        <Text style={styles.title}>{name}</Text>
        <Text style={styles.sub}>{address}</Text>
      </View>
      <Text style={styles.sub}>{!check ? t("stats.dev.checking") : check.ok ? t("stats.dev.working", { ms: check.ms }) : t("stats.dev.down")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  big: { color: "#FFFFFF", fontSize: 28, fontWeight: "700", fontVariant: ["tabular-nums"] },
  sub: { color: "#A1A1AA", fontSize: 12, lineHeight: 17 },
  hint: { marginTop: -8, marginBottom: 4 },
  // The chart's own height, so nothing below moves when it arrives.
  chart: { minHeight: 144, marginTop: 12 },
  button: { marginTop: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  words: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: "#F4F4F5", fontSize: 14, fontWeight: "600", lineHeight: 19 },
  end: { color: "#FFFFFF", fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
