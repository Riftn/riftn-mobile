/**
 * Badge Museum (mobile)
 * =====================
 * Milestone badges (Requests c8a73e8c): first 1K views, 50 videos uploaded,
 * 1K followers and so on. The server works out which steps are earned; this
 * draws them as a medal wall. Twin of web's
 * components/app/profile/BadgeMuseum.tsx.
 *
 * The museum is off by default and lives in Settings
 * (components/Settings/BadgeMuseumSection). Only someone who switches "Show
 * Badge Museum on my profile" on gets it on their profile; while it is off the
 * profile shows nothing museum-related to anyone, the owner included
 * (`customs.badgeMuseumVisibility`, enforced by the server).
 *
 * - `BadgeMuseumPanel` sits under the follower counts: up to four rarest
 *   earned medals in a strip, and "See all".
 * - `BadgeMuseumSheet` is the museum: the podium, then every other badge as a
 *   medal; locked ones are outlines with a progress ring.
 *
 * Every badge has its own colour (libs/badgeColours, Requests 9659bb18):
 * earned ones are glossy rosettes with a soft glow, locked ones an outline
 * with a progress ring and bar in that colour. Colours are written as hsla()
 * so the System Light pass leaves them alone.
 */
import React, { FC, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import GlassModal from "../ui/GlassModal";
import Icon, { type IconName } from "../ui/Icon";
import { useAppTheme, useThemeRootStyle } from "../../context/ThemeContext";
import { earnedByRarity, useMilestones, type Milestone } from "../../hooks/useMilestones";
import { formatCount } from "../../libs/format-count";
import { useMyFanBadge } from "../../hooks/useFanBadge";
import { fanCountryName, isFanBadge, type FanBadge } from "../../libs/fanBadge";
import { FanBadgeArt } from "../FanBadge/FanBadgeArt";
import { FanBadgeEntry } from "../FanBadge/FanBadgeEntry";
import { BuilderExhibit } from "./BuilderExhibit";
import { BuilderPin } from "../FeatureRequests/BuilderPin";
import { useMuseumBuilder } from "../../hooks/useTopBuilders";
import { faceStops, glyphOn, hsla as rgbHsla, milestoneColour, mixRgb, rosettePath } from "../../libs/badgeColours";

/** One glyph per step, so each medal reads apart from its neighbours. */
const ICONS: Record<string, IconName> = {
  views_1k: "Eye",
  views_10k: "TrendingUp",
  views_100k: "Rocket",
  views_1m: "Star",
  videos_10: "Clapperboard",
  videos_50: "Film",
  videos_200: "Trophy",
  followers_100: "UserPlus",
  followers_1k: "Users",
  followers_10k: "Crown",
  likes_1k: "Heart",
  first_live: "Radio",
  live_10h: "Mic",
};
const iconFor = (id: string): IconName => ICONS[id] ?? "Award";

/** "1M views", "50 videos", "First live". */
function nameFor(t: TFunction, m: Pick<Milestone, "id" | "kind" | "goal">): string {
  const value = formatCount(m.goal);
  switch (m.kind) {
    case "views":
      return t("badgeMuseum.name.views", { value });
    case "videos":
      return t("badgeMuseum.name.videos", { value });
    case "followers":
      return t("badgeMuseum.name.followers", { value });
    case "likes":
      return t("badgeMuseum.name.likes", { value });
    case "lives":
      return t("badgeMuseum.name.firstLive");
    case "liveHours":
      return t("badgeMuseum.name.liveHours", { value });
    default:
      return m.id;
  }
}

const progressPct = (m: Milestone) => Math.max(0, Math.min(100, Math.round((m.value / m.goal) * 100)));

type Rgb = [number, number, number];

function hsla([r, g, b]: Rgb, a = 1): string {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
    h *= 60;
  }
  return `hsla(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%, ${a})`;
}
const mix = (a: Rgb, b: Rgb, p: number): Rgb => a.map((v, i) => Math.round(v * (1 - p) + b[i] * p)) as Rgb;
const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

