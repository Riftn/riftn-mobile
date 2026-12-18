/**
 * riftn.com/jackpot: the Christmas Jackpot. Everyone pays the same entry, one
 * person drawn at midnight on Christmas Day (CET) takes the whole pot. Same as
 * web src/pages/app/JackpotPage.tsx: countdown, a tree where every player is
 * an ornament, one-tap entry, the live draw and the provably fair check.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Defs, Polygon, Rect, Stop, LinearGradient as SvgGradient } from "react-native-svg";
import ScreenHeader from "../components/ScreenHeader";
import Icon from "../components/ui/Icon";
import Avatar from "../components/common/Avatar";
import { DhbCoin } from "../components/common/DhbCoin";
import { KeepDarkScope } from "../libs/jsx/tone";
import { KitButton, PageSection } from "../components/page/PageKit";
import { useAuthActions, useUser } from "../context/AuthContext";
import { IS_APP_STORE_BUILD } from "../config/storefront";
import { WEBSITE_LINK } from "../config/links";
import { ScreenNames } from "../navigation/ScreenNames";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { formatCount } from "../libs/format-count";
import { storedAvatarSources } from "../libs/misc";
import { personName } from "../libs/person-name";
import { shareWithRef } from "../libs/shareRef";
import { toastError, toastSuccess } from "../libs/toast";
import { tokensWord } from "../libs/token-label";
import {
  formatChance,
  formatTokens,
  useEnterJackpot,
  useJackpotPeople,
  useJackpotProof,
  useJackpotStatus,
  verifyJackpotProof,
  type JackpotPerson,
} from "../libs/jackpot";

const PAGE_URL = `${WEBSITE_LINK}/jackpot`;
const GOLD = "#F5C86B";
const RED = "#E0565B";
const GREEN = "#3FAF6E";
const MUTED = "rgba(255,255,255,0.72)";
const TREE_W = 320;
const TREE_H = 380;
const ORNAMENT = 26;

function useCountdown(drawAt: string | undefined, offset: number) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(id);
  }, [offset]);
  const left = Math.max(0, (drawAt ? new Date(drawAt).getTime() : 0) - now);
  const s = Math.floor(left / 1000);
  return { left, days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

/** Ornament spots on the tree, row by row from the top, widening down the tree. */
function ornamentSpots(count: number) {
  const spots: { x: number; y: number }[] = [];
  const top = 78;
  const bottom = TREE_H - 72;
  const rows = 9;
  for (let r = 0; r < rows && spots.length < count; r++) {
    const y = top + ((bottom - top) * r) / (rows - 1);
    const half = 18 + ((TREE_W / 2 - 34) * (r + 1)) / rows;
    const per = Math.max(1, Math.floor((half * 2) / (ORNAMENT + 4)));
    for (let i = 0; i < per && spots.length < count; i++) {
      const x = TREE_W / 2 - half + (per === 1 ? half : (half * 2 * i) / (per - 1));
      spots.push({ x, y });
    }
  }
  return spots;
}

const RING = [RED, GOLD, GREEN, "#FFFFFF"];

function Ornament({ person, i, mine }: { person: JackpotPerson; i: number; mine: boolean }) {
  const name = personName(person);
  return (
    <View
      style={[
        styles.ornament,
        { borderColor: mine ? GOLD : RING[i % RING.length], borderWidth: mine ? 3 : 2 },
      ]}
    >
      <Avatar {...storedAvatarSources(person.avatar, person.address, ORNAMENT)} size={ORNAMENT - 4} radius={(ORNAMENT - 4) / 2} name={name.replace("@", "")} />
    </View>
  );
}

