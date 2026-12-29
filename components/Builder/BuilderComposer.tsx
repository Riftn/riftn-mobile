/**
 * The box you ask in, on the Builder screen and under an app that is being
 * changed: the words, how good the model should be, what a prompt costs.
 */
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { KitButton, useKitColors } from "../page/PageKit";
import LiquidGlass from "../ui/LiquidGlass";
import { useAuthState } from "../../context/AuthContext";
import { builderApi } from "../../services/builder.service";

/** Each stop is one model family from the builder's menu; its price is the live quote once signed in. */
const TIERS = [
  { key: "builder.tierFast", family: "anthropic/claude-haiku-" },
  { key: "builder.tierBalanced", family: "anthropic/claude-sonnet-" },
  { key: "builder.tierBest", family: "anthropic/claude-opus-" },
] as const;

const usd = (value: number) =>
  value.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: value > 0 && value < 0.1 ? 3 : 2,
  });

export default function BuilderComposer({ value, onChange, onSend, placeholder, action, sending, disabled, inputRef }: {
  value: string;
  onChange: (value: string) => void;
  /** `model` is undefined until the prices are in: the saved one stands. */
  onSend: (text: string, model?: string) => void;
  placeholder: string;
  action: string;
  sending?: boolean;
  disabled?: boolean;
  inputRef?: React.RefObject<TextInput | null>;
}) {
  const { t } = useTranslation();
  const kit = useKitColors();
  const { isSignedIn } = useAuthState();
  const queryClient = useQueryClient();
  // Null until a stop is tapped: the saved model stands until then.
  const [stop, setStop] = useState<string | null>(null);
  const { data: pricing } = useQuery({
    queryKey: ["builder-pricing"],
    queryFn: () => builderApi.pricing(),
    enabled: isSignedIn,
    staleTime: 60_000,
    retry: false,
  });

  // A model picked in the full list is the newer choice: it takes over from a
  // tapped stop. The first answer from the server does not, or signing in
  // would undo a stop tapped before it.
  const savedModel = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (savedModel.current && pricing?.model !== savedModel.current) setStop(null);
    savedModel.current = pricing?.model;
  }, [pricing?.model]);

  const tier = stop ?? pricing?.model ?? "anthropic/claude-sonnet-";
  // A stop names a family; the server's list says which version it is today.
  const active = stop
    ? pricing?.models?.find((m) => m.id.startsWith(stop))
    : pricing?.models?.find((m) => m.id === pricing.model);

  const send = async () => {
    const text = value.trim();
    if (!text || sending || disabled) return;
    onSend(text, active?.id);
    // Keep the pick for the next prompt, here and in Messages.
    if (pricing && active && pricing.model !== active.id) {
      await builderApi.setModel(active.id).catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: ["builder-pricing"] });
    }
  };

  return (
    <LiquidGlass className="rounded-xl">
      <View style={styles.box}>
        <View style={styles.row}>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={onChange}
            placeholder={placeholder}
            accessibilityLabel={placeholder}
            placeholderTextColor="#a0a0a6"
            multiline
            maxLength={2000}
            style={styles.input}
          />
          <KitButton label={action} onPress={() => void send()} disabled={!value.trim() || sending || disabled} />
        </View>
        <View style={styles.dial}>
          <View accessibilityRole="radiogroup" accessibilityLabel={t("builder.modelLabel")} style={styles.stops}>
            {TIERS.map(({ key, family }) => {
              const on = tier.startsWith(family);
              return (
                <Pressable
                  key={family}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => setStop(family)}
                  hitSlop={{ top: 7, bottom: 7 }}
                >
                  <View style={[styles.stop, { backgroundColor: on ? kit.activeBg : kit.chipBg }]}>
                    <Text style={[styles.stopText, on && { color: kit.activeInk }]}>{t(key)}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {active && (
            <Text style={styles.quote} numberOfLines={1}>{t("builder.perPrompt", { price: usd(active.typicalMicros / 1_000_000) })}</Text>
          )}
        </View>
      </View>
    </LiquidGlass>
  );
}

const styles = StyleSheet.create({
  box: { padding: 12 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  input: { flex: 1, color: "#fff", fontSize: 16, lineHeight: 22, minHeight: 42, maxHeight: 132, paddingHorizontal: 4, paddingVertical: 10, textAlignVertical: "center" },
  dial: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 8 },
  stops: { flexDirection: "row", gap: 4 },
  stop: { borderRadius: 8, paddingHorizontal: 10, height: 30, justifyContent: "center" },
  stopText: { color: "#e4e4e7", fontSize: 12, fontWeight: "600" },
  quote: { color: "#c9c9ce", fontSize: 12, fontVariant: ["tabular-nums"] },
});
