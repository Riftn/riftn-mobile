/**
 * Early supporter badge (mobile)
 * ==============================
 * Beside the name on a profile, for anyone with at least one request on the
 * Requests board that shipped (Requests 4dbc2296). Tapping it slides out
 * what it means (Requests f4227ed5: a bare icon that jumped to Build made no
 * sense); tapping that line opens their latest shipped request. Twin of web's components/app/EarlySupporterChip.tsx.
 *
 * It used to be a grey "Early supporter" text chip; it is now one special
 * badge by the name's badge, in the look the poster sent (Requests
 * 9659bb18): a figure inside a glowing amber-pink-violet-cyan ring.
 *
 * Tapping the badge also opens a small sheet with the three posters who have
 * the most shipped requests, crown first (Requests 8b51a56c). If this
 * profile is one of them, its place shows in the slid-out line too.
 *
 * The chip came out with a one-day head start for the person who asked for
 * it, so it rides useEarlyAccess like any feature built from a request.
 */
import React, { FC, useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { PROFILE_BADGE_SIZE } from "../../libs/misc";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useEarlyAccess, useEarlySupporter, useTopSupporters } from "../../hooks/useEarlyAccess";
import GlassModal from "../ui/GlassModal";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { EARLY_SUPPORTER_OPEN_BY, EARLY_SUPPORTER_REQUEST_ID } from "../../libs/early-access";
import { formatCount } from "../../libs/format-count";
import { useAppTheme } from "../../context/ThemeContext";

interface EarlySupporterChipProps {
  address?: string | null;
  username?: string | null;
}

