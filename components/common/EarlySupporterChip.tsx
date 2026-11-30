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
 * The chip came out with a one-day head start for the person who asked for
 * it, so it rides useEarlyAccess like any feature built from a request.
 */
import React, { FC, useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useEarlyAccess, useEarlySupporter } from "../../hooks/useEarlyAccess";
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
  const openRequest = () =>
    navigation.navigate(ScreenNames.FeatureRequests, data.latestId ? { requestId: data.latestId } : undefined);

  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1 }}>
      <Pressable
        onPress={() => setShown((v) => !v)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: shown }}
        style={({ pressed }) => ({ height: 30, justifyContent: "center", opacity: pressed ? 0.85 : 1 })}
      >
        <EarlySupporterBadgeArt size={22} />
      </Pressable>
      {shown ? (
        <Animated.View style={{ flexShrink: 1, opacity: fade, transform: [{ translateX: fade.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) }] }}>
          <Text
            onPress={openRequest}
            accessibilityRole="link"
            numberOfLines={1}
            style={{ marginLeft: 5, fontSize: 13, fontWeight: "600", color: isLight ? "hsla(285, 60%, 32%, 1)" : "hsla(285, 90%, 82%, 1)" }}
          >
            {label}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
};

/** The badge itself: a glossy figure inside a glowing gradient ring. */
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
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Defs>
          <LinearGradient id="esr" x1="0.1" y1="0.05" x2="0.9" y2="0.95">
            <Stop offset="0" stopColor="hsla(43, 96%, 56%, 1)" />
            <Stop offset="0.35" stopColor="hsla(330, 81%, 60%, 1)" />
            <Stop offset="0.65" stopColor="hsla(258, 90%, 66%, 1)" />
            <Stop offset="1" stopColor="hsla(188, 86%, 53%, 1)" />
          </LinearGradient>
          <RadialGradient id="esp" cx="35%" cy="25%" r="85%">
            <Stop offset="0" stopColor="hsla(206, 100%, 87%, 1)" />
            <Stop offset="0.45" stopColor="hsla(226, 100%, 65%, 1)" />
            <Stop offset="1" stopColor="hsla(263, 70%, 50%, 1)" />
          </RadialGradient>
          <ClipPath id="esc">
            <Circle cx="12" cy="12" r="9.2" />
          </ClipPath>
        </Defs>
        <Circle cx="12" cy="12" r="10.4" fill="hsla(246, 43%, 8%, 1)" />
        <G clipPath="url(#esc)">
          <Circle cx="12" cy="9.2" r="3.4" fill="url(#esp)" />
          <Path d="M5.4 20.5C5.8 15.6 8.4 13.6 12 13.6S18.2 15.6 18.6 20.5Z" fill="url(#esp)" />
        </G>
        <Circle cx="12" cy="12" r="10.4" fill="none" stroke="url(#esr)" strokeWidth={2} />
        {/* The glint on the ring's top left, as in the poster's example. */}
        <Path d="M5.2 2.6 5.8 4.6 7.8 5.2 5.8 5.8 5.2 7.8 4.6 5.8 2.6 5.2 4.6 4.6Z" fill="hsla(48, 100%, 92%, 1)" />
      </Svg>
    </View>
  );
};

export default React.memo(EarlySupporterChip);