interface MedalInk {
  metal: Rgb;
  on: string;
  line: string;
  empty: string;
  dim: string;
}

/** The theme's one accent as medal metal: white on System, ink on light. */
export function useMedalInk(): MedalInk {
  const { accent, isLight, theme } = useAppTheme();
  return useMemo(() => {
    if (isLight) {
      return {
        metal: [28, 28, 34],
        on: "hsla(0, 0%, 100%, 1)",
        line: "hsla(240, 8%, 5%, 0.14)",
        empty: "hsla(240, 8%, 5%, 0.04)",
        dim: "hsla(240, 8%, 5%, 0.4)",
      };
    }
    const chroma = Math.max(...accent) - Math.min(...accent);
    const plain = theme === "system" || theme === "immersive" || theme === "minimal" || chroma < 16;
    return {
      metal: plain ? [246, 246, 249] : mix(accent as Rgb, WHITE, 0.28),
      on: "hsla(250, 25%, 7%, 1)",
      line: "hsla(0, 0%, 100%, 0.14)",
      empty: "hsla(0, 0%, 100%, 0.05)",
      dim: "hsla(0, 0%, 100%, 0.42)",
    };
  }, [accent, isLight, theme]);
}

/** Medals rise into place in reading order; a ring fills as it lands. */
function useRise(index: number | undefined) {
  const v = useRef(new Animated.Value(index === undefined ? 1 : 0)).current;
  useEffect(() => {
    if (index === undefined) return;
    Animated.timing(v, {
      toValue: 1,
      duration: 460,
      delay: index * 45,
      easing: Easing.bezier(0.25, 0.8, 0.25, 1),
      useNativeDriver: true,
    }).start();
  }, [index, v]);
  return {
    opacity: v,
    transform: [
      { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) },
      { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
    ],
  };
}

/** The glow behind an earned medal breathes slowly (the museum's podium). */
function useBreathe(on: boolean | undefined) {
  const v = useRef(new Animated.Value(on ? 0 : 1)).current;
  useEffect(() => {
    if (!on) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [on, v]);
  return on
    ? {
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.06] }) }],
      }
    : null;
}

/**
 * A medal in the badge's own colour. Earned: a glossy rosette with a soft
 * glow. Locked: an outline with a progress ring in that colour.
 */