const EarlySupporterChip: FC<EarlySupporterChipProps> = ({ address, username }) => {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const navigation = useNavigation<any>();
  const open = useEarlyAccess(EARLY_SUPPORTER_REQUEST_ID, EARLY_SUPPORTER_OPEN_BY);
  const { data } = useEarlySupporter(address, username, open);
  const [shown, setShown] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const top = useTopSupporters(open && (shown || boardOpen));
  const { showUserProfile } = useUserProfileSheet();
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, {
      toValue: shown ? 1 : 0,
      duration: shown ? 280 : 200,
      easing: shown ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [fade, shown]);

  if (!open || !data || data.shipped < 1) return null;

  const label = t("features.earlySupporter.title", {
    defaultValue: "Early supporter: {{value}} of their requests shipped",
    value: formatCount(data.shipped),
  });
  const me = (address || "").toLowerCase();
  const myPlace = top.data ? top.data.findIndex((row) => row.key === me) : -1;
  const placeLabel = (i: number) =>
    t(`features.earlySupporter.place${i + 1}`, { defaultValue: ["1st", "2nd", "3rd"][i] });
  const ink = isLight ? "hsla(240, 10%, 10%, 1)" : "hsla(0, 0%, 100%, 1)";
  const sub = isLight ? "hsla(240, 6%, 38%, 1)" : "hsla(0, 0%, 100%, 0.65)";
  const openRequest = () =>
    navigation.navigate(ScreenNames.FeatureRequests, data.latestId ? { requestId: data.latestId } : undefined);

  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1 }}>
      <Pressable
        onPress={() => {
          setShown((v) => !v);
          if (!shown) setBoardOpen(true);
        }}
        hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: shown }}
        style={({ pressed }) => ({ height: 30, justifyContent: "center", opacity: pressed ? 0.85 : 1 })}
      >
        <EarlySupporterBadgeArt size={PROFILE_BADGE_SIZE} />
      </Pressable>
      {shown ? (
        <Animated.View style={{ flexShrink: 1, opacity: fade, transform: [{ translateX: fade.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) }] }}>
          <Text
            onPress={openRequest}
            accessibilityRole="link"
            numberOfLines={1}
            style={{ marginLeft: 5, fontSize: 13, fontWeight: "600", color: isLight ? "hsla(285, 60%, 32%, 1)" : "hsla(285, 90%, 82%, 1)" }}
          >
            {myPlace >= 0 ? `${label} · ${placeLabel(myPlace)}` : label}
          </Text>
        </Animated.View>
      ) : null}
      <GlassModal visible={boardOpen} onClose={() => setBoardOpen(false)} presentation="bottom" dragFromContent blurIntensity={50}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28, gap: 6 }}>
          <View style={{ alignItems: "center", paddingBottom: 6 }}>
            <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: isLight ? "hsla(0, 0%, 0%, 0.15)" : "hsla(0, 0%, 100%, 0.2)" }} />
          </View>
          <Text style={{ fontSize: 13, fontWeight: "700", letterSpacing: 0.4, color: sub, paddingHorizontal: 4, paddingBottom: 4 }}>
            {t("features.earlySupporter.top", { defaultValue: "Top supporters" }).toUpperCase()}
          </Text>
          {(top.data ?? [null, null, null]).map((row, i) => {
            const mine = !!row && row.key === me;
            return (
              <Pressable
                key={row?.key ?? i}
                disabled={!row}
                onPress={() => {
                  if (!row) return;
                  setBoardOpen(false);
                  setShown(false);
                  showUserProfile(row.key);
                }}
                style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
              >
                <View
                  style={{
                    height: 52,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingHorizontal: 10,
                    borderRadius: 14,
                    backgroundColor: mine ? (isLight ? "hsla(0, 0%, 0%, 0.06)" : "hsla(0, 0%, 100%, 0.1)") : "transparent",
                  }}
                >
                  <Text style={{ width: 28, fontSize: 20, textAlign: "center" }}>{["👑", "🥈", "🥉"][i]}</Text>
                  <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: mine ? "700" : "600", color: ink }}>
                    {row ? `@${row.username ?? row.key.slice(0, 6)}` : "…"}
                    <Text style={{ fontSize: 12, fontWeight: "500", color: sub }}>{`  ${placeLabel(i)}`}</Text>
                  </Text>
                  {row ? (
                    <Text style={{ fontSize: 13, fontWeight: "600", color: sub }}>
                      {t("features.earlySupporter.shipped", { defaultValue: "{{value}} shipped", value: formatCount(row.shipped) })}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </GlassModal>
    </View>
  );
};

/** The badge itself: a glossy hammer inside a glowing gradient ring. */
export const EarlySupporterBadgeArt: FC<{ size: number }> = ({ size }) => {
  const glow = Math.round(size * 1.5);
  return (
    <View style={{ width: size, height: size }}>
      <View pointerEvents="none" style={{ position: "absolute", left: (size - glow) / 2, top: (size - glow) / 2 }}>
        <Svg width={glow} height={glow}>
          <Defs>
            <RadialGradient id="esg" cx="50%" cy="50%" r="50%">
              <Stop offset="0.3" stopColor="hsla(285, 83%, 65%, 1)" stopOpacity={0.45} />
              <Stop offset="1" stopColor="hsla(285, 83%, 65%, 1)" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={glow / 2} cy={glow / 2} r={glow / 2} fill="url(#esg)" />
        </Svg>
      </View>
      <Svg width={size} height={size} viewBox="0.6 0.6 22.8 22.8">
        <Defs>
          <LinearGradient id="esr" x1="0.1" y1="0.05" x2="0.9" y2="0.95">
            <Stop offset="0" stopColor="hsla(43, 96%, 56%, 1)" />
            <Stop offset="0.35" stopColor="hsla(330, 81%, 60%, 1)" />
            <Stop offset="0.65" stopColor="hsla(258, 90%, 66%, 1)" />
            <Stop offset="1" stopColor="hsla(188, 86%, 53%, 1)" />
          </LinearGradient>
          <LinearGradient id="esm" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="hsla(209, 100%, 94%, 1)" />
            <Stop offset="0.45" stopColor="hsla(225, 100%, 74%, 1)" />
            <Stop offset="1" stopColor="hsla(252, 61%, 53%, 1)" />
          </LinearGradient>
          <LinearGradient id="esh" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="hsla(32, 95%, 44%, 1)" />
            <Stop offset="1" stopColor="hsla(15, 75%, 28%, 1)" />
          </LinearGradient>
          <ClipPath id="esc">
            <Circle cx="12" cy="12" r="9.2" />
          </ClipPath>
        </Defs>
        <Circle cx="12" cy="12" r="10.4" fill="hsla(246, 43%, 8%, 1)" />
        <G clipPath="url(#esc)">
          {/* A tilted Thor-style hammer (Requests 991013dd: @usd's pick). */}
          <G transform="rotate(-35 12 12) translate(12 12.3) scale(0.86) translate(-12 -12.6)">
            <Path d="M11.4 19.2c-1.5.2-1.5 2 .6 2s2.1-1.8.6-2" fill="none" stroke="hsla(15, 75%, 28%, 1)" strokeWidth={0.55} strokeLinecap="round" />
            <Rect x="11.05" y="10" width="1.9" height="8.2" rx="0.5" fill="url(#esh)" />
            <Path d="M11.05 11.7 12.95 11.1M11.05 13.1 12.95 12.5M11.05 14.5 12.95 13.9M11.05 15.9 12.95 15.3M11.05 17.3 12.95 16.7" stroke="hsla(22, 69%, 14%, 1)" strokeWidth={0.4} />
            <Rect x="10.55" y="17.9" width="2.9" height="1.4" rx="0.45" fill="url(#esm)" />
            <Path d="M6.9 4H17.1L18.1 5V9.6L17.1 10.6H6.9L5.9 9.6V5Z" fill="url(#esm)" />
            <Path d="M6.9 4H17.1L18.1 5H5.9Z" fill="hsla(0, 0%, 100%, 1)" fillOpacity={0.55} />
            <Path d="M5.9 9.6H18.1L17.1 10.6H6.9Z" fill="hsla(246, 43%, 8%, 1)" fillOpacity={0.35} />
            <Rect x="10.3" y="5.6" width="3.4" height="3.4" rx="0.5" fill="none" stroke="hsla(246, 43%, 8%, 1)" strokeOpacity={0.45} strokeWidth={0.5} />
            <Path d="M12 6.3 12.9 7.3 12 8.3 11.1 7.3Z" fill="hsla(246, 43%, 8%, 1)" fillOpacity={0.45} />
          </G>
        </G>
        <Circle cx="12" cy="12" r="10.4" fill="none" stroke="url(#esr)" strokeWidth={2} />
        {/* The glint on the ring's top left, as in the poster's example. */}
        <Path d="M5.2 2.6 5.8 4.6 7.8 5.2 5.8 5.8 5.2 7.8 4.6 5.8 2.6 5.2 4.6 4.6Z" fill="hsla(48, 100%, 92%, 1)" />
      </Svg>
    </View>
  );
};

export default React.memo(EarlySupporterChip);
