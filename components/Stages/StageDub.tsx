/**
 * Hear a stage in your own language: the sheet that shows the price before
 * anything starts, the strip while it runs, and the bill at the end.
 * The work itself is in libs/stage-dub.ts.
 */
import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { CoinAmount } from "../common/TokenAmount";
import { KitButton } from "../page/PageKit";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { useStages } from "../../context/StageContext";
import { APP_TOKENS_QUERY_KEY, useAppTokens } from "../../hooks/useAppTokens";
import { CAPTION_LANGUAGES, setCaptionLanguage, setShowCaptions, useCaptionLanguage } from "../../hooks/useStageCaptions";
import { openBuyTokens } from "../../libs/riftn-pay";
import { dismissStageDubBill, fetchStageDubQuote, getStageDub, payStageDubBill, startStageDub, stopStageDub, useStageDub } from "../../libs/stage-dub";

const languageName = (code: string | null) => CAPTION_LANGUAGES.find((l) => l.code === code)?.name ?? "";
/** Prices and balances are money: exact, never shortened. */
const exact = (amount: number) => Math.floor(amount).toLocaleString();

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowValue}>{children}</View>
    </View>
  );
}

/** The room covers the page the Tokens are bought on, so it steps aside first and keeps playing. */
function useBuyTokens(onClose: () => void) {
  const { isModalOpen, closeModal } = useStages();
  return () => {
    onClose();
    if (isModalOpen) closeModal();
    setTimeout(openBuyTokens, 350);
  };
}

