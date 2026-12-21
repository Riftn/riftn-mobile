/**
 * riftn.com/christmasjackpot: the Christmas Jackpot. Everyone pays the same entry, one
 * person drawn at midnight on Christmas Day (CET) takes the whole pot. Same as
 * web src/pages/app/JackpotPage.tsx: countdown, a tree where every player is
 * an ornament, one-tap entry, the live draw and the provably fair check.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Svg, { Circle, Defs, LinearGradient as BrassGradient, Path, RadialGradient, Stop } from "react-native-svg";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { focusPoint, frame, overview, zoomAt, type Viewport, useJackpotTree } from "../libs/useJackpotTree";
import ScreenHeader from "../components/ScreenHeader";
import Icon from "../components/ui/Icon";
import Avatar from "../components/common/Avatar";
import { DhbCoin } from "../components/common/DhbCoin";
import { KeepDarkScope } from "../libs/jsx/tone";
import { KitButton, PageSection, useKitColors } from "../components/page/PageKit";
import { CardFrost, useCardFrost } from "../components/theme/CardFrost";
import { JackpotInvite } from "../components/Jackpot/JackpotInvite";
import { useAuthActions, useUser } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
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

const PAGE_URL = `${WEBSITE_LINK}/app/christmasjackpot`;
const GOLD = "#F5C86B";
const MUTED = "rgba(255,255,255,0.72)";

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

function GlassBauble({ gold, index }: { gold: boolean; index: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [light, enamel, shade] = gold
    ? ["#fff3af", "#ffba32", "#93430d"]
    : [
        ["#ff9399", "#e82343", "#750821"],
        ["#a6ffef", "#02bda8", "#005452"],
        ["#c7e9ff", "#448efd", "#153590"],
      ][index % 3];
  return (
    <Svg viewBox="0 -32 100 132" pointerEvents="none" width="100%" height="132%" style={{ position: "absolute", left: 0, top: "-32%" }}>
      <Defs>
        <BrassGradient id={`brass${id}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0" stopColor="#98521b" />
          <Stop offset="0.35" stopColor="#fff8b6" />
          <Stop offset="0.65" stopColor="#d08824" />
          <Stop offset="1" stopColor="#ffe99c" />
        </BrassGradient>
        <RadialGradient id={`glass${id}`} cx="50%" cy="50%" r="50%">
          <Stop offset="0.48" stopColor={shade} stopOpacity="0" />
          <Stop offset="0.76" stopColor={shade} stopOpacity="0.16" />
          <Stop offset="0.87" stopColor={enamel} stopOpacity="0.86" />
          <Stop offset="0.94" stopColor={light} />
          <Stop offset="1" stopColor={shade} />
        </RadialGradient>
      </Defs>
      <Path d="M50 -32 V-25" stroke="#ffd476" strokeWidth="2" />
      <Circle cx="50" cy="-18" r="8" fill="none" stroke={`url(#brass${id})`} strokeWidth="3.5" />
      <Path d="M38 -12 Q50 -15 62 -12 L66 4 Q61 10 56 5 Q50 11 44 5 Q39 10 34 4 Z" fill={`url(#brass${id})`} stroke="#a26721" strokeWidth="1.5" />
      <Path d="M41 -9 L40 2 M48 -9 V2 M55 -9 V2 M61 -9 L62 2" stroke="#8e4a14" strokeOpacity="0.6" strokeWidth="2" />
      <Circle cx="50" cy="50" r="50" fill={`url(#glass${id})`} />
      <Path d="M10 46 Q16 10 52 9 Q29 18 24 33 Z" fill="#ffffff" fillOpacity="0.45" />
      <Path d="M18 29 Q24 18 36 15" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" />
      <Circle cx="15" cy="38" r="3" fill="#ffffff" />
      <Path d="M51 92 Q79 90 89 62 Q83 84 70 88 Z" fill={light} fillOpacity="0.95" />
      <Path d="M73 80 Q81 75 84 68" fill="none" stroke="#ffffff" strokeOpacity="0.75" strokeWidth="2.5" strokeLinecap="round" />
    </Svg>
  );
}

function JackpotTree({ tree, winner, me, emptyText, title }: {
  tree: ReturnType<typeof useJackpotTree>;
  winner?: string;
  me?: string;
  emptyText: string;
  title: string;
}) {
  const { points, diameter, visible, selected, selectedIndex, focus, select, maxZoom } = tree;
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const height = width * 1.25;
  const [rest, setRest] = useState(overview);
  const live = useSharedValue(overview);
  const start = useSharedValue(overview);
  const anchor = useSharedValue({ x: 0, y: 0 });

  const setFrame = React.useCallback((next: Viewport) => {
    live.value = next;
    setRest(next);
  }, [live]);

  useEffect(() => {
    const point = points[selectedIndex];
    if (!point) return;
    const zoom = Math.min(maxZoom, Math.max(live.value.zoom, focus ? 16 / diameter : 1));
    setFrame(focusPoint(point, zoom));
  }, [points, selectedIndex, focus, diameter, maxZoom, live, setFrame]);

  // Both fingers move the focal point. Keep animation on the UI thread and
  // refresh the visible portraits only after a gesture settles.
  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onStart(e => {
        start.value = live.value;
        anchor.value = { x: e.focalX / width, y: e.focalY / height };
      })
      .onUpdate(e => {
        const { x, y } = anchor.value;
        live.value = zoomAt(start.value, e.scale, maxZoom, x, y, e.focalX / width - x, e.focalY / height - y);
      })
      .onFinalize(() => { runOnJS(setRest)(live.value); });
    const pan = Gesture.Pan()
      .enabled(rest.zoom > 1)
      .maxPointers(1)
      .minDistance(4)
      .onChange(e => {
        if (e.numberOfPointers !== 1) return;
        const v = live.value;
        live.value = frame(v.zoom, v.x + e.changeX / width, v.y + e.changeY / height);
      })
      .onFinalize(() => { runOnJS(setRest)(live.value); });
    return Gesture.Simultaneous(pinch, pan);
  }, [width, height, live, start, anchor, maxZoom, rest.zoom]);

  const transform = useAnimatedStyle(() => {
    const v = live.value;
    return { transform: [
      { translateX: (v.x + (v.zoom - 1) / 2) * width },
      { translateY: (v.y + (v.zoom - 1) / 2) * height },
      { scale: v.zoom },
    ] };
  });
  const size = width * diameter / 100;
  const pixels = size * rest.zoom;
  // At overview density one vector layer replaces thousands of avatar
  // downloads. Keep gold markers for the current player and winner.
  const markers = useMemo(() => {
    if (visible.length <= 120) return null;
    const paths = ["", "", "", ""];
    const radius = diameter / 2;
    visible.forEach((p, i) => {
      const [x, y] = points[i];
      const key = p.address.toLowerCase();
      const color = key === me || key === winner?.toLowerCase() ? 3 : i % 3;
      paths[color] += `M${x - radius} ${y * 1.25}a${radius} ${radius} 0 1 0 ${diameter} 0a${radius} ${radius} 0 1 0 ${-diameter} 0Z`;
    });
    return (
      <Svg viewBox="0 0 100 125" width="100%" height="100%" pointerEvents="none" style={StyleSheet.absoluteFill}>
        {paths.map((d, i) => d ? <Path key={i} d={d} fill={["#FA4764", "#41DFCC", "#72AAFF", GOLD][i]} /> : null)}
      </Svg>
    );
  }, [visible, points, diameter, me, winner]);

  const portraits = useMemo(() => {
    if (!width || (markers && pixels < 17)) return null;
    return visible.map((p, i) => {
      const [x, y] = points[i];
      const u = rest.x + rest.zoom * x / 100;
      const v = rest.y + rest.zoom * y / 100;
      if (markers && (u < -0.15 || v < -0.15 || u > 1.15 || v > 1.15)) return null;
      const mine = p.address.toLowerCase() === me;
      const won = p.address.toLowerCase() === winner?.toLowerCase();
      const lit = selected === p;
      const name = personName(p);
      // Lay out at the displayed size so zoomed photos stay sharp.
      return (
        <Pressable
          key={p.address}
          accessibilityRole="button"
          accessibilityLabel={name}
          accessibilityState={{ selected: lit }}
          onPress={() => select(p)}
          style={({ pressed }) => ({
            position: "absolute", left: `${x}%`, top: `${y}%`,
            marginLeft: -pixels / 2, marginTop: -pixels / 2, width: pixels, height: pixels,
            transform: [{ scale: 1 / rest.zoom }], opacity: pressed ? 0.75 : 1,
          })}
        >
          {lit && <View style={[styles.halo, { borderRadius: pixels }]} />}
          <View style={[styles.ornament, { borderRadius: pixels / 2 }]}>
            <Avatar {...storedAvatarSources(p.avatar, p.address, Math.ceil(pixels))} size={pixels} radius={pixels / 2} name={name.replace("@", "")} />
          </View>
          <GlassBauble gold={mine || won} index={i} />
          {won && <Text style={styles.treeStar}>★</Text>}
        </Pressable>
      );
    });
  }, [width, markers, pixels, visible, points, rest, me, winner, selected, select]);

  const control = (inward: boolean) => {
    const disabled = inward ? rest.zoom >= maxZoom : rest.zoom <= 1;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(inward ? "jackpotPage.zoomIn" : "jackpotPage.zoomOut")}
        disabled={disabled}
        onPress={() => setFrame(zoomAt(rest, inward ? 1.5 : 1 / 1.5, maxZoom))}
        style={({ pressed }) => [styles.treeArrow, { opacity: disabled ? 0.4 : pressed ? 0.65 : 1 }]}
      >
        <Icon name={inward ? "Plus" : "Minus"} size={20} color="#FFFFFF" />
      </Pressable>
    );
  };
  return (
    <View style={styles.treeBox}>
      <View style={{ width: "100%", aspectRatio: 4 / 5, overflow: "hidden" }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <GestureDetector gesture={gesture}>
            <View style={StyleSheet.absoluteFill} collapsable={false}>
              <Animated.View style={[StyleSheet.absoluteFill, transform]}>
                <Image source={require("../assets/jackpot-winter.png")} contentFit="fill" style={StyleSheet.absoluteFill} accessible={false} />
                {markers}
                {portraits}
                {markers && pixels < 17 && (
                  <Pressable
                    accessible={false}
                    style={StyleSheet.absoluteFill}
                    onPress={({ nativeEvent }) => {
                      const { locationX, locationY } = nativeEvent;
                      let nearest = -1;
                      let distance = Math.max(size, 20 / rest.zoom);
                      points.forEach(([x, y]: readonly [number, number], i: number) => {
                        const d = Math.hypot(locationX - x * width / 100, locationY - y * height / 100);
                        if (d < distance) { nearest = i; distance = d; }
                      });
                      if (nearest >= 0) select(visible[nearest]);
                    }}
                  />
                )}
              </Animated.View>
            </View>
          </GestureDetector>
        )}
        {!visible.length && <Text style={styles.treeEmpty}>{emptyText}</Text>}
      </View>
      <View style={styles.treeBar}>
        <View accessibilityLiveRegion="polite" style={{ flex: 1, alignItems: "center" }}>
          <Text numberOfLines={1} style={{ color: selected ? "#FFE3A0" : "#FFFFFF", fontWeight: "700" }}>
            {selected ? personName(selected) : title}
          </Text>
        </View>
        {control(false)}
        <Pressable accessibilityRole="button" accessibilityLabel={`${title} · 100%`} onPress={() => setFrame(overview)}
          style={{ minWidth: 48, minHeight: 44, justifyContent: "center", alignItems: "center" }}>
          <Text style={styles.treeCounter}>{Math.round(rest.zoom * 100)}%</Text>
        </Pressable>
        {control(true)}
      </View>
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
  const kit = useKitColors();
  // Canvas themes carry a card material; frost it where the phone can.
  const heroGlass = !kit.flat && !!kit.cardMaterial;
  const heroFrost = useCardFrost() && heroGlass;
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
  const [inviting, setInviting] = useState(false);
  const enter = useEnterJackpot();
  const clock = useCountdown(data?.drawAt, data?.offset ?? 0);
  const scrollRef = useRef<ScrollView>(null);
  const scrollToConfirmation = useRef(false);
  const treeY = useRef(0);
  const winner = drawn ? data?.result?.winner : undefined;
  const tree = useJackpotTree(allPeople.data?.people ?? [], me, winner);
  const myPortrait = me && { address: me, username: user?.username, displayName: user?.displayName, avatar: user?.avatarImageUrl ?? user?.avatarUrl };
  const { showUserProfile } = useUserProfileSheet();
  const openPerson = (person: JackpotPerson) => showUserProfile(person.username || person.address, { source: "jackpot" });
  const locate = (person: JackpotPerson) => {
    tree.select(person);
    scrollRef.current?.scrollTo({ y: treeY.current, animated: false });
  };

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
        if (myPortrait) tree.select(myPortrait);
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
        <>
          <View style={styles.inCard}>
            <Text style={[styles.inTitle, { color: GOLD }]}>{tx("youreIn")}</Text>
            <Text style={styles.body}>{tx("youreInBody")}</Text>
          </View>
          {/* Same full-width quiet button as "Invite friends" right under it (Requests 19c1f965). */}
          {myPortrait ? <KitButton variant="quiet" label={tx("findMe")} onPress={() => locate(myPortrait)} style={{ marginTop: 12 }} /> : null}
        </>
      );
    }
    if (!open) return <Text style={styles.bodyStrong}>{tx("closed")}</Text>;
    if (!user) return <KitButton label={tx("signIn")} onPress={() => requireAuth(() => undefined)} />;
    if (data.you?.reason === "KIDS") return <Text style={styles.body}>{tx("kids")}</Text>;
    if (data.you?.reason) return <Text style={styles.body}>{tx("notEligible")}</Text>;
    if (confirming) return null;
    return <KitButton label={tx("enter")} onPress={() => {
      scrollToConfirmation.current = true;
      setConfirming(true);
    }} gradient={["#C8323A", "#E0565B"]} />;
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
          {/* Canvas themes (Winter, Hazy...) frost the hero like their other panels,
              with a warm tint on top (Requests 2d4c3075). */}
          <View style={[styles.hero, heroGlass && kit.cardMaterial, heroGlass && { borderRadius: 16, marginHorizontal: 8 }, heroFrost && { backgroundColor: "transparent" }]}>
            {heroGlass ? (
              <>
                {heroFrost ? <CardFrost radius={16} tint={kit.cardMaterial?.backgroundColor} /> : null}
                <LinearGradient colors={["rgba(58,14,20,0.42)", "rgba(20,8,11,0.3)", "rgba(11,26,18,0.22)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              </>
            ) : (
              <LinearGradient colors={["#3A0E14", "#14080B", "#0B1A12"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            )}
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
                    {open && user && !data.you?.reason ? (
                      <KitButton variant="quiet" label={tx("inviteButton")} onPress={() => setInviting((v) => !v)} style={{ marginTop: 8 }} />
                    ) : null}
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

        {confirming && open && data && !data.you?.entered ? (
          <View onLayout={e => {
            if (!scrollToConfirmation.current) return;
            scrollToConfirmation.current = false;
            scrollRef.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 12), animated: false });
          }}>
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
          </View>
        ) : null}

        {data?.nfts ? (
          <PageSection title={tx("nftTitle")}>
            <Text className="text-theme-neutrals-400" style={styles.sectionBody}>{tx("nftBody")}</Text>
            <View style={{ flexDirection: "row", gap: 12, marginTop: 12 }} testID="jackpot-nfts">
              {([["nftWinner", data.nfts.winner], ["nftEntry", data.nfts.entry]] as const).map(([label, art]) => (
                <View key={label} style={{ flex: 1, minWidth: 0 }}>
                  <Image source={{ uri: art.image }} accessibilityLabel={art.name} contentFit="cover" style={{ width: "100%", aspectRatio: 1, borderRadius: 10 }} />
                  <Text className="text-white" numberOfLines={1} style={{ marginTop: 6, fontSize: 12, fontWeight: "600" }}>{tx(label)}</Text>
                </View>
              ))}
            </View>
          </PageSection>
        ) : null}

        <View onLayout={e => { treeY.current = e.nativeEvent.layout.y; }}>
          {inviting && open && user ? <JackpotInvite onClose={() => setInviting(false)} /> : null}

        <PageSection title={tx("treeTitle")}>
            <Text className="text-theme-neutrals-400" style={[styles.sectionBody, { marginBottom: 12 }]}>{tx("treeHint")}</Text>
            <KeepDarkScope>
              <JackpotTree tree={tree} me={me} winner={winner?.address} emptyText={tx("emptyTree")} title={tx("treeTitle")} />
            </KeepDarkScope>
          </PageSection>
        </View>

        {data?.recent?.length ? (
          <PageSection title={tx("recentTitle")}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
              {data.recent.map((p) => (
                <Pressable key={p.address} accessibilityRole="button" onPress={() => locate(p)} style={{ alignItems: "center", width: 64 }}>
                  <Avatar {...storedAvatarSources(p.avatar, p.address, 48)} size={48} radius={24} name={personName(p).replace("@", "")} />
                  <Text numberOfLines={1} className="text-theme-neutrals-300" style={{ fontSize: 12, marginTop: 6 }}>{personName(p)}</Text>
                </Pressable>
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
            <Pressable key={p.address} accessibilityRole="link" accessibilityLabel={personName(p)} onPress={() => openPerson(p)} style={styles.personRow}>
              <Avatar {...storedAvatarSources(p.avatar, p.address, 36)} size={36} radius={18} name={personName(p).replace("@", "")} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} className="text-theme-neutrals-100" style={{ fontSize: 14, fontWeight: "600" }}>{personName(p)}</Text>
                {p.username ? <Text numberOfLines={1} className="text-theme-neutrals-400" style={{ fontSize: 12 }}>@{p.username}</Text> : null}
              </View>
              {p.index != null ? <Text className="text-theme-neutrals-400" style={{ fontSize: 12 }}>#{p.index + 1}</Text> : null}
            </Pressable>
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
  treeBox: { width: "100%", maxWidth: 500, alignSelf: "center", borderRadius: 16, overflow: "hidden", backgroundColor: "#09172E" },
  treeEmpty: { position: "absolute", left: 24, right: 24, top: "44%", padding: 12, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.72)", textAlign: "center", color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  treeBar: { flexDirection: "row", alignItems: "center", padding: 8, gap: 8, minHeight: 56 },
  treeArrow: { height: 44, width: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF19" },
  treeCounter: { color: MUTED, fontSize: 13, fontVariant: ["tabular-nums"] },
  treeStar: { position: "absolute", bottom: -6, right: 0, fontSize: 20, color: GOLD },
  halo: { position: "absolute", top: -3, bottom: -3, right: -3, left: -3, borderRadius: 60, backgroundColor: "#FFFFFF", shadowColor: GOLD, shadowOpacity: 1, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  ornament: { width: "100%", height: "100%", borderRadius: 60, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#11233B" },
  sectionBody: { fontSize: 14, lineHeight: 20 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, height: 42, borderRadius: 10, paddingHorizontal: 12, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", marginBottom: 8 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  personRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  mono: { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 12, lineHeight: 17 },
});
