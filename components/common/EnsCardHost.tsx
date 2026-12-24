/**
 * The card for a .eth name written in a chat, DM or comment.
 *
 * A name inside a line of text cannot hold a sheet, so the sheet lives once at
 * the app root and any text opens it with `openEnsCard(name)` (same pattern as
 * TranslateToHost). It shows what the name's holder published on Ethereum
 * (picture, bio, site, X, GitHub, Telegram) and the Riftn account behind the
 * address, if there is one. Same card as web EnsCardPanel.
 *
 * Dark values only: libs/jsx/tone flips them on the light themes.
 */
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { useOpenedOnce } from "../ui/WhenOpened";
import { ensService, type EnsCard } from "../../services/ens.service";
import { shortAddress } from "../../libs/ens-names";
import { openInApp } from "../../libs/links.utils";
import { toastSuccess } from "../../libs/toast";
import { onEnsCardOpen } from "../../libs/ens-card-events";

export { openEnsCard } from "../../libs/ens-card-events";

const INK = "#F4F4F5";
const MUTED = "rgba(244,244,245,0.74)";

/** Cards already read this session; the server keeps them a day anyway. */
const cards = new Map<string, EnsCard | null>();

type State = { status: "loading" } | { status: "error" } | { status: "ready"; card: EnsCard | null };

function useCard(name: string | null, attempt: number): State {
  const [state, setState] = useState<State>({ status: "loading" });
  useEffect(() => {
    if (!name) return;
    if (cards.has(name)) {
      setState({ status: "ready", card: cards.get(name) ?? null });
      return;
    }
    let live = true;
    setState({ status: "loading" });
    ensService.card(name).then(
      (card) => {
        cards.set(name, card);
        if (live) setState({ status: "ready", card });
      },
      () => { if (live) setState({ status: "error" }); },
    );
    return () => { live = false; };
  }, [name, attempt]);
  return state;
}

