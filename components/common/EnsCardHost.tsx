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
import { Image, Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import PageContentSkeleton from "./PageContentSkeleton";
import { KitButton } from "../page/PageKit";
import { BrandMark } from "../ui/BrandMark";
import LoadErrorState from "../ui/LoadErrorState";
import { GITHUB_SVG_XML, TELEGRAM_SVG_XML, TWITTER_SVG_XML } from "../../config/socialIcons";
import { onwardChevron, useRtlRows } from "../../libs/rtl-rows";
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

/** The network's own mark: the plain "X" icon is the app's close cross. */
function Social({ mark, label, url }: { mark?: string; label: string; url: string }) {
  return (
    <TouchableOpacity onPress={() => void Linking.openURL(url)} activeOpacity={0.85} accessibilityRole="link" accessibilityLabel={label}>
      <View style={styles.social}>
        {mark ? <BrandMark xml={mark} size={13} color={INK} /> : <Icon name="Globe" size={14} color={INK} />}
        <Text style={styles.socialText} numberOfLines={1}>{label}</Text>
      </View>
    </TouchableOpacity>
  );
}

export function EnsCardSheet({ name, onClose }: { name: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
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
              <Text style={styles.address}>{shortAddress(card.address)}</Text>
            ) : null}
          </View>
        </View>

        {state.status === "loading" ? (
          <PageContentSkeleton section round count={2} style={{ paddingHorizontal: 0 }} />
        ) : state.status === "error" ? (
          <LoadErrorState compact onRetry={() => setAttempt((n) => n + 1)} />
        ) : !card ? (
          <Text style={styles.bio}>{t("ensCard.notFound", { defaultValue: "This name is not set up yet." })}</Text>
        ) : (
          <>
            {card.description ? <Text style={styles.bio}>{card.description}</Text> : null}
            {card.twitter || card.github || card.telegram || site ? (
              <View style={styles.socials}>
                {card.twitter ? <Social mark={TWITTER_SVG_XML} label={`@${card.twitter}`} url={`https://x.com/${card.twitter}`} /> : null}
                {card.github ? <Social mark={GITHUB_SVG_XML} label={card.github} url={`https://github.com/${card.github}`} /> : null}
                {card.telegram ? <Social mark={TELEGRAM_SVG_XML} label={card.telegram} url={`https://t.me/${card.telegram}`} /> : null}
                {card.url && site ? <Social label={site} url={card.url} /> : null}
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
                  <Icon name={onwardChevron(rtl)} size={18} color={MUTED} />
                </View>
              </TouchableOpacity>
            ) : null}
            <View style={styles.buttons}>
              <KitButton style={{ flex: 1 }} label={t("ensCard.copyAddress")} onPress={() => void copy()} />
              <KitButton style={{ flex: 1 }} variant="quiet" label={t("ensCard.openEns")}
                onPress={() => void Linking.openURL(`https://app.ens.domains/${encodeURIComponent(card.name)}`)} />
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
  address: { color: MUTED, fontSize: 13, fontWeight: "600", marginTop: 3 },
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
  buttons: { flexDirection: "row", gap: 8 },
});
