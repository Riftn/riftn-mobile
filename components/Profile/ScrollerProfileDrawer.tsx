import React, { useRef, useState } from "react";
import { FlatList, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { useAppTheme } from "../../context/ThemeContext";
import { groupMenuItems } from "../../libs/menuGroups";
import { openInApp } from "../../libs/links.utils";
import { closeProfileSheetForLink } from "../../libs/deeplink.events";
import { filterNavRows } from "../../libs/navSearch";
import { SEARCH_INPUT_CLEAR, useSearchFieldMaterial } from "../../hooks/useSearchFieldMaterial";
import { menuRoute, useAllowedMenuItems } from "../Home/AppDrawer";
import Icon from "../ui/Icon";

export default function ScrollerProfileDrawer({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { colors, isLight } = useAppTheme();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height } = useWindowDimensions();
  const width = Math.min(420, screenWidth * 0.85);
  const reduce = useReducedMotion();
  const progress = useSharedValue(reduce ? 1 : 0);
  const allowed = useAllowedMenuItems();
  const [query, setQuery] = useState("");
  const field = useRef<TextInput>(null);
  const material = useSearchFieldMaterial();
  const searching = !!query.trim();
  const rows = filterNavRows(allowed, query, (key, fallback) => t(key, fallback))
    .filter(row => !row.disabled && (row.screen || row.url));
  const groups = groupMenuItems(rows.filter(row => row.labelKey !== "nav.wallet" && row.labelKey !== "nav.settings"));
  const sections = searching ? [{ id: "results", title: "", items: rows }] : [
    { id: "assets", title: t("settings.assets"), items: rows.filter(row => row.labelKey === "nav.wallet") },
    ...groups.map(group => ({
      id: group.id,
      title: group.id === "main" ? t("profileDrawer.personalTools") : group.id === "create" ? t("profileDrawer.creationTools") : t(group.labelKey, group.fallback),
      items: group.items,
    })),
  ];
  if (!searching) sections.splice(3, 0, { id: "settings", title: "", items: rows.filter(row => row.labelKey === "nav.settings") });

  // Mount one screen of tools for the slide. Keep headings with the first
  // action so they scroll together and never cover a tap target.
  const tools = sections.filter(section => section.items.length > 0).flatMap((section, group) =>
    section.items.map((item, index) => ({
      item, key: section.id + ":" + item.labelKey,
      heading: index === 0 ? section.title : "",
      divider: index === 0 && group > 0,
    })),
  );

  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - progress.value) * width }] }));
  const shade = useAnimatedStyle(() => ({ opacity: progress.value }));
  const start = useSharedValue(0);
  const dragging = useSharedValue(false);
  const leaving = useSharedValue(false);
  const nextAction = useRef<(() => void) | undefined>(undefined);
  const finish = () => {
    onClose();
    nextAction.current?.();
  };
  const show = () => {
    if (!leaving.value) progress.value = withTiming(1, { duration: reduce ? 0 : 280, easing: Easing.out(Easing.cubic) });
  };
  const closePanel = () => {
    "worklet";
    if (leaving.value) return;
    leaving.value = true;
    progress.value = withTiming(0, { duration: reduce ? 0 : 215, easing: Easing.inOut(Easing.quad) }, done => {
      if (done) runOnJS(finish)();
    });
  };
  const dismiss = (next?: () => void) => {
    if (leaving.value) return;
    nextAction.current = next;
    closePanel();
  };
  const pan = Gesture.Pan().activeOffsetX(12).failOffsetY([-10, 10])
    .onStart(event => {
      if (leaving.value) return;
      cancelAnimation(progress);
      dragging.value = true;
      // Ignore travel before the gesture won against vertical scrolling.
      start.value = progress.value + event.translationX / width;
    })
    .onUpdate(event => {
      if (!leaving.value) progress.value = Math.max(0, Math.min(1, start.value - event.translationX / width));
    })
    .onEnd(event => {
      if (event.translationX > width / 4 || event.velocityX > 650) closePanel();
    })
    .onFinalize(() => {
      if (!dragging.value) return;
      dragging.value = false;
      if (!leaving.value && progress.value < 1) {
        progress.value = withTiming(1, { duration: reduce ? 0 : 180, easing: Easing.out(Easing.cubic) });
      }
    });
  const ink = colors.foreground;
  const secondary = isLight ? "#68686f" : "#aaaab2";
  return (
    <Modal visible transparent hardwareAccelerated animationType="none" statusBarTranslucent onShow={show} onRequestClose={() => dismiss()}>
      <GestureHandlerRootView style={styles.root} accessibilityViewIsModal>
        <Animated.View style={[StyleSheet.absoluteFill, shade]}>
          <Pressable style={styles.scrim} accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={() => dismiss()} />
        </Animated.View>
        <GestureDetector gesture={pan}>
        <Animated.View style={[{ position: "absolute", right: 0, top: 0, bottom: 0, width, backgroundColor: colors.background }, slide]}>
          <View style={[styles.search, material.surface, { marginTop: insets.top + 12 }]}>
            <Icon name="Search" size={16} color={secondary} />
            <TextInput
              ref={field}
              value={query}
              onChangeText={setQuery}
              onFocus={material.onFocus}
              onBlur={material.onBlur}
              placeholder={t("sidebar.searchMenu")}
              placeholderTextColor={secondary}
              accessibilityLabel={t("sidebar.searchMenu")}
              style={[styles.searchInput, SEARCH_INPUT_CLEAR, { color: ink }]}
              cursorColor={ink}
              selectionColor={Platform.OS === "ios" ? ink : undefined}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
            />
            {query.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel={t("sidebar.clearSearch")} style={styles.searchClear}
                onPress={() => { setQuery(""); field.current?.focus(); }}>
                <Icon name="X" size={15} color={secondary} />
              </Pressable>
            )}
          </View>
          <FlatList
            data={tools}
            initialNumToRender={Math.ceil(height / 48) + 1}
            maxToRenderPerBatch={6}
            windowSize={3}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={<Text style={[styles.empty, { color: secondary }]}>{t("sidebar.noMenuMatches")}</Text>}
            style={{ marginBottom: insets.bottom }}
            contentContainerStyle={{ paddingTop: 12, paddingBottom: 24, paddingHorizontal: 24 }}
            renderItem={({ item: { item, heading, divider } }) => (
              <View style={divider ? [styles.group, { borderTopColor: colors.border }] : undefined}>
                {!!heading && <Text accessibilityRole="header" style={[styles.heading, { color: secondary }]}>{heading}</Text>}
                <Pressable accessibilityRole="button"
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.55 }]}
                  onPress={() => dismiss(() => {
                    if (item.url) openInApp(item.url);
                    else if (item.screen) {
                      // A visitor profile sits above the stack. Close it before
                      // changing routes so Back can restore the same visitor.
                      closeProfileSheetForLink();
                      navigation.dispatch(menuRoute(item.screen, item.params, item.tab));
                    }
                  })}>
                  <Icon name={item.icon} size={21} color={ink} />
                  <Text style={[styles.label, { color: ink }]}>{item.labelKey === "nav.settings" ? t("profileDrawer.settingsPrivacy") : t(item.labelKey)}</Text>
                  <Icon name="ChevronRight" size={17} color={secondary} />
                </Pressable>
              </View>
            )}
          />
        </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrim: { flex: 1, backgroundColor: "rgba(0,0,0,0.44)" },
  group: { marginTop: 6, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  search: { minHeight: 42, marginHorizontal: 24, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 9, borderRadius: 8 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  searchClear: { width: 42, height: 42, marginRight: -12, alignItems: "center", justifyContent: "center" },
  empty: { fontSize: 14, lineHeight: 20, paddingVertical: 12 },
  heading: { fontWeight: "600", fontSize: 13, lineHeight: 19, marginBottom: 3 },
  row: { minHeight: 48, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 12 },
  label: { flex: 1, fontSize: 16, fontWeight: "600", lineHeight: 21 },
});
