/**
 * "Translate to…": pick any language for one chat line.
 *
 * The hold menu closes as soon as a row is tapped, so the language sheet
 * cannot live inside it. It lives once at the app root and any chat opens it
 * with `openTranslateTo` (same pattern as MessageReportHost). Search on top,
 * your likely languages as big tiles, then every language, each with its own
 * name under it. Same picker as web (TranslateLanguagePicker).
 *
 * Dark values only: libs/jsx/tone flips them on the light themes.
 */
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import { useOpenedOnce } from "../ui/WhenOpened";
import { SUPPORTED_LANGUAGES } from "../../i18n";
import { getUserLanguage } from "../../services/translation.service";
import { searchTargets, suggestedTargets, targetLanguages, type TargetLanguage } from "../../libs/translate-targets";
import { baseLanguage } from "../../libs/read-languages";
import { translateDmTo, getDmTranslation, dmTranslatableText } from "../../libs/dm-translation-store";
import { targetLanguageLabel } from "../../libs/translate-target-label";
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface TranslateToRequest {
  /** The message id the translation is stored under. */
  id: string;
  content?: string | null;
}

type Listener = (request: TranslateToRequest) => void;
const listeners = new Set<Listener>();

export function openTranslateTo(request: TranslateToRequest): void {
  listeners.forEach((listener) => listener(request));
}

const INK = "#F4F4F5";
const MUTED = "rgba(244,244,245,0.72)";
const known = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

function Badge({ lang }: { lang: TargetLanguage }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText} numberOfLines={1}>{lang.mark}</Text>
    </View>
  );
}

export function TranslateToSheet({ request, onClose }: { request: TranslateToRequest | null; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const visible = !!request;
  const openedOnce = useOpenedOnce(visible);
  const [query, setQuery] = useState("");
  const [composeLang, setComposeLang] = useState<string | null>(null);
  // Keep the last request drawn while the sheet slides away.
  const [shown, setShown] = useState<TranslateToRequest | null>(request);
  useEffect(() => {
    if (request) {
      setShown(request);
      setQuery("");
      // The composer's Translate language (same key as web): one more likely pick.
      AsyncStorage.getItem("riftn.chat.translateTo").then((v) => setComposeLang(v), () => undefined);
    }
  }, [request]);

  const readerLang = getUserLanguage();
  const all = useMemo(() => targetLanguages(SUPPORTED_LANGUAGES, readerLang), [readerLang]);
  const byCode = useMemo(() => new Map(all.map((l) => [l.code, l])), [all]);
  const suggested = useMemo(
    () => suggestedTargets(known, readerLang, [composeLang]).map((c) => byCode.get(c)).filter((l): l is TargetLanguage => !!l),
    // Re-read the recent picks each time the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [readerLang, byCode, composeLang, shown],
  );
  const results = useMemo(() => searchTargets(all, SUPPORTED_LANGUAGES, query), [all, query]);
  if (!openedOnce || !shown) return null;

  const current = getDmTranslation(shown.id);
  const currentTo = current && current.status === "shown" ? current.to ?? null : null;
  const preview = dmTranslatableText(shown.content).trim();

  const pick = (code: string) => {
    const req = shown;
    onClose();
    void translateDmTo(req.id, req.content, code, (c) => targetLanguageLabel(c, i18n.language || readerLang));
  };

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent maxHeight="82%" blurIntensity={30}>
      <View style={styles.head}>
        <Text style={styles.title}>{t("dmTranslateTo.title", { defaultValue: "Translate to" })}</Text>
        {preview ? (
          <View style={styles.quote}>
            <View style={styles.quoteBar} />
            <Text style={styles.quoteText} numberOfLines={2}>{preview}</Text>
          </View>
        ) : null}
        <View style={styles.search}>
          <Icon name="Search" size={16} color={MUTED} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t("dmTranslateTo.search", { defaultValue: "Search languages" })}
            placeholderTextColor="rgba(244,244,245,0.6)"
            style={styles.input}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="go"
            onSubmitEditing={() => { if (results[0]) pick(results[0].code); }}
            testID="translate-to-search"
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery("")} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("sidebar.clearSearch", { defaultValue: "Clear search" })}>
              <Icon name="X" size={14} color={MUTED} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
      <SheetScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!query.trim() ? (
          <>
            <Text style={styles.label}>{t("dmTranslateTo.suggested", { defaultValue: "Suggested" })}</Text>
            <View style={styles.grid}>
              {suggested.map((lang, idx) => {
                const on = currentTo === lang.code;
                return (
                  <TouchableOpacity
                    key={lang.code}
                    onPress={() => pick(lang.code)}
                    activeOpacity={0.85}
                    style={styles.tileWrap}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    testID={`translate-to-tile-${lang.code}`}
                  >
                    <View style={[styles.tile, on && styles.tileOn]}>
                      <Badge lang={lang} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[styles.name, { fontWeight: "600" }]} numberOfLines={1}>{lang.name}</Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          {idx === 0 && baseLanguage(lang.code) === baseLanguage(readerLang)
                            ? t("dmTranslateTo.yours", { defaultValue: "Your language" })
                            : lang.nativeName}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={[styles.label, { marginTop: 14 }]}>{t("dmTranslateTo.all", { defaultValue: "All languages" })}</Text>
          </>
        ) : null}
        {results.map((lang) => (
          <TouchableOpacity
            key={lang.code}
            onPress={() => pick(lang.code)}
            activeOpacity={0.7}
            style={styles.row}
            accessibilityRole="button"
            testID={`translate-to-row-${lang.code}`}
          >
            <Badge lang={lang} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>{lang.name}</Text>
              {lang.nativeName !== lang.name ? <Text style={styles.sub} numberOfLines={1}>{lang.nativeName}</Text> : null}
            </View>
            {currentTo === lang.code ? <Icon name="Check" size={16} color={INK} /> : null}
          </TouchableOpacity>
        ))}
        {results.length === 0 ? (
          <Text style={[styles.sub, { textAlign: "center", paddingVertical: 24, fontSize: 13 }]}>
            {t("dmTranslateTo.none", { defaultValue: "No language found" })}
          </Text>
        ) : null}
      </SheetScrollView>
    </GlassModal>
  );
}

