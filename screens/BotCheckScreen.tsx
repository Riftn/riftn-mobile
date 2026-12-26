/**
 * riftn.com/botcheck: does an X account's engagement look real? One box takes a
 * handle (meter + reasons), a post link (that post's likes against its
 * replies), or two handles side by side. Same as web BotCheckPage.
 */
import React, { useEffect, useState } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import Icon from "../components/ui/Icon";
import { BotCheckCompare, BotCheckResult, INK, MUTED, useBotCheckText } from "../components/BotCheck/BotCheckResult";
import { KitButton, PageSection, useKitColors } from "../components/page/PageKit";
import { WEBSITE_LINK } from "../config/links";
import { BotCheckError, isPostLink, tidyQuery, useBotCheck, type CheckProblem } from "../libs/botcheck";
import { shareWithRef } from "../libs/shareRef";
import { ScreenNames } from "../navigation/ScreenNames";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

const PAGE_URL = `${WEBSITE_LINK}/botcheck`;
const PROBLEM_TEXT: Record<CheckProblem, string> = {
  input: "errInput", few: "errFew", busy: "errBusy", fast: "errFast", failed: "errFailed",
};

function Field({ value, onChange, onSubmit, label, placeholder }: { value: string; onChange: (v: string) => void; onSubmit: () => void; label: string; placeholder: string }) {
  const c = useKitColors();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onSubmit}
      accessibilityLabel={label}
      placeholder={placeholder}
      placeholderTextColor="rgba(255,255,255,0.6)"
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="off"
      returnKeyType="search"
      maxLength={200}
      style={[styles.field, { borderColor: c.hairline }]}
    />
  );
}

function Loading() {
  const tx = useBotCheckText();
  const c = useKitColors();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 12_000);
    return () => clearTimeout(timer);
  }, []);
  const bone = { backgroundColor: c.chipBg };
  return (
    <PageSection>
      <View style={[bone, styles.dialBone]} />
      <View style={styles.whoBone}>
        <View style={[bone, { width: 44, height: 44, borderRadius: 9 }]} />
        <View style={[bone, { width: 160, height: 16, borderRadius: 8 }]} />
      </View>
      <Text accessibilityLiveRegion="polite" style={[styles.small, { marginTop: 16 }]}>{tx(slow ? "loadingSlow" : "loading")}</Text>
    </PageSection>
  );
}

export default function BotCheckScreen() {
  const tx = useBotCheckText();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const q = tidyQuery(String(route.params?.q ?? ""));
  const vs = tidyQuery(String(route.params?.vs ?? ""));
  const [first, setFirst] = useState(q);
  const [second, setSecond] = useState(vs);
  const [comparing, setComparing] = useState(!!vs);
  const one = useBotCheck(q);
  const two = useBotCheck(vs);

  // A riftn.com/botcheck link opened over this screen changes the params: the boxes follow.
  useEffect(() => {
    setFirst(q);
    setSecond(vs);
    setComparing(!!vs);
  }, [q, vs]);

  const checks = vs ? [one, two] : [one];
  const failed = checks.find((check) => check.isError);
  const loading = !!q && !failed && checks.some((check) => check.isPending);
  const problem: CheckProblem = failed?.error instanceof BotCheckError ? failed.error.problem : "failed";
  const ready = !loading && !!first.trim() && (!comparing || !!second.trim());

  const retry = () => checks.forEach((check) => { if (check.isError) void check.refetch(); });
  const submit = () => {
    if (!ready) return;
    Keyboard.dismiss();
    const a = tidyQuery(first);
    const b = comparing ? tidyQuery(second) : "";
    if (a === q && b === vs) retry();
    else navigation.setParams({ q: a, vs: b || undefined });
  };
  /** A tap on a result opens on top, so Back returns to the check it came from. */
  const open = (next: string) => navigation.push(ScreenNames.BotCheck, { q: next });
  const share = () => {
    const query = [q && `q=${encodeURIComponent(q)}`, q && vs && `vs=${encodeURIComponent(vs)}`].filter(Boolean).join("&");
    const url = query ? `${PAGE_URL}?${query}` : PAGE_URL;
    void shareWithRef({ url, message: `${tx("shareText")} ${url}` }).catch(() => undefined);
  };

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader
        title={tx("title")}
        icon="botcheck"
        rightContent={
          <Pressable onPress={share} hitSlop={10} accessibilityRole="button" accessibilityLabel={tx("share")} style={styles.share}>
            <Icon name="Share2" size={18} color="#FFFFFF" />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }} keyboardShouldPersistTaps="handled">
        <PageSection>
          <Text style={styles.body}>{tx("intro")}</Text>
          <View style={comparing ? styles.formStacked : styles.form}>
            <Field value={first} onChange={setFirst} onSubmit={submit} label={tx("inputLabel")} placeholder={tx("placeholder")} />
            {comparing ? <Field value={second} onChange={setSecond} onSubmit={submit} label={tx("secondLabel")} placeholder={tx("secondPlaceholder")} /> : null}
            <KitButton label={tx(comparing ? "compare" : "check")} onPress={submit} disabled={!ready} />
          </View>
          <Pressable onPress={() => setComparing((on) => !on)} accessibilityRole="button" style={({ pressed }) => [styles.switch, { opacity: pressed ? 0.7 : 1 }]}>
            <Text style={styles.switchLabel}>{tx(comparing ? "compareRemove" : "compareAdd")}</Text>
          </Pressable>
        </PageSection>

        {loading ? <Loading /> : null}
        {failed ? (
          <PageSection>
            <Text accessibilityRole="alert" style={styles.body}>{tx(PROBLEM_TEXT[problem])}</Text>
            {problem === "input" || problem === "few" ? null : (
              <KitButton variant="quiet" label={tx("tryAgain")} onPress={retry} style={{ marginTop: 12, alignSelf: "flex-start" }} />
            )}
          </PageSection>
        ) : null}
        {!loading && !failed && one.data && vs && two.data ? (
          <BotCheckCompare a={one.data} b={two.data} onOpen={(handle) => open(`@${handle}`)} />
        ) : null}
        {!loading && !failed && one.data && !vs ? (
          <BotCheckResult check={one.data} single={isPostLink(q)} onOpenPost={(p) => open(`x.com/${p.author.handle}/status/${p.id}`)} />
        ) : null}

        <PageSection title={tx("howTitle")}>
          <View style={{ gap: 8 }}>
            {["how1", "how2", "how3", "how4"].map((key) => (
              <View key={key} style={{ flexDirection: "row", gap: 8 }}>
                <View style={styles.dot} />
                <Text style={[styles.small, { flex: 1 }]}>{tx(key)}</Text>
              </View>
            ))}
          </View>
        </PageSection>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  share: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  body: { fontSize: 14, lineHeight: 20, color: INK },
  small: { fontSize: 13, lineHeight: 18, color: MUTED },
  form: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 },
  formStacked: { gap: 8, marginTop: 12 },
  field: { flexGrow: 1, flexShrink: 1, minWidth: 0, height: 44, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 16, color: INK, backgroundColor: "rgba(255,255,255,0.07)" },
  switch: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", marginTop: 4, marginBottom: -8 },
  switchLabel: { fontSize: 13, fontWeight: "600", color: INK, textDecorationLine: "underline" },
  dialBone: { alignSelf: "center", width: 260, height: 130, borderTopLeftRadius: 130, borderTopRightRadius: 130 },
  whoBone: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 20 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 6, backgroundColor: MUTED },
});
