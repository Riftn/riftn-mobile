/**
 * Paste up to 50 friends' emails and send each a short invite carrying your
 * link, with a preview of the email first and a list of who joined. Limits are
 * the server's (50 a day, no re-invite inside 30 days, no existing accounts);
 * until the mailer is live the section shows a calm "coming shortly" state.
 *
 * Native twin of web src/components/app/affiliate/BulkInviteCard.tsx.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import SkeletonBlock from "../Feed/SkeletonBlock";
import { KitButton, PageEmpty, PageSection, useKitColors } from "../page/PageKit";
import { toastError, toastSuccess } from "../../libs/toast";
import { appLocale } from "../../libs/date.util";
import { useAppTheme } from "../../context/ThemeContext";
import {
  AFFILIATE_INVITE_MAX,
  loadAffiliateInvites,
  parseInvitePaste,
  sendAffiliateInvites,
  type AffiliateInviteSendResult,
  type AffiliateInviteState,
} from "../../libs/affiliate-invites";

const LIST_PAGE_SIZE = 10;

function shortDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleDateString(appLocale(), { day: "numeric", month: "short" });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export default function BulkInviteCard({ senderName, focusKey }: { senderName: string | null; focusKey: number }) {
  const { t, i18n } = useTranslation();
  const kit = useKitColors();
  // Status red is not a grey, so System Light leaves it alone: pick the ink that reads on white.
  const { isLight } = useAppTheme();
  const errorInk = isLight ? styles.errorLight : styles.error;
  const [state, setState] = useState<AffiliateInviteState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [text, setText] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<AffiliateInviteSendResult | null>(null);
  const [visible, setVisible] = useState(LIST_PAGE_SIZE);
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const next = await loadAffiliateInvites();
      if (id !== request.current) return;
      setState(next);
      setLoadFailed(false);
    } catch {
      if (id !== request.current) return;
      setLoadFailed(true);
    }
  }, []);

  // Reloads whenever the screen regains focus or is pulled to refresh.
  useEffect(() => {
    void load();
  }, [load, focusKey]);

  const parsed = useMemo(() => parseInvitePaste(text), [text]);
  const count = parsed.emails.length;
  const remaining = state?.remaining ?? 0;
  const tooMany = count > AFFILIATE_INVITE_MAX;
  const overToday = !tooMany && count > remaining;
  const name = senderName?.trim() || t("affiliateInvite.email.friend");
  const spinnerInk = kit.primaryMaterial ? kit.primaryInk : "#0B0B0C";

  const send = async () => {
    if (!count || tooMany || overToday || sending) return;
    setSending(true);
    setResult(null);
    try {
      const res = await sendAffiliateInvites(parsed.emails, i18n.language || "en");
      setResult(res);
      if (res.sent.length > 0) {
        toastSuccess(t("affiliateInvite.sentToast", { n: res.sent.length }));
        setText("");
        setShowPreview(false);
      }
      setState((s) => (s ? { ...s, remaining: res.remaining } : s));
      void load();
    } catch {
      toastError(t("affiliateInvite.sendFailed"));
      void load();
    } finally {
      setSending(false);
    }
  };

  const invites = state?.invites ?? [];
  const skippedCount = result?.skipped.length ?? 0;

  return (
    <PageSection title={t("affiliateInvite.title")}>
      <Text style={[styles.sub, styles.sectionSub]}>{t("affiliateInvite.subtitle", { max: AFFILIATE_INVITE_MAX })}</Text>

      {!state && !loadFailed ? (
        <SkeletonBlock style={styles.skeleton} />
      ) : loadFailed && !state ? (
        <PageEmpty
          icon="email"
          title={t("common.failedToLoad")}
          action={<KitButton variant="quiet" label={t("common.retry")} onPress={() => { setLoadFailed(false); void load(); }} />}
        />
      ) : state && !state.available ? (
        <PageEmpty icon="email" title={t("affiliateInvite.comingTitle")} body={t("affiliateInvite.comingBody")} />
      ) : state ? (
        <>
          <View style={styles.labelRow}>
            <Text style={styles.fieldLabel}>{t("affiliateInvite.fieldLabel")}</Text>
            <Text style={[styles.fieldLabel, tooMany && errorInk]}>
              {t("affiliateInvite.counter", { n: count, max: AFFILIATE_INVITE_MAX })}
            </Text>
          </View>
          <TextInput
            value={text}
            onChangeText={(v) => { setText(v); setResult(null); }}
            multiline
            textAlignVertical="top"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            placeholder={t("affiliateInvite.placeholder")}
            placeholderTextColor="#71717A"
            accessibilityLabel={t("affiliateInvite.fieldLabel")}
            style={styles.input}
          />

          <Text style={styles.sub}>
            {t("affiliateInvite.remaining", { n: remaining, max: state.limit })}
            {" · "}
            {t("affiliateInvite.rules")}
          </Text>
          {parsed.invalid.length > 0 && (
            <Text style={[styles.sub, errorInk]}>{t("affiliateInvite.invalid", { list: parsed.invalid.slice(0, 3).join(", ") })}</Text>
          )}
          {tooMany && <Text style={[styles.sub, errorInk]}>{t("affiliateInvite.tooMany", { max: AFFILIATE_INVITE_MAX })}</Text>}
          {overToday && (
            <Text style={[styles.sub, errorInk]}>
              {remaining > 0 ? t("affiliateInvite.overToday", { n: remaining }) : t("affiliateInvite.limitReached")}
            </Text>
          )}

          {showPreview && (
            <View className="dark-surface" style={styles.preview}>
              <Text style={styles.previewSubject}>
                <Text style={styles.previewSubjectLabel}>{t("affiliateInvite.subjectLabel")} </Text>
                {t("affiliateInvite.email.subject", { name })}
              </Text>
              <View style={styles.previewBody}>
                <Text style={styles.previewTitle}>{t("affiliateInvite.email.subject", { name })}</Text>
                <Text style={styles.previewText}>{t("affiliateInvite.email.lede", { name })}</Text>
                <Text style={styles.previewText}>{t("affiliateInvite.email.how")}</Text>
                <View style={styles.previewButton}>
                  <Text style={styles.previewButtonText}>{t("affiliateInvite.email.button")}</Text>
                </View>
                <Text style={styles.previewFine}>{t("affiliateInvite.email.linkLine")} riftn.com/r/…</Text>
                <Text style={styles.previewNote}>{t("affiliateInvite.email.footnote", { name })}</Text>
              </View>
            </View>
          )}

          <View style={styles.actions}>
            <KitButton
              variant="quiet"
              style={styles.action}
              label={showPreview ? t("affiliateInvite.hidePreview") : t("affiliateInvite.preview")}
              onPress={() => setShowPreview((v) => !v)}
            />
            <KitButton
              style={styles.action}
              label={t("affiliateInvite.send", { n: count })}
              icon={sending ? <ActivityIndicator size="small" color={spinnerInk} /> : undefined}
              disabled={sending || !count || tooMany || overToday}
              onPress={() => void send()}
            />
          </View>

          {result && (result.sent.length > 0 || skippedCount > 0) && (
            <Text style={styles.sub} accessibilityLiveRegion="polite">
              {t("affiliateInvite.resultLine", { sent: result.sent.length, skipped: skippedCount })}
              {skippedCount > 0 ? ` ${t("affiliateInvite.skippedWhy")}` : ""}
            </Text>
          )}

          <View style={styles.listHead}>
            <Text style={styles.listTitle}>{t("affiliateInvite.listTitle")}</Text>
            {state.total > 0 && (
              <Text style={styles.listMeta}>{t("affiliateInvite.listSummary", { joined: state.joined, total: state.total })}</Text>
            )}
          </View>
          {invites.length === 0 ? (
            <Text style={styles.sub}>{t("affiliateInvite.listEmpty")}</Text>
          ) : (
            <View style={styles.list}>
              {invites.slice(0, visible).map((row, i) => (
                <View key={`${row.email}:${row.sentAt}`} style={[styles.row, i > 0 && styles.rowDivider]}>
                  <Text style={styles.rowEmail} numberOfLines={1}>{row.email}</Text>
                  {row.joinedAt ? (
                    <Text style={styles.rowJoined}>{t("affiliateInvite.joinedOn", { date: shortDate(row.joinedAt) })}</Text>
                  ) : (
                    <Text style={styles.rowInvited}>{t("affiliateInvite.invitedOn", { date: shortDate(row.sentAt) })}</Text>
                  )}
                </View>
              ))}
            </View>
          )}
          {visible < invites.length && (
            <Pressable style={({ pressed }) => [styles.showMore, pressed && styles.pressed]} onPress={() => setVisible((v) => v + LIST_PAGE_SIZE)} accessibilityRole="button">
              <Text style={styles.showMoreText}>{t("affiliateInvite.showMore", { n: invites.length - visible })}</Text>
            </Pressable>
          )}
        </>
      ) : null}
    </PageSection>
  );
}

const styles = StyleSheet.create({
  sub: { color: "#A1A1AA", fontSize: 12.5, lineHeight: 18, marginTop: 8 },
  sectionSub: { marginTop: -6 },
  error: { color: "#F87171" },
  errorLight: { color: "#991B1B" },
  skeleton: { height: 148, borderRadius: 10, marginTop: 12, backgroundColor: "rgba(255,255,255,0.08)" },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12, marginBottom: 6 },
  fieldLabel: { color: "#A1A1AA", fontSize: 12, fontWeight: "600" },
  input: {
    minHeight: 112,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.06)",
    color: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  preview: { marginTop: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", borderRadius: 16, backgroundColor: "#000000", padding: 16 },
  previewSubject: { color: "#A1A1AA", fontSize: 12, lineHeight: 17 },
  previewSubjectLabel: { color: "#D4D4D8", fontWeight: "600" },
  previewBody: { marginTop: 12, paddingTop: 16, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.10)", alignItems: "center" },
  previewTitle: { color: "#FFFFFF", fontSize: 19, lineHeight: 25, fontWeight: "700", textAlign: "center" },
  previewText: { color: "#A1A1AA", fontSize: 13, lineHeight: 19, textAlign: "center", marginTop: 8 },
  previewButton: { backgroundColor: "#FFFFFF", borderRadius: 10, paddingHorizontal: 18, height: 42, justifyContent: "center", marginTop: 16 },
  previewButtonText: { color: "#000000", fontSize: 14, fontWeight: "600" },
  previewFine: { color: "#8A8A93", fontSize: 12, marginTop: 12, textAlign: "center" },
  previewNote: { color: "#8A8A93", fontSize: 11, lineHeight: 16, marginTop: 12, textAlign: "center" },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  action: { flex: 1 },
  listHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12, marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" },
  listTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  listMeta: { color: "#A1A1AA", fontSize: 12 },
  list: { marginTop: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", borderRadius: 10 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44, paddingHorizontal: 12, paddingVertical: 8 },
  rowDivider: { borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" },
  rowEmail: { flex: 1, color: "#E4E4E7", fontSize: 13 },
  rowJoined: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  rowInvited: { color: "#A1A1AA", fontSize: 12 },
  showMore: { alignItems: "center", justifyContent: "center", minHeight: 44, paddingVertical: 12, marginTop: 4 },
  pressed: { opacity: 0.85 },
  showMoreText: { color: "#A1A1AA", fontSize: 13, fontWeight: "600" },
});
