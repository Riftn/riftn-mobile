/**
 * Colourful badges beside a profile name (Requests 9659bb18)
 * ==========================================================
 * - The creator/business category ("Video creator", "Shop") used to be a
 *   grey line of text under the bio. It is now a glossy badge in the
 *   category's own colour beside the name; tapping it slides its name out.
 * - When the Badge Museum is switched on, the three rarest earned milestone
 *   medals sit beside the name too, in their own colours. Tapping them opens
 *   the museum.
 *
 * Twin of web's components/app/profile/ProfileNameBadges.tsx.
 */
import React, { FC, useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop } from "react-native-svg";
import Icon, { type IconName } from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { readAccountCategory, readAccountType } from "../../libs/account-type";
import { BLACK, WHITE, categoryColour, faceStops, glyphOn, hsla, mixRgb } from "../../libs/badgeColours";
import { earnedByRarity, useMilestones } from "../../hooks/useMilestones";
import { BadgeMuseumSheet, Medal, useMedalInk } from "./BadgeMuseum";

/** One glyph per category; the same names as web. */
const CATEGORY_ICONS: Record<string, IconName> = {
  artist: "Palette",
  musician: "Music",
  gamer: "Gamepad2",
  streamer: "Radio",
  writer: "PenLine",
  podcaster: "Mic",
  educator: "Lightbulb",
  athlete: "Trophy",
  photographer: "Camera",
  video_creator: "Clapperboard",
  comedian: "Smile",
  developer: "Cpu",
  public_figure: "Star",
  brand: "Tag",
  shop: "ShoppingBag",
  restaurant: "Store",
  cafe: "Cake",
  agency: "Megaphone",
  community: "Users",
  media: "Newspaper",
  app: "Smartphone",
  project: "Rocket",
  nonprofit: "HeartHandshake",
  local_business: "Landmark",
  creator: "Star",
  business: "Briefcase",
  other: "Award",
};

/** Which badge an account wears: its category, or its type when none is picked. */
export function categoryBadgeFor(customs: Record<string, unknown> | null | undefined): { id: string; labelKey: string } | null {
  const type = readAccountType(customs);
  if (type === "personal") return null;
  const category = readAccountCategory(customs);
  if (category) return { id: category === "other" ? (type === "business" ? "business" : "other") : category, labelKey: `accountType.cat.${category}` };
  return { id: type, labelKey: `accountType.type.${type}` };
}

const DISC = 22;

/** The category badge: a glossy disc; its name slides out on tap. */
export const CategoryBadge: FC<{ customs: Record<string, unknown> | null | undefined }> = ({ customs }) => {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const [open, setOpen] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, {
      toValue: open ? 1 : 0,
      duration: open ? 280 : 200,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [fade, open]);

  const badge = categoryBadgeFor(customs);
  if (!badge) return null;
  const colour = categoryColour(badge.id);
  const [hi, mid, lo] = faceStops(colour);
  const label = t(badge.labelKey);
  const c = DISC / 2;
  const gid = `cat-${badge.id}`;
  const glow = Math.round(DISC * 1.5);

  return (
    <Pressable
      onPress={() => setOpen((v) => !v)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open }}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", height: 30, opacity: pressed ? 0.85 : 1 })}
    >
      <View style={{ width: DISC, height: DISC, alignItems: "center", justifyContent: "center" }}>
        <View pointerEvents="none" style={{ position: "absolute", left: (DISC - glow) / 2, top: (DISC - glow) / 2 }}>
          <Svg width={glow} height={glow}>
            <Defs>
              <RadialGradient id={`${gid}g`} cx="50%" cy="50%" r="50%">
                <Stop offset="0.3" stopColor={hsla(colour)} stopOpacity={isLight ? 0.32 : 0.5} />
                <Stop offset="1" stopColor={hsla(colour)} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={glow / 2} cy={glow / 2} r={glow / 2} fill={`url(#${gid}g)`} />
          </Svg>
        </View>
        <Svg width={DISC} height={DISC} style={{ position: "absolute" }}>
          <Defs>
            <RadialGradient id={`${gid}f`} cx="35%" cy="28%" r="80%">
              <Stop offset="0" stopColor={hi} />
              <Stop offset="0.48" stopColor={mid} />
              <Stop offset="1" stopColor={lo} />
            </RadialGradient>
            <LinearGradient id={`${gid}s`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="hsla(0, 0%, 100%, 1)" stopOpacity={0.4} />
              <Stop offset="0.5" stopColor="hsla(0, 0%, 100%, 1)" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Circle cx={c} cy={c} r={c} fill={`url(#${gid}f)`} />
          <Circle cx={c} cy={c} r={c} fill={`url(#${gid}s)`} />
          <Circle cx={c} cy={c} r={c - 1} fill="none" stroke="hsla(0, 0%, 100%, 0.45)" strokeWidth={1} />
        </Svg>
        <View>
          <Icon name={CATEGORY_ICONS[badge.id] ?? "Award"} size={12} strokeWidth={2.25} color={glyphOn(colour)} />
        </View>
      </View>
      {open ? (
        <Animated.View style={{ opacity: fade, transform: [{ translateX: fade.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) }] }}>
          <Text
            numberOfLines={1}
            style={{
              marginLeft: 5,
              fontSize: 13,
              fontWeight: "600",
              color: hsla(isLight ? mixRgb(colour, BLACK, 0.4) : mixRgb(colour, WHITE, 0.55)),
            }}
          >
            {label}
          </Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
};

/**
 * The three rarest earned milestone medals beside the name, only while the
 * Badge Museum is switched on. Tapping them opens the museum.
 */
export const NameMilestoneMedals: FC<{ address?: string | null }> = ({ address }) => {
  const { t } = useTranslation();
  const ink = useMedalInk();
  const [open, setOpen] = useState(false);
  const { data } = useMilestones(address);
  if (!data || data.hidden) return null;
  const top = earnedByRarity(data.milestones).slice(0, 3);
  if (!top.length) return null;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={t("badgeMuseum.open")}
        style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 4, height: 30, opacity: pressed ? 0.85 : 1 })}
      >
        {top.map((m) => (
          <Medal key={m.id} m={m} size={DISC} ink={ink} />
        ))}
      </Pressable>
      {open && <BadgeMuseumSheet address={address} onClose={() => setOpen(false)} />}
    </>
  );
};