export const Medal: FC<{ m: Milestone; size: number; ring?: boolean; index?: number; ink: MedalInk; breathe?: boolean }> = ({
  m,
  size,
  ring,
  index,
  ink,
  breathe,
}) => {
  const rise = useRise(index);
  const glowMotion = useBreathe(m.earned && breathe);
  const { isLight } = useAppTheme();
  const id = `bm-${m.id}-${size}`;
  const r = size / 2 - 1.5;
  const c = 2 * Math.PI * r;
  const pct = progressPct(m);
  const glyph = Math.round(size * 0.42);
  const colour = milestoneColour(m.id);
  const [hi, mid, lo] = faceStops(colour);
  const lock = rgbHsla(isLight ? mixRgb(colour, BLACK, 0.22) : mixRgb(colour, WHITE, 0.28));
  const glow = Math.round(size * 1.5);
  return (
    <Animated.View style={[{ width: size, height: size, alignItems: "center", justifyContent: "center" }, rise]}>
      {m.earned ? (
        <>
          {/* The soft light behind it, in its colour. */}
          <Animated.View
            pointerEvents="none"
            style={[{ position: "absolute", width: glow, height: glow, left: (size - glow) / 2, top: (size - glow) / 2 }, glowMotion]}
          >
            <Svg width={glow} height={glow}>
              <Defs>
                <RadialGradient id={`${id}g`} cx="50%" cy="50%" r="50%">
                  <Stop offset="0.3" stopColor={rgbHsla(colour)} stopOpacity={isLight ? 0.32 : 0.5} />
                  <Stop offset="1" stopColor={rgbHsla(colour)} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx={glow / 2} cy={glow / 2} r={glow / 2} fill={`url(#${id}g)`} />
            </Svg>
          </Animated.View>
          <Svg width={size} height={size} style={{ position: "absolute" }}>
            <Defs>
              <RadialGradient id={`${id}f`} cx="35%" cy="28%" r="80%">
                <Stop offset="0" stopColor={hi} />
                <Stop offset="0.48" stopColor={mid} />
                <Stop offset="1" stopColor={lo} />
              </RadialGradient>
              <LinearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="hsla(0, 0%, 100%, 1)" stopOpacity={0.38} />
                <Stop offset="0.5" stopColor="hsla(0, 0%, 100%, 1)" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path d={rosettePath(size)} fill={`url(#${id}f)`} />
            <Path d={rosettePath(size)} fill={`url(#${id}s)`} />
            <Circle cx={size / 2} cy={size / 2} r={size * 0.35} fill="none" stroke="hsla(0, 0%, 100%, 0.5)" strokeWidth={1.25} />
          </Svg>
        </>
      ) : (
        <Svg width={size} height={size} style={{ position: "absolute" }}>
          <Circle cx={size / 2} cy={size / 2} r={size / 2 - 0.75} fill={ink.empty} stroke={ink.line} strokeWidth={1.5} />
          {ring ? (
            <>
              <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={ink.line} strokeWidth={2.5} />
              {pct > 0 ? (
                <Circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={rgbHsla(colour)}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeDasharray={`${c} ${c}`}
                  strokeDashoffset={c * (1 - pct / 100)}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
              ) : null}
            </>
          ) : null}
        </Svg>
      )}
      {/* Its own view, so the glyph stacks above the absolutely placed face. */}
      <View style={{ opacity: m.earned ? 1 : 0.85 }}>
        <Icon name={iconFor(m.id)} size={glyph} color={m.earned ? glyphOn(colour) : lock} />
      </View>
    </Animated.View>
  );
};

/** The three rarest earned medals, the rarest raised in the middle. */
export const MedalPodium: FC<{ medals: Milestone[]; sizes: [number, number]; labels?: boolean; stagger?: boolean; breathe?: boolean }> = ({
  medals,
  sizes,
  labels,
  stagger,
  breathe,
}) => {
  const { t } = useTranslation();
  const ink = useMedalInk();
  const { accent, isLight } = useAppTheme();
  const [first, second, third] = medals;
  const slots = [second, first, third].filter((m): m is Milestone => !!m);
  const plinth = labels ? [16, 28, 10] : [5, 10, 3];
  const plinthColor = isLight ? "hsla(240, 8%, 5%, 0.1)" : hsla(mix(accent as Rgb, WHITE, 0.4), 0.22);
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: labels ? 14 : 6 }}>
      {slots.map((m) => {
        const place = m === first ? 1 : m === second ? 0 : 2;
        const size = place === 1 ? sizes[1] : sizes[0];
        return (
          <View key={m.id} style={{ alignItems: "center", gap: labels ? 8 : 4 }}>
            <Medal m={m} size={size} ink={ink} index={stagger ? place : undefined} breathe={breathe} />
            {labels ? (
              <Text className="text-white" numberOfLines={2} style={{ maxWidth: 96, fontSize: 12, lineHeight: 15, fontWeight: "600", textAlign: "center" }}>
                {nameFor(t, m)}
              </Text>
            ) : null}
            <View
              style={{
                width: size + (labels ? 16 : 6),
                height: plinth[place],
                borderTopLeftRadius: labels ? 6 : 2,
                borderTopRightRadius: labels ? 6 : 2,
                backgroundColor: plinthColor,
              }}
            />
          </View>
        );
      })}
    </View>
  );
};