export default function TranslateToHost() {
  const [request, setRequest] = useState<TranslateToRequest | null>(null);
  useEffect(() => {
    const listener: Listener = (next) => setRequest(next);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  return <TranslateToSheet request={request} onClose={() => setRequest(null)} />;
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 10, gap: 12 },
  title: { color: INK, fontSize: 17, fontWeight: "700" },
  quote: { flexDirection: "row", gap: 10, alignItems: "stretch" },
  quoteBar: { width: 3, borderRadius: 2, backgroundColor: "rgba(244,244,245,0.35)" },
  quoteText: { flex: 1, color: MUTED, fontSize: 13, lineHeight: 18 },
  search: {
    flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 12, borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
  },
  input: { flex: 1, color: INK, fontSize: 15, paddingVertical: 0 },
  body: { paddingHorizontal: 12, paddingBottom: 24 },
  label: { color: MUTED, fontSize: 12, fontWeight: "600", paddingHorizontal: 4, paddingBottom: 6, paddingTop: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  tileWrap: { width: "48.8%" },
  tile: {
    flexDirection: "row", alignItems: "center", gap: 10, padding: 8, borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)",
  },
  tileOn: { backgroundColor: "rgba(255,255,255,0.16)", borderColor: "rgba(255,255,255,0.3)" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4, paddingVertical: 7 },
  badge: {
    width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.1)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
  },
  badgeText: { color: INK, fontSize: 11, fontWeight: "700", letterSpacing: 0.4 },
  name: { color: INK, fontSize: 14, fontWeight: "500", textAlign: "left" },
  // Left even for a right-to-left name (Arabic, Hebrew), so the column lines up.
  sub: { color: MUTED, fontSize: 12, marginTop: 1, textAlign: "left" },
});
