/**
 * "Your feedback shipped!"
 * ========================
 * Native port of web's ShippedFeatureNotificationModal. When one of the
 * signed-in user's feature requests or bug reports is marked shipped, this
 * thanks them once, on their next app open, and links to the request. Seen
 * state lives in `feature_shipped_notifications`, shared with web, so the
 * notice shows once per item across both clients.
 */
import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation as _useCopy } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import PrimaryButton from "../ui/PrimaryButton";
import { useAuthState } from "../../context/AuthContext";
import { useAppTheme, useThemeRootStyle } from "../../context/ThemeContext";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useMarkShippedNotified, useUnnotifiedShippedFeatures } from "../../hooks/useFeatureRequests";
import { SHIPPED_POINTS } from "../../libs/top-builders";
import { formatCount } from "../../libs/format-count";

/** Lets launch, onboarding and the username step settle before it appears. */
const SHOW_DELAY_MS = 2500;

export default function ShippedFeatureNotice() {
  const { t: _copy } = _useCopy();
  const navigation = useNavigation<any>();
  const { isSignedIn, needsUsername } = useAuthState();
  const { pageColors, isLight } = useAppTheme();
  // System Light colours are written as hsla() so its colour pass leaves
  // them alone: a hex ink was flipped to white, and the className whites
  // vanished on the white card (title and request rows were white on white).
  const ink = isLight ? "hsla(240,6%,10%,1)" : pageColors.foreground;
  const muted = isLight ? "hsla(240,4%,46%,1)" : pageColors.mutedForeground;
  const line = isLight ? "hsla(0,0%,0%,0.10)" : "rgba(255,255,255,0.10)";
  // A Modal draws outside the root view, so the theme's colour variables are
  // put back here or System Light would paint white text on its white card.
  const themeVars = useThemeRootStyle();
  const { data: items } = useUnnotifiedShippedFeatures();
  const markNotified = useMarkShippedNotified();
  const [show, setShow] = useState(false);

  const hasItems = !!items && items.length > 0;

  useEffect(() => {
    if (!isSignedIn || needsUsername || !hasItems) {
      setShow(false);
      return;
    }
    const timer = setTimeout(() => setShow(true), SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isSignedIn, needsUsername, hasItems]);

  if (!items || items.length === 0) return null;

  const isPlural = items.length > 1;

  const dismiss = () => {
    setShow(false);
    markNotified.mutate(items.map((f) => f.id));
  };

  const open = (requestId?: string) => {
    dismiss();
    navigation.navigate(ScreenNames.FeatureRequests, requestId ? { requestId } : { tab: "shipped" });
  };

  return (
    <GlassModal visible={show} onClose={dismiss} presentation="center" blurIntensity={40}>
      <View className="px-4 pt-4 pb-4" style={themeVars}>
        <View className="flex-row items-start" style={{ gap: 12 }}>
          <Text className="font-bold text-lg flex-1" style={{ color: ink }}>
            {_copy("copy.8f3dc69e83c4", { defaultValue: "Your feedback shipped!" })}
          </Text>
          <TouchableOpacity
            onPress={dismiss}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={_copy("copy.bdd4f5015e96", { defaultValue: "Close shipped request notification" })}
          >
            <Icon name="X" size={20} color={muted} />
          </TouchableOpacity>
        </View>
        <Text className="text-sm leading-5 mt-1" style={{ color: muted }}>
          {isPlural
            ? _copy("copy.905392fbed15", { defaultValue: "Thanks for helping make Riftn better. {{value1}} things you asked for are now live:", value1: items.length })
            : _copy("copy.2971f9103f78", { defaultValue: "Thanks for helping make Riftn better. Something you asked for is now live:" })}
        </Text>

        <ScrollView style={{ maxHeight: 240 }} className="mt-2">
          {items.map((item, index) => (
            <TouchableOpacity
              key={item.id}
              onPress={() => open(item.id)}
              activeOpacity={0.7}
              accessibilityRole="button"
              className="flex-row items-center py-2.5"
              style={{ gap: 12, minHeight: 44, borderTopWidth: index ? StyleSheet.hairlineWidth : 0, borderTopColor: line }}
            >
              <Text className="text-sm font-medium flex-1" numberOfLines={2} style={{ color: ink }}>{item.title}</Text>
              <Icon name="ChevronRight" size={16} color={muted} />
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text className="text-sm font-semibold mt-3 mb-4" style={{ color: ink }}>
          {_copy("copy.f0c8bb34335b", { defaultValue: "You earned +{{value1}} points", value1: formatCount(items.length * SHIPPED_POINTS) })}
        </Text>
        <PrimaryButton
          title={isPlural
            ? _copy("copy.20d4214b9d4b", { defaultValue: "View shipped requests" })
            : _copy("copy.da4c7c208cf4", { defaultValue: "Check it out" })}
          onPress={() => open(isPlural ? undefined : items[0].id)}
        />
      </View>
    </GlassModal>
  );
}