/**
 * The fan badge a profile shows. On your own profile it follows what you just
 * saved (the museum's answer is cached a few minutes); others see the server's.
 */
function useShownFanBadge(address: string | null | undefined, data: { address?: string; fanBadge?: FanBadge | null } | null | undefined): FanBadge | null {
  const { address: me, state } = useMyFanBadge();
  const mine = !!me && (me === String(address ?? "").toLowerCase() || me === data?.address?.toLowerCase());
  if (mine && state) return state.staker ? state.badge : null;
  return isFanBadge(data?.fanBadge) ? data!.fanBadge! : null;
}

function DisplayShelf({ medals, fanBadge, rank }: { medals: Milestone[]; fanBadge: FanBadge | null; rank?: number }) {
  const ink = useMedalInk();
  const { t } = useTranslation();
  const [first, second, third] = medals;
  return <View style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 16, minHeight: 110, borderRadius: 10, borderWidth: 1, borderColor: '#675a49', borderBottomWidth: 5, backgroundColor: '#292622' }}>
    {!rank && !fanBadge && second && <Medal m={second} size={48} ink={ink} />}
    {first && <Medal m={first} size={rank ? 52 : 60} ink={ink} />}
    {rank && <View style={{ alignItems: 'center' }}><BuilderPin rank={rank} size={68} /><Text style={{ color: '#eee8de', fontSize: 11 }}>{t('features.topBuilders.allTime', 'All time')}</Text></View>}
    {fanBadge ? <FanBadgeArt badge={fanBadge} size={52} /> : (rank ? second : third) && <Medal m={(rank ? second : third)!} size={48} ink={ink} />}
  </View>;
}

