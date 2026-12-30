import React, { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type AlertButton } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import { KitButton } from "../page/PageKit";
import { useLingering } from "../../hooks/useLingering";
import { hostAppAlerts, type AppAlert } from "../../libs/appAlert";

/** The app's own look for a short question or notice (see libs/appAlert). */
export default function AppAlertHost() {
  const { t } = useTranslation();
  // One at a time: a second question waits for the first to be answered.
  const [asked, setAsked] = useState<AppAlert[]>([]);
  useEffect(() => hostAppAlerts((alert) => setAsked((now) => [...now, alert])), []);
  const current = asked[0] ?? null;
  // Kept while the pop-up fades out, so its words do not go before it does.
  const alert = useLingering(current);

  const answer = useCallback((run?: () => void) => {
    setAsked((now) => now.slice(1));
    run?.();
  }, []);

  if (!alert) return null;
  const { title, message, buttons, options } = alert;
  const cancel = buttons.find((button) => button.style === "cancel");
  const canLeave = !!cancel || !!options?.cancelable || buttons.length === 1;
  // Back and a tap outside are the answer that changes nothing.
  const leave = () => {
    if (!current) return;
    answer(cancel ? () => cancel.onPress?.() : options?.cancelable ? options.onDismiss : () => buttons[0].onPress?.());
  };
  const press = (button: AlertButton) => {
    if (current) answer(() => button.onPress?.());
  };
  const stacked = buttons.length > 2;
  // Stacked, the way out comes last.
  const ordered = stacked && cancel ? [...buttons.filter((button) => button !== cancel), cancel] : buttons;
  // One thing to do is the filled button. A list to pick from has no main one:
  // "Photo library" and "Video from files" are the same kind of choice.
  const choices = buttons.filter((button) => button.style !== "cancel" && button.style !== "destructive");
  const main = cancel && choices.length > 1 ? undefined : choices[choices.length - 1];

  return (
    <GlassModal visible={!!current} onClose={leave} dismissible={canLeave}>
      <View style={styles.body} accessibilityRole="alert">
        {title ? <Text style={styles.title}>{title}</Text> : null}
        {message ? (
          <ScrollView style={styles.scroll} bounces={false} showsVerticalScrollIndicator={false}>
            <Text style={styles.message}>{message}</Text>
          </ScrollView>
        ) : null}
        <View style={[styles.buttons, !stacked && styles.side]}>
          {ordered.map((button, index) => {
            const label = button.text || t("common.ok");
            const place = stacked ? undefined : styles.share;
            if (button.style === "destructive") {
              return (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  onPress={() => press(button)}
                  style={({ pressed }) => [place, pressed && styles.pressed]}
                >
                  <View style={styles.danger}><Text style={styles.dangerLabel} numberOfLines={2}>{label}</Text></View>
                </Pressable>
              );
            }
            return (
              <KitButton
                key={index}
                label={label}
                fit
                variant={button === main || buttons.length === 1 ? "primary" : "quiet"}
                onPress={() => press(button)}
                style={place}
              />
            );
          })}
        </View>
      </View>
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  body: { padding: 20, gap: 10 },
  title: { color: "#FFFFFF", fontSize: 16, lineHeight: 22, fontWeight: "600" },
  scroll: { maxHeight: 320, flexGrow: 0 },
  message: { color: "#A1A1AA", fontSize: 14, lineHeight: 20 },
  buttons: { gap: 8, marginTop: 8 },
  side: { flexDirection: "row" },
  share: { flex: 1 },
  pressed: { opacity: 0.85 },
  danger: {
    minHeight: 42,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "rgba(239,68,68,0.16)",
  },
  dangerLabel: { color: "#F87171", fontSize: 14, fontWeight: "600", textAlign: "center" },
});