function JackpotTree({ people, me, emptyText, total }: { people: JackpotPerson[]; me?: string; emptyText: string; total: number }) {
  const spots = useMemo(() => ornamentSpots(people.length), [people.length]);
  const shown = spots.length;
  return (
    <View style={styles.treeBox}>
      <View style={{ width: TREE_W, height: TREE_H }}>
        <Svg width={TREE_W} height={TREE_H}>
          <Defs>
            <SvgGradient id="g" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#2F8A55" />
              <Stop offset="1" stopColor="#17482E" />
            </SvgGradient>
          </Defs>
          <Polygon points={`${TREE_W / 2},40 ${TREE_W - 14},${TREE_H - 52} 14,${TREE_H - 52}`} fill="url(#g)" />
          <Rect x={TREE_W / 2 - 14} y={TREE_H - 52} width={28} height={34} rx={4} fill="#6B4226" />
          <Circle cx={TREE_W / 2} cy={34} r={14} fill={GOLD} />
        </Svg>
        {people.slice(0, shown).map((p, i) => (
          <View key={p.address} style={{ position: "absolute", left: spots[i].x - ORNAMENT / 2, top: spots[i].y - ORNAMENT / 2 }}>
            <Ornament person={p} i={i} mine={!!me && p.address.toLowerCase() === me} />
          </View>
        ))}
        {!people.length ? <Text style={styles.treeEmpty}>{emptyText}</Text> : null}
      </View>
      {total > shown ? <Text style={styles.treeMore}>+{formatCount(total - shown)}</Text> : null}
    </View>
  );
}

/** While the list is locked, names roll; once drawn it settles on the winner. */
function DrawReel({ names, winner }: { names: string[]; winner?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (winner || names.length < 2) return;
    const id = setInterval(() => setI((n) => n + 1), 90);
    return () => clearInterval(id);
  }, [winner, names.length]);
  const label = winner ?? names[i % Math.max(1, names.length)] ?? "";
  return <Text numberOfLines={1} style={styles.reel}>{label}</Text>;
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.stat}>
      <Text numberOfLines={1} style={styles.statValue}>{children}</Text>
      <Text numberOfLines={1} style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function ProofRow({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text className="text-theme-neutrals-400" style={{ fontSize: 12 }}>{label}</Text>
      <Text selectable className="text-theme-neutrals-100" style={styles.mono}>{value == null || value === "" ? "-" : String(value)}</Text>
    </View>
  );
}