function Avatar({ uri, letter, size }: { uri?: string | null; letter: string; size: number }) {
  const [broken, setBroken] = useState(false);
  const radius = Math.round(size * 0.2);
  if (uri && !broken) {
    return <Image source={{ uri }} onError={() => setBroken(true)} style={{ width: size, height: size, borderRadius: radius, backgroundColor: "rgba(255,255,255,0.1)" }} />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: INK, fontWeight: "700", fontSize: Math.round(size * 0.5) }}>{letter.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

function Social({ icon, label, url }: { icon: React.ComponentProps<typeof Icon>["name"]; label: string; url: string }) {
  return (
    <TouchableOpacity onPress={() => void Linking.openURL(url)} activeOpacity={0.85} accessibilityRole="link" accessibilityLabel={label}>
      <View style={styles.social}>
        <Icon name={icon} size={14} color={INK} />
        <Text style={styles.socialText} numberOfLines={1}>{label}</Text>
      </View>
    </TouchableOpacity>
  );
}

export function EnsCardSheet({ name, onClose }: { name: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const visible = !!name;
  const openedOnce = useOpenedOnce(visible);
  // Keep the last name drawn while the sheet slides away.
  const [shown, setShown] = useState<string | null>(name);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { if (name) setShown(name); }, [name]);
  const state = useCard(shown, attempt);
  if (!openedOnce || !shown) return null;

  const card = state.status === "ready" ? state.card : null;
  const copy = async () => {
    if (!card) return;
    await Clipboard.setStringAsync(card.address);
    toastSuccess(t("ensCard.copied", { defaultValue: "Address copied" }));
  };
  const site = card?.url ? card.url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "") : null;

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent maxHeight="82%" blurIntensity={30}>
      <View style={styles.body} testID="ens-card-sheet">
        <View style={styles.head}>
          <Avatar uri={card?.avatar} letter={shown.charAt(0)} size={56} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name} numberOfLines={1}>{card?.name ?? shown}</Text>
            {card ? (
              <TouchableOpacity onPress={() => void copy()} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("ensCard.copyAddress", { defaultValue: "Copy address" })}>
                <View style={styles.addressRow}>
                  <Text style={styles.address}>{shortAddress(card.address)}</Text>
                  <Icon name="Copy" size={13} color={MUTED} />
                </View>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {state.status === "loading" ? (
          <View style={styles.center}><ActivityIndicator color={INK} /></View>
        ) : state.status === "error" ? (
          <View style={{ gap: 12 }}>
            <Text style={styles.bio}>{t("ensCard.unavailable", { defaultValue: "Could not load this name. Try again." })}</Text>
            <TouchableOpacity onPress={() => setAttempt((n) => n + 1)} activeOpacity={0.85} accessibilityRole="button">
              <View style={[styles.button, styles.quiet]}><Text style={styles.quietText}>{t("ensCard.retry", { defaultValue: "Try again" })}</Text></View>
            </TouchableOpacity>
          </View>
        ) : !card ? (
          <Text style={styles.bio}>{t("ensCard.notFound", { defaultValue: "This name is not set up yet." })}</Text>
        ) : (
          <>
            {card.description ? <Text style={styles.bio}>{card.description}</Text> : null}
            {card.twitter || card.github || card.telegram || site ? (
              <View style={styles.socials}>
                {card.twitter ? <Social icon="X" label={`@${card.twitter}`} url={`https://x.com/${card.twitter}`} /> : null}
                {card.github ? <Social icon="Link" label={card.github} url={`https://github.com/${card.github}`} /> : null}
                {card.telegram ? <Social icon="Send" label={card.telegram} url={`https://t.me/${card.telegram}`} /> : null}
                {card.url && site ? <Social icon="Globe" label={site} url={card.url} /> : null}
              </View>
            ) : null}
            {card.account ? (
              <TouchableOpacity
                onPress={() => { onClose(); void openInApp(`https://riftn.com/@${card.account!.username}`); }}
                activeOpacity={0.85}
                accessibilityRole="button"
                testID="ens-card-account"
              >
                <View style={styles.account}>
                  <Avatar uri={card.account.avatar} letter={card.account.displayName || card.account.username} size={28} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.accountName} numberOfLines={1}>{card.account.displayName || card.account.username}</Text>
                    <Text style={styles.accountSub} numberOfLines={1}>{t("ensCard.onRiftn", { defaultValue: "On Riftn" })} · @{card.account.username}</Text>
                  </View>
                  <Text style={styles.accountAction}>{t("ensCard.viewProfile", { defaultValue: "View profile" })}</Text>
                </View>
              </TouchableOpacity>
            ) : null}
            <View style={styles.buttons}>
              <TouchableOpacity style={{ flex: 1 }} onPress={() => void copy()} activeOpacity={0.85} accessibilityRole="button">
                <View style={[styles.button, styles.primary]}>
                  <Icon name="Copy" size={16} color="#111114" />
                  <Text style={styles.primaryText}>{t("ensCard.copyAddress", { defaultValue: "Copy address" })}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity style={{ flex: 1 }} onPress={() => void Linking.openURL(`https://app.ens.domains/${encodeURIComponent(card.name)}`)} activeOpacity={0.85} accessibilityRole="link">
                <View style={[styles.button, styles.quiet]}>
                  <Icon name="ExternalLink" size={16} color={INK} />
                  <Text style={styles.quietText}>{t("ensCard.openEns", { defaultValue: "Open on ENS" })}</Text>
                </View>
              </TouchableOpacity>
            </View>
            <View style={styles.meta}>
              <Icon name="ShieldCheck" size={12} color={MUTED} />
              <Text style={styles.metaText}>{t("ensCard.checked", { defaultValue: "Checked on Ethereum" })}</Text>
            </View>
          </>
        )}
      </View>
    </GlassModal>
  );
}

export default function EnsCardHost() {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => onEnsCardOpen(setName), []);
  return <EnsCardSheet name={name} onClose={() => setName(null)} />;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 28, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { color: INK, fontSize: 18, fontWeight: "700" },
  addressRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 },
  address: { color: MUTED, fontSize: 13, fontWeight: "600" },
  center: { paddingVertical: 20, alignItems: "center" },
  bio: { color: INK, fontSize: 13.5, lineHeight: 19 },
  socials: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  social: {
    flexDirection: "row", alignItems: "center", gap: 6, height: 28, paddingHorizontal: 10, borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)",
  },
  socialText: { color: INK, fontSize: 12, fontWeight: "600", maxWidth: 180 },
  account: {
    flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.14)",
  },
  accountName: { color: INK, fontSize: 13.5, fontWeight: "700" },
  accountSub: { color: MUTED, fontSize: 12 },
  accountAction: { color: INK, fontSize: 13, fontWeight: "600" },
  buttons: { flexDirection: "row", gap: 8 },
  button: { height: 42, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  primary: { backgroundColor: "#FFFFFF" },
  primaryText: { color: "#111114", fontSize: 14, fontWeight: "600" },
  quiet: { backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  quietText: { color: INK, fontSize: 14, fontWeight: "600" },
  meta: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  metaText: { color: MUTED, fontSize: 11.5 },
});
