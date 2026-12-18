import React, { useEffect, useRef } from "react";
import { Animated, Easing, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useReducedMotion } from "react-native-reanimated";
import { useAppTheme } from "../../context/ThemeContext";
import { groupMenuItems } from "../../libs/menuGroups";
import { openInApp } from "../../libs/links.utils";
import { filterNavRows } from "../../libs/navSearch";
import { menuRoute, useAllowedMenuItems } from "../Home/AppDrawer";
import Icon from "../ui/Icon";

export default function ScrollerProfileDrawer({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { colors, isLight } = useAppTheme();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const width = Math.min(420, useWindowDimensions().width * 0.85);
  const reduce = useReducedMotion();
  const progress = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const closing = useRef(false);
  const allowed = useAllowedMenuItems();
  const rows = filterNavRows(allowed, "", (key, fallback) => t(key, fallback))
    .filter(row => !row.disabled && (row.screen || row.url));
  const groups = groupMenuItems(rows.filter(row => row.labelKey !== "nav.wallet" && row.labelKey !== "nav.settings"));
  const sections = [
    { id: "assets", title: t("settings.assets"), items: rows.filter(row => row.labelKey === "nav.wallet") },
    ...groups.map(group => ({
      id: group.id,
      title: group.id === "main" ? t("profileDrawer.personalTools") : group.id === "create" ? t("profileDrawer.creationTools") : t(group.labelKey, group.fallback),
      items: group.items,
    })),
  ];
  sections.splice(3, 0, { id: "settings", title: "", items: rows.filter(row => row.labelKey === "nav.settings") });

  useEffect(() => {
    const animation = Animated.timing(progress, { toValue: 1, duration: reduce ? 0 : 240, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [progress, reduce]);

  const dismiss = (next?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(progress, { toValue: 0, duration: reduce ? 0 : 170, useNativeDriver: true }).start(() => {
      onClose();
      next?.();
    });
  };
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dx > 12 && g.dx > Math.abs(g.dy) * 2,
    onPanResponderMove: (_, g) => progress.setValue(Math.max(0, Math.min(1, 1 - g.dx / width))),
    onPanResponderRelease: (_, g) => {
      if (g.dx > width / 4 || g.vx > 0.65) dismiss();
      else Animated.timing(progress, { toValue: 1, duration: reduce ? 0 : 130, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => progress.setValue(1),
  });
  const ink = colors.foreground;
  const secondary = isLight ? "#68686f" : "#aaaab2";
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => dismiss()}>
      <View style={styles.root} accessibilityViewIsModal>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: progress }]}>
          <Pressable style={styles.scrim} accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={() => dismiss()} />
        </Animated.View>
        <Animated.View {...pan.panHandlers} style={{ position: "absolute", right: 0, top: 0, bottom: 0, width, backgroundColor: colors.background,
          transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }) }] }}>
          <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: insets.top, marginBottom: insets.bottom }} contentContainerStyle={{
            paddingTop: 12, paddingBottom: 24, paddingHorizontal: 24,
          }}>
            {sections.filter(section => section.items.length > 0).map((section, index) => (
              <View key={section.id} style={index ? [styles.group, { borderTopColor: colors.border }] : undefined}>
                {!!section.title && <Text accessibilityRole="header" style={[styles.heading, { color: secondary }]}>{section.title}</Text>}
                {section.items.map(item => (
                  <Pressable key={item.labelKey} accessibilityRole="button"
                    style={({ pressed }) => [styles.row, pressed && { opacity: 0.55 }]}
                    onPress={() => dismiss(() => {
                      if (item.url) openInApp(item.url);
                      else if (item.screen) navigation.dispatch(menuRoute(item.screen, item.params, item.tab));
                    })}>
                    <Icon name={item.icon} size={21} color={ink} />
                    <Text style={[styles.label, { color: ink }]}>{item.labelKey === "nav.settings" ? t("profileDrawer.settingsPrivacy") : t(item.labelKey)}</Text>
                    <Icon name="ChevronRight" size={17} color={secondary} />
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.44)" },
  group: { marginTop: 6, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  heading: { fontWeight: "600", fontSize: 13, lineHeight: 19, marginBottom: 3 },
  row: { minHeight: 48, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 12 },
  label: { flex: 1, fontSize: 16, fontWeight: "600", lineHeight: 21 },
});