export default function JackpotScreen() {
  const { t, i18n } = useTranslation();
  const tx = (key: string, opts?: Record<string, unknown>) => t(`jackpotPage.${key}`, opts ?? {}) as string;
  const lang = i18n.language;
  const navigation = useNavigation<any>();
  const user = useUser();
  const { requireAuth } = useAuthActions();
  const me = user?.address?.toLowerCase();
  const status = useJackpotStatus(!!user);
  const data = status.data;
  const [q, setQ] = useState("");
  const [shownCount, setShownCount] = useState(20);
  const people = useJackpotPeople(q.trim());
  const allPeople = useJackpotPeople("");
  const drawn = data?.status === "drawn" || data?.status === "paid";
  const proof = useJackpotProof(!!data, data?.status);
  const [verify, setVerify] = useState<"idle" | "busy" | "ok" | "bad">("idle");
  const [confirming, setConfirming] = useState(false);
  const enter = useEnterJackpot();
  const clock = useCountdown(data?.drawAt, data?.offset ?? 0);
  const scrollRef = useRef<ScrollView>(null);

  const entryText = formatTokens(data?.entry ?? "1000", lang);
  const balance = Number(data?.you?.balance ?? 0);
  const enough = balance >= Number(data?.entry ?? 1000);
  const open = data?.status === "open" && clock.left > 0;
  const drawDate = data
    ? new Date(data.drawAt).toLocaleString(lang, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
    : "";

  const share = () =>
    void shareWithRef({ url: PAGE_URL, message: `${tx("shareText")} ${PAGE_URL}` }).catch(() => undefined);

  const doEnter = () => {
    enter.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        toastSuccess(tx("entered"));
      },
      onError: (err: any) => {
        const code = err?.code;
        if (code === "INSUFFICIENT") toastError(tx("notEnough", { amount: `${entryText} ${tokensWord()}` }));
        else if (code === "CLOSED") toastError(tx("closed"));
        else if (code === "KIDS") toastError(tx("kids"));
        else if (code === "NOT_ELIGIBLE") toastError(tx("notEligible"));
        else toastError(err?.message || tx("enterFailed"));
      },
    });
  };

  const cta = () => {
    if (!data) return null;
    if (data.you?.entered) {
      return (
        <View style={styles.inCard}>
          <Text style={[styles.inTitle, { color: GOLD }]}>{tx("youreIn")}</Text>
          <Text style={styles.body}>{tx("youreInBody")}</Text>
        </View>
      );
    }
    if (!open) return <Text style={styles.bodyStrong}>{tx("closed")}</Text>;
    if (!user) return <KitButton label={tx("signIn")} onPress={() => requireAuth(() => undefined)} />;
    if (data.you?.reason === "KIDS") return <Text style={styles.body}>{tx("kids")}</Text>;
    if (data.you?.reason) return <Text style={styles.body}>{tx("notEligible")}</Text>;
    return <KitButton label={tx("enter")} onPress={() => setConfirming(true)} gradient={["#C8323A", "#E0565B"]} />;
  };

  const winnerName = data?.result ? personName(data.result.winner) : undefined;
  const reelNames = useMemo(() => (allPeople.data?.people ?? []).map((p) => personName(p)), [allPeople.data]);
  const list = people.data?.people ?? [];

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader
        title={tx("title")}
        icon="jackpot"
        rightContent={
          <Pressable onPress={share} hitSlop={10} accessibilityRole="button" accessibilityLabel={tx("share")} style={styles.headerBtn}>
            <Icon name="Share2" size={18} color="#FFFFFF" />
          </Pressable>
        }
      />
      <ScrollView ref={scrollRef} contentContainerStyle={{ paddingBottom: TAB_BAR_CONTENT_INSET + 24 }} keyboardShouldPersistTaps="handled">
        <KeepDarkScope>
          <View style={styles.hero}>
            <LinearGradient colors={["#3A0E14", "#14080B", "#0B1A12"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <View style={styles.rowBetween}>
              <Text style={styles.eyebrow}>{tx("eyebrow").toUpperCase()}</Text>
              {data ? <Text style={styles.small}>{tx("watching", { n: formatCount(Math.max(1, data.watching)) })}</Text> : null}
            </View>
            <Text style={styles.heading}>{tx("heading")}</Text>
            <Text style={styles.body}>{tx("intro")}</Text>

            {!data ? (
              <ActivityIndicator color="#FFFFFF" style={{ marginVertical: 40 }} />
            ) : (
              <>
                <Text style={styles.potLabel}>{tx("potLabel").toUpperCase()}</Text>
                <Text style={styles.pot} accessibilityLabel={`${formatTokens(data.pot, lang)} ${tokensWord()}`}>
                  {formatTokens(data.pot, lang)} <DhbCoin size={34} label="" />
                </Text>
                <View style={styles.stats}>
                  <Stat label={tx("peopleLabel")}>{formatCount(data.participants)}</Stat>
                  <Stat label={tx("entryLabel")}>{entryText} <DhbCoin size={14} label="" /></Stat>
                  <Stat label={tx("chanceLabel")}>{data.you?.chance ? formatChance(data.you.chance) : "-"}</Stat>
                </View>

                {data.status === "open" ? (
                  <>
                    <Text style={[styles.potLabel, { textAlign: "left", marginTop: 16 }]}>{tx("drawIn").toUpperCase()}</Text>
                    <View style={styles.countRow}>
                      {[clock.days, clock.hours, clock.minutes, clock.seconds].map((v, i) => (
                        <View key={i} style={styles.countCell}>
                          <Text style={styles.countNum}>{String(v).padStart(2, "0")}</Text>
                          <Text style={styles.countLabel}>{tx(["days", "hours", "minutes", "seconds"][i]).toUpperCase()}</Text>
                        </View>
                      ))}
                    </View>
                    <Text style={[styles.small, { marginTop: 8 }]}>{tx("drawTime", { date: drawDate })}</Text>
                    <View style={{ marginTop: 14 }}>{cta()}</View>
                  </>
                ) : null}

                {data.status === "locked" || drawn ? (
                  <View style={styles.winnerCard}>
                    <Text style={[styles.inTitle, { color: GOLD, textAlign: "center" }]}>{drawn ? tx("winnerTitle").toUpperCase() : tx("drawing")}</Text>
                    {!drawn ? <Text style={[styles.body, { textAlign: "center" }]}>{tx("drawingBody")}</Text> : null}
                    {drawn && data.result ? (
                      <View style={{ alignItems: "center", marginTop: 12 }}>
                        <View style={styles.winnerRing}>
                          <Avatar {...storedAvatarSources(data.result.winner.avatar, data.result.winner.address, 72)} size={72} radius={36} name={(winnerName ?? "").replace("@", "")} />
                        </View>
                      </View>
                    ) : null}
                    <DrawReel names={reelNames} winner={drawn ? winnerName : undefined} />
                    {drawn && data.result ? (
                      <>
                        {data.result.winner.username ? <Text style={[styles.small, { textAlign: "center" }]}>@{data.result.winner.username}</Text> : null}
                        <Text style={[styles.bodyStrong, { textAlign: "center", marginTop: 6 }]}>
                          {data.you?.won ? tx("youWon", { amount: formatTokens(data.result.prize, lang) }) : tx("theyWon", { amount: formatTokens(data.result.prize, lang) })} <DhbCoin size={15} label="" />
                        </Text>
                        <Text style={[styles.bodyStrong, { textAlign: "center", color: GOLD }]}>{tx("merry")}</Text>
                        <Text style={[styles.small, { textAlign: "center", marginTop: 4 }]}>{data.result.paid ? tx("paidNote") : tx("payingNote")}</Text>
                      </>
                    ) : null}
                  </View>
                ) : null}

                {data.status === "closed" ? <Text style={[styles.bodyStrong, { marginTop: 16 }]}>{tx("noPlayers")}</Text> : null}
                {data.cancelled ? (
                  <View style={styles.inCard}>
                    <Text style={styles.inTitle}>{tx("cancelledTitle")}</Text>
                    <Text style={styles.body}>{data.cancelled.refunded ? tx("cancelledBody") : tx("cancelledPending")}</Text>
                  </View>
                ) : null}
              </>
            )}
          </View>
        </KeepDarkScope>

        {confirming && data ? (
          <PageSection title={tx("confirmTitle")}>
            <Text className="text-theme-neutrals-300" style={styles.sectionBody}>{tx("confirmBody")}</Text>
            <Text className="text-theme-neutrals-100" style={[styles.sectionBody, { fontWeight: "600", marginTop: 10 }]}>
              {tx("yourBalance")}: {formatTokens(balance, lang)} <DhbCoin size={14} label="" />
            </Text>
            {!enough ? (
              <Text className="text-theme-neutrals-100" style={[styles.sectionBody, { marginTop: 6 }]}>{tx("notEnough", { amount: `${entryText} ${tokensWord()}` })}</Text>
            ) : null}
            <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
              <KitButton variant="quiet" label={tx("cancel")} onPress={() => setConfirming(false)} style={{ flex: 1 }} />
              {enough ? (
                <KitButton label={enter.isPending ? tx("entering") : tx("pay")} disabled={enter.isPending} onPress={doEnter} style={{ flex: 1 }} />
              ) : (
                <KitButton label={tx("getTokens")} onPress={() => navigation.navigate(ScreenNames.Dpay, { initialTab: "wallet" })} style={{ flex: 1 }} />
              )}
            </View>
          </PageSection>
        ) : null}

        <PageSection title={tx("treeTitle")}>
          <Text className="text-theme-neutrals-400" style={[styles.sectionBody, { marginBottom: 12 }]}>{tx("treeHintApp")}</Text>
          <KeepDarkScope>
            <JackpotTree people={allPeople.data?.people ?? []} me={me} emptyText={tx("emptyTree")} total={data?.participants ?? 0} />
          </KeepDarkScope>
        </PageSection>

        {data?.recent?.length ? (
          <PageSection title={tx("recentTitle")}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
              {data.recent.map((p) => (
                <View key={p.address} style={{ alignItems: "center", width: 64 }}>
                  <Avatar {...storedAvatarSources(p.avatar, p.address, 48)} size={48} radius={24} name={personName(p).replace("@", "")} />
                  <Text numberOfLines={1} className="text-theme-neutrals-300" style={{ fontSize: 12, marginTop: 6 }}>{personName(p)}</Text>
                </View>
              ))}
            </ScrollView>
          </PageSection>
        ) : null}

        <PageSection title={`${tx("playersTitle")} · ${formatCount(data?.participants ?? 0)}`}>
          <View style={styles.search}>
            <Icon name="Search" size={16} color={MUTED} />
            <TextInput
              value={q}
              onChangeText={(v) => { setQ(v); setShownCount(20); }}
              placeholder={tx("search")}
              placeholderTextColor="rgba(255,255,255,0.5)"
              className="text-theme-neutrals-100"
              style={styles.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
            />
          </View>
          {q && !people.isLoading && !list.length ? <Text className="text-theme-neutrals-400" style={styles.sectionBody}>{tx("noMatch")}</Text> : null}
          {list.slice(0, shownCount).map((p) => (
            <View key={p.address} style={styles.personRow}>
              <Avatar {...storedAvatarSources(p.avatar, p.address, 36)} size={36} radius={18} name={personName(p).replace("@", "")} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} className="text-theme-neutrals-100" style={{ fontSize: 14, fontWeight: "600" }}>{personName(p)}</Text>
                {p.username ? <Text numberOfLines={1} className="text-theme-neutrals-400" style={{ fontSize: 12 }}>@{p.username}</Text> : null}
              </View>
              {p.index != null ? <Text className="text-theme-neutrals-400" style={{ fontSize: 12 }}>#{p.index + 1}</Text> : null}
            </View>
          ))}
          {list.length > shownCount ? (
            <KitButton variant="quiet" label={tx("showMore")} onPress={() => setShownCount((n) => n + 40)} style={{ marginTop: 8 }} />
          ) : null}
        </PageSection>

        <PageSection title={tx("rulesTitle")}>
          {[tx("rule1", { amount: `${entryText} ${tokensWord()}` }), tx("rule2"), tx("rule3"), tx("rule4"), tx("rule5"), tx("rule6"), ...(Platform.OS === "ios" || IS_APP_STORE_BUILD ? [tx("storeNote")] : [])].map((line, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 8, marginBottom: 6 }}>
              <Text style={{ color: GOLD, fontSize: 14 }}>•</Text>
              <Text className="text-theme-neutrals-200" style={[styles.sectionBody, { flex: 1 }]}>{line}</Text>
            </View>
          ))}
        </PageSection>

        <PageSection title={tx("fairTitle")}>
          <Text className="text-theme-neutrals-300" style={[styles.sectionBody, { marginBottom: 12 }]}>{tx("fairBody")}</Text>
          <ProofRow label={tx("drawId")} value={proof.data?.drawId} />
          <ProofRow label={tx("commitment")} value={proof.data?.commitment ?? data?.commitment} />
          <ProofRow label={tx("listHash")} value={proof.data?.participantsHash ?? tx("pending")} />
          <ProofRow label={tx("beacon")} value={proof.data?.drand?.round ?? tx("pending")} />
          <ProofRow label={tx("seed")} value={proof.data?.seed ?? tx("pending")} />
          <ProofRow label={tx("finalHash")} value={proof.data?.finalHash ?? tx("pending")} />
          <ProofRow label={tx("winningIndex")} value={proof.data?.winnerIndex ?? tx("pending")} />
          <ProofRow label={tx("payoutRef")} value={proof.data?.payoutRef ?? tx("pending")} />
          <Text className="text-theme-neutrals-400" style={[styles.mono, { marginBottom: 12 }]}>{tx("method")}</Text>
          {proof.data?.seed ? (
            <KitButton
              variant="quiet"
              label={verify === "busy" ? tx("verifying") : verify === "ok" ? tx("verifyOk") : verify === "bad" ? tx("verifyBad") : tx("verify")}
              disabled={verify === "busy"}
              fit
              onPress={async () => {
                setVerify("busy");
                setVerify((await verifyJackpotProof(proof.data!).catch(() => false)) ? "ok" : "bad");
              }}
            />
          ) : null}
        </PageSection>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  headerBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  hero: { marginHorizontal: 8, marginTop: 4, marginBottom: 10, borderRadius: 16, overflow: "hidden", paddingHorizontal: 16, paddingTop: 18, paddingBottom: 16 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  eyebrow: { color: GOLD, fontSize: 12, fontWeight: "600", letterSpacing: 1.6, flexShrink: 1 },
  small: { color: MUTED, fontSize: 12 },
  heading: { color: "#FFFFFF", fontSize: 26, fontWeight: "700", marginTop: 6 },
  body: { color: MUTED, fontSize: 14, lineHeight: 20, marginTop: 4 },
  bodyStrong: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  potLabel: { color: MUTED, fontSize: 12, fontWeight: "600", letterSpacing: 1, textAlign: "center", marginTop: 18 },
  pot: { color: "#FFFFFF", fontSize: 44, fontWeight: "800", textAlign: "center", marginTop: 2, fontVariant: ["tabular-nums"] },
  stats: { flexDirection: "row", gap: 8, marginTop: 12 },
  stat: { flex: 1, minWidth: 0, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  statValue: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  statLabel: { color: MUTED, fontSize: 12, marginTop: 2 },
  countRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  countCell: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center", backgroundColor: "rgba(255,255,255,0.07)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  countNum: { color: "#FFFFFF", fontSize: 28, fontWeight: "700", fontVariant: ["tabular-nums"] },
  countLabel: { color: MUTED, fontSize: 11, fontWeight: "600", marginTop: 4, letterSpacing: 0.6 },
  inCard: { marginTop: 14, borderRadius: 12, padding: 12, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  inTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  winnerCard: { marginTop: 16, borderRadius: 12, padding: 14, backgroundColor: "rgba(245,200,107,0.08)", borderWidth: 1, borderColor: "rgba(245,200,107,0.4)" },
  winnerRing: { borderRadius: 44, borderWidth: 3, borderColor: GOLD, padding: 3 },
  reel: { color: "#FFFFFF", fontSize: 22, fontWeight: "700", textAlign: "center", marginTop: 10 },
  treeBox: { borderRadius: 12, overflow: "hidden", alignItems: "center", paddingVertical: 8, backgroundColor: "#0C1712" },
  treeEmpty: { position: "absolute", left: 24, right: 24, top: TREE_H / 2 - 10, textAlign: "center", color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  treeMore: { color: MUTED, fontSize: 12, marginBottom: 6 },
  ornament: { width: ORNAMENT, height: ORNAMENT, borderRadius: ORNAMENT / 2, alignItems: "center", justifyContent: "center", backgroundColor: "#0C1712" },
  sectionBody: { fontSize: 14, lineHeight: 20 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 10, paddingHorizontal: 12, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", marginBottom: 8 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  mono: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 12, lineHeight: 17 },
});