export const BadgeMuseumSheet: FC<{ address?: string | null; onClose: () => void }> = ({ address, onClose }) => {
  const { t } = useTranslation();
  const rootStyle = useThemeRootStyle();
  const { width } = useWindowDimensions();
  const { isLight } = useAppTheme();
  const ink = useMedalInk();
  const { data } = useMilestones(address);
  const columns = width >= 600 ? 5 : 4;
  const { i18n } = useTranslation();
  const { address: me } = useMyFanBadge();
  const isOwner = !!me && (me === String(address ?? "").toLowerCase() || me === data?.address?.toLowerCase());
  const fanBadge = useShownFanBadge(address, data);

  const earned = earnedByRarity(data?.milestones ?? []);
  const entry = useMuseumBuilder(data?.address);
  const locked = (data?.milestones ?? []).filter(m => !m.earned)
    .sort((a, b) => b.value / b.goal - a.value / a.goal || a.rarity - b.rarity);

  return (
    <GlassModal visible onClose={onClose} presentation="bottom" maxHeight="88%">
      <View style={[{ paddingHorizontal: 16, paddingBottom: 28, gap: 12 }, rootStyle]}>
        <View style={{ alignItems: "center", paddingTop: 12 }}>
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)" }} />
        </View>
        <View style={{ gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="Landmark" size={20} color="#FFFFFF" />
            <Text className="text-white text-lg font-semibold">{t("badgeMuseum.title")}</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8 }}>
            <Text className="text-white/50 text-xs">
              {data
                ? t("badgeMuseum.summary", { earned: formatCount(data.earned), total: formatCount(data.total) })
                : t("badgeMuseum.loading")}
            </Text>
            {data?.hidden ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Icon name="EyeOff" size={12} color={isLight ? "hsla(0, 0%, 0%, 0.5)" : "hsla(0, 0%, 100%, 0.5)"} />
                <Text className="text-white/50 text-xs">{t("badgeMuseum.hiddenNote")}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 16 }}>
          {/* The fan badge sits first (Requests c82c50aa). The owner can pick or change it here. */}
          {isOwner ? (
            <FanBadgeEntry onLeave={onClose} />
          ) : fanBadge ? (
            <View style={{ alignItems: "center", gap: 6, paddingTop: 8 }}>
              <FanBadgeArt badge={fanBadge} size={88} />
              <Text className="text-white" style={{ fontSize: 12, fontWeight: "600" }}>
                {t("fanBadge.title")} · {fanCountryName(fanBadge.country, i18n.language)}
              </Text>
            </View>
          ) : null}
          <DisplayShelf medals={earned} fanBadge={fanBadge} rank={entry?.rank} />
          {entry && <BuilderExhibit entry={entry} onClose={onClose} />}
          {([['collection', earned], ['withinReach', locked]] as const).map(([key, group]) => group.length > 0 && (
            <View key={key}>
              <Text className="text-white font-semibold" style={{ marginBottom: 12 }}>{key === 'collection' ? t('badgeMuseum.collection', 'Collection') : t('badgeMuseum.withinReach', 'Within reach')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 }}>
              {group.map((m, i) => (
                <View key={m.id} style={{ width: `${100 / columns}%`, alignItems: "center", gap: 6, paddingHorizontal: 2 }}>
                  <Medal m={m} size={54} ring ink={ink} index={i + 3} />
                  <Text
                    className={m.earned ? "text-white" : "text-white/60"}
                    numberOfLines={2}
                    style={{ fontSize: 12, lineHeight: 15, fontWeight: "600", textAlign: "center" }}
                  >
                    {nameFor(t, m)}
                  </Text>
                  {!m.earned ? (
                    <>
                      {/* How far along, as a bar in the badge's colour. */}
                      <View style={{ width: 52, height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: isLight ? "hsla(240, 8%, 5%, 0.1)" : "hsla(0, 0%, 100%, 0.1)" }}>
                        <View style={{ width: `${progressPct(m)}%`, height: 4, borderRadius: 2, backgroundColor: rgbHsla(milestoneColour(m.id)) }} />
                      </View>
                      <Text className="text-white/45" style={{ marginTop: -2, fontSize: 10, fontVariant: ["tabular-nums"], textAlign: "center" }}>
                        {t("badgeMuseum.progress", { value: formatCount(m.value), goal: formatCount(m.goal) })}
                      </Text>
                    </>
                  ) : null}
                </View>
              ))}
              </View>
            </View>
          ))}
        </ScrollView>
        <Text className="text-white/40 text-[11px]" style={{ textAlign: "center" }}>
          {t("badgeMuseum.footer")}
        </Text>
      </View>
    </GlassModal>
  );
};

interface BadgeMuseumPanelProps {
  /** Wallet (or username) of the person whose profile is on screen. */
  address?: string | null;
}

/**
 * Under the profile counts, only when the owner has switched the museum on
 * and earned something: the podium and a way into the full museum.
 */
export const BadgeMuseumPanel: FC<BadgeMuseumPanelProps> = ({ address }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { data } = useMilestones(address);
  const fanBadge = useShownFanBadge(address, data);
  const entry = useMuseumBuilder(data && !data.hidden ? data.address : null);
  if (!data || data.hidden) return null;
  const earned = earnedByRarity(data.milestones);
  if (!earned.length && !fanBadge && !entry) return null;
  return <View style={{ marginTop: 14 }}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('badgeMuseum.open', 'Open Badge Museum')} onPress={() => setOpen(true)} className="rounded-2xl border border-white/10 p-3">
      <Text className="text-white font-semibold" style={{ marginBottom: 8 }}>{t('badgeMuseum.title')}</Text>
      <DisplayShelf medals={earned} fanBadge={fanBadge} rank={entry?.rank} />
      <Text className="text-white/70 text-xs" style={{ marginTop: 8 }}>{t('badgeMuseum.open', 'Open Badge Museum')}  ›</Text>
    </TouchableOpacity>
    {open && <BadgeMuseumSheet address={address} onClose={() => setOpen(false)} />}
  </View>;
};