export function StageDubSheet({ spaceId, visible, onClose }: { spaceId: string; visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const user = useUser();
  const { requireAuth } = useAuthActions();
  const reading = useCaptionLanguage();
  const { language: hearing, minutes, pricePerMinute, starting } = useStageDub();
  const [picked, setPicked] = useState<string | null>(null);
  const language = hearing ?? picked ?? reading;
  const signedIn = !!(user?.walletAddress || user?.address);
  const quote = useQuery({
    queryKey: ["stage-dub-quote", spaceId],
    queryFn: () => fetchStageDubQuote(spaceId),
    enabled: visible,
    staleTime: 60_000,
    retry: 1,
  });
  const { data: account } = useAppTokens(visible);
  const buy = useBuyTokens(onClose);
  const price = quote.data;
  const held = account ? Number(account.balance) : null;
  const short = !!price && held !== null && held < price.minimumDhb;

  const start = () => requireAuth(async () => {
    if (!language) return;
    // Lines are read out from their subtitles, so those come on in the same language.
    setCaptionLanguage(language);
    setShowCaptions(true);
    // Off this sheet once it is on, or when an unpaid bill takes its place.
    if (await startStageDub(language) || getStageDub().bill) onClose();
  });

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent scrollable>
      <View style={styles.body}>
        <Text style={styles.title}>{t("stageDub.title")}</Text>
        <Text style={styles.text}>{t("stageDub.intro")}</Text>
        <View style={styles.languages}>
          {CAPTION_LANGUAGES.map(({ code, name }) => {
            const on = code === language;
            return (
              <TouchableOpacity
                key={code}
                onPress={() => setPicked(code)}
                disabled={!!hearing || starting}
                hitSlop={{ top: 4, bottom: 4 }}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: !!hearing }}
                style={hearing && !on ? styles.dim : undefined}
              >
                {/* The fill is on a view inside: one on the key itself is repainted with the theme's material. */}
                <View style={[styles.chip, on && styles.chipOn]}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{name}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        {hearing ? (
          <>
            <Row label={t("stageDub.listened")}><Text style={styles.value}>{t("stageDub.minutes", { minutes })}</Text></Row>
            <Row label={t("stageDub.total")}><CoinAmount amount={exact(minutes * pricePerMinute)} style={styles.value} /></Row>
            <KitButton label={t("stageDub.stop")} onPress={() => { onClose(); stopStageDub(); }} style={styles.button} />
          </>
        ) : quote.isError ? (
          <>
            <Text style={styles.text}>{t("stageDub.loadFailed")}</Text>
            <KitButton label={t("common.retry")} variant="quiet" onPress={() => { void quote.refetch(); }} style={styles.button} />
          </>
        ) : (
          <>
            <Row label={t("stageDub.perMinute")}>
              {price ? <CoinAmount amount={exact(price.pricePerMinuteDhb)} style={styles.value} /> : <ActivityIndicator size="small" color="#A1A1AA" />}
            </Row>
            {signedIn && (
              <Row label={t("stageDub.yourTokens")}>
                {held === null ? <Text style={styles.value}>–</Text> : <CoinAmount amount={exact(held)} style={styles.value} />}
              </Row>
            )}
            <Text style={styles.note}>
              {t("stageDub.howItWorks")} {t("stageDub.again")}
              {price && !price.clonedVoice ? ` ${t("stageDub.standardVoice")}` : ""}
            </Text>
            {short && <Text style={styles.warning}>{t("stageDub.needMinimum", { amount: exact(price.minimumDhb) })}</Text>}
            {short ? (
              <KitButton label={t("badgeShowcase.buyTokens")} onPress={buy} style={styles.button} />
            ) : (
              <KitButton
                label={price ? t("stageDub.start", { amount: exact(price.pricePerMinuteDhb) }) : t("common.loading")}
                disabled={!price || !language || starting}
                icon={starting ? <ActivityIndicator size="small" color="#71717A" /> : undefined}
                onPress={() => { void start(); }}
                fit
                style={styles.button}
              />
            )}
          </>
        )}
      </View>
    </GlassModal>
  );
}

/** In the room while it runs: the language, what it has come to so far, and Stop. */
export function StageDubStrip() {
  const { t } = useTranslation();
  const { language, minutes, pricePerMinute } = useStageDub();
  if (!language) return null;
  return (
    <View style={styles.strip} accessibilityLiveRegion="polite">
      <Icon name="Headphones" size={18} color="#FFFFFF" />
      <Text style={styles.stripText} numberOfLines={1}>{t("stageDub.hearing", { language: languageName(language) })}</Text>
      <Text style={styles.stripMeta}>{t("stageDub.minutes", { minutes })}</Text>
      <CoinAmount amount={exact(minutes * pricePerMinute)} size={13} style={styles.stripMeta} />
      <TouchableOpacity onPress={stopStageDub} hitSlop={6} accessibilityRole="button" style={styles.stripStop}>
        <Text style={styles.stripStopText}>{t("stageDub.stop")}</Text>
      </TouchableOpacity>
    </View>
  );
}

/** The one moment Tokens move: after listening stops, and only when they press Pay. */
export function StageDubBillSheet() {
  const { t } = useTranslation();
  const { bill, paying } = useStageDub();
  const queryClient = useQueryClient();
  const { data: account } = useAppTokens(!!bill);
  const buy = useBuyTokens(dismissStageDubBill);
  // Keeps its words while the sheet slides away.
  const last = React.useRef(bill);
  if (bill) last.current = bill;
  const shown = bill ?? last.current;
  // iPhone won't open a sheet while the one before it (or the room) is still
  // closing, so the bill waits for that to finish.
  const [settled, setSettled] = useState(false);
  const due = !!bill;
  useEffect(() => {
    if (!due) { setSettled(false); return; }
    const timer = setTimeout(() => setSettled(true), 400);
    return () => clearTimeout(timer);
  }, [due]);
  const short = !!shown && !!account && Number(account.balance) < shown.owed;
  const pay = async () => {
    if (await payStageDubBill()) void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
  };
  return (
    <GlassModal visible={due && settled} onClose={dismissStageDubBill} presentation="bottom" dragFromContent dismissible={!paying}>
      {shown && (
        <View style={styles.body}>
          <Text style={styles.title}>{t("stageDub.billTitle")}</Text>
          <View>
            <Row label={t("stageDub.listened")}><Text style={styles.value}>{t("stageDub.minutes", { minutes: shown.minutes })}</Text></Row>
            <Row label={t("stageDub.total")}><CoinAmount amount={exact(shown.owed)} style={styles.value} /></Row>
            {account && <Row label={t("stageDub.yourTokens")}><CoinAmount amount={exact(Number(account.balance))} style={styles.value} /></Row>}
          </View>
          <Text style={styles.note}>{t("stageDub.billNote")}</Text>
          <View style={styles.actions}>
            <KitButton label={t("stageDub.notNow")} variant="quiet" disabled={paying} onPress={dismissStageDubBill} fit style={styles.action} />
            {short ? (
              <KitButton label={t("badgeShowcase.buyTokens")} onPress={buy} fit style={styles.action} />
            ) : (
              <KitButton
                label={t("stageDub.pay", { amount: exact(shown.owed) })}
                disabled={paying}
                icon={paying ? <ActivityIndicator size="small" color="#71717A" /> : undefined}
                onPress={() => { void pay(); }}
                fit
                style={styles.action}
              />
            )}
          </View>
        </View>
      )}
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 12 },
  title: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  text: { color: "#D4D4D8", fontSize: 14, lineHeight: 20 },
  note: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  warning: { color: "#FFFFFF", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  languages: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { height: 36, justifyContent: "center", paddingHorizontal: 12, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  chipOn: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  chipText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  chipTextOn: { color: "#0B0B0C" },
  dim: { opacity: 0.45 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 40, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.14)" },
  rowLabel: { color: "#D4D4D8", fontSize: 14, flexShrink: 1 },
  rowValue: { flexDirection: "row", alignItems: "center" },
  value: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  button: { marginTop: 4 },
  actions: { flexDirection: "row", gap: 8, marginTop: 4 },
  action: { flex: 1 },
  strip: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, marginTop: 8, paddingLeft: 12, paddingRight: 6, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  stripText: { flex: 1, color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  stripMeta: { color: "rgba(255,255,255,0.76)", fontSize: 13 },
  stripStop: { minHeight: 36, justifyContent: "center", paddingHorizontal: 8 },
  stripStopText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
});
