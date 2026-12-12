/**
 * Collected: every NFT a wallet holds on every chain (BNB, Base, Ethereum,
 * Polygon, Robinhood) in one grid, for the Wallet NFT section and the profile
 * Collected tab. Twin of riftn-web components/app/wallet/CollectedNfts.tsx.
 *
 * Market chains open the NFT sheet (sell, offers); Polygon opens on OpenSea.
 * On your own wallet, "Show on my profile" hides the tab from visitors
 * (customs.collectedVisibility, enforced by the API too).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import NftTile from "./NftTile";
import NftSheet from "./NftSheet";
import { GlowTabs } from "../ui/GlowTabs";
import CustomSwitch from "../ui/CustomSwitch";
import { KitButton, PageEmpty } from "../page/PageKit";
import { useWeb3Provider } from "../../hooks/use-web3";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import { DIGITAL_PURCHASES_ENABLED, useWebPurchaseLinkAllowed } from "../../config/storefront";
import { COLLECTED_CHAINS, COLLECTED_VISIBILITY_KEY, collectedIsPublic, useCollectedNfts } from "../../hooks/useCollectedNfts";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { AuthService } from "../../services/auth.service";
import { toastError } from "../../libs/toast";
import { CHAIN_LABEL, type CollectedNft, type NftTarget, type Signer } from "../../services/nft-market.service";

/** Chains the in-app sheet trades on; others open where they are listed. */
const TRADED = new Set([56, 8453, 1, 4663, 137]);
const OPENSEA_SLUG: Record<number, string> = { 137: "matic", 1: "ethereum", 8453: "base", 56: "bsc" };
const GAP = 10;

function HideSwitch() {
  const { t } = useTranslation();
  const user = useUser() as any;
  const { patchUser } = useAuthActions();
  const customs = useMemo(() => ((user?.customs ?? {}) as Record<string, string>), [user]);
  const [on, setOn] = useState(() => collectedIsPublic(customs));
  const [saving, setSaving] = useState(false);
  const save = useCallback(async (value: boolean) => {
    setOn(value);
    setSaving(true);
    const merged = { ...customs, [COLLECTED_VISIBILITY_KEY]: value ? "public" : "hidden" };
    try {
      patchUser(() => ({ customs: merged } as any)).catch(() => {});
      await AuthService.updateProfile({ customs: JSON.stringify(merged) } as any);
    } catch (error) {
      setOn(!value);
      patchUser(() => ({ customs } as any)).catch(() => {});
      toastError(error, t("settings.failedUpdateSetting"));
    } finally {
      setSaving(false);
    }
  }, [customs, patchUser, t]);
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchText}>
        <Text style={styles.switchTitle}>{t("collected.showOnProfile", { defaultValue: "Show on my profile" })}</Text>
        <Text style={styles.muted}>
          {on
            ? t("collected.showOnProfileOn", { defaultValue: "Anyone can see your NFTs in the Collected tab." })
            : t("collected.showOnProfileOff", { defaultValue: "Only you can see your Collected tab." })}
        </Text>
      </View>
      <CustomSwitch value={on} onValueChange={save} disabled={saving} accessibilityLabel={t("collected.showOnProfile", { defaultValue: "Show on my profile" })} />
    </View>
  );
}

const assetId = (n: CollectedNft) => `${n.chainId}:${n.contract.toLowerCase()}:${n.tokenId}`;

export default function CollectedGrid({ address, own, showSwitch, horizontalInset = 0 }: {
  address: string;
  /** The signed-in person is looking at their own wallet. */
  own: boolean;
  /** Show "Show on my profile" above the grid. */
  showSwitch?: boolean;
  /** Padding the parent already puts on each side, for the tile size. */
  horizontalInset?: number;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const q = useCollectedNfts(address);
  const [chain, setChain] = useState<string>("all");
  const [sheet, setSheet] = useState<NftTarget | null>(null);
  const { provider, account, chainId } = useWeb3Provider();
  const signer: Signer | null = useMemo(
    () => (provider && account ? { provider, account: account.toLowerCase(), chainId: Number(chainId) || 8453 } : null),
    [provider, account, chainId],
  );
  const openSignIn = useOpenSignIn();
  const linkOut = useWebPurchaseLinkAllowed();

  const chainsHeld = COLLECTED_CHAINS.filter((c) => q.items.some((n) => n.chainId === c));
  const storageKey = own && showSwitch ? `wallet-hidden-nfts:${address.toLowerCase()}` : "";
  const [editing, setEditing] = useState(false);
  const [visibility, setVisibility] = useState<{ key: string; hidden: string[] } | null>(null);
  useEffect(() => {
    setEditing(false);
    if (!storageKey) return;
    let active = true;
    const restore = async () => {
      let hidden: string[] = [];
      try {
        const saved = JSON.parse((await AsyncStorage.getItem(storageKey)) ?? "[]");
        if (Array.isArray(saved)) hidden = saved.filter(id => typeof id === "string");
      } catch { /* Corrupt or unavailable device storage. */ }
      if (active) setVisibility({ key: storageKey, hidden });
    };
    void restore();
    return () => { active = false; };
  }, [storageKey]);
  const canEdit = !!storageKey && visibility?.key === storageKey;
  const hidden = new Set(canEdit ? visibility.hidden : []);
  const toggle = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    const ids = [...next];
    setVisibility({ key: storageKey, hidden: ids });
    void AsyncStorage.setItem(storageKey, JSON.stringify(ids)).catch(error => toastError(error, t("settings.failedUpdateSetting")));
  };
  const selected = chain === "all" ? q.items : q.items.filter((n) => String(n.chainId) === chain);
  const shown = editing || !canEdit ? selected : selected.filter(n => !hidden.has(assetId(n)));

  const tile = Math.floor((width - horizontalInset * 2 - GAP) / 2);
  const rows: Array<[CollectedNft, CollectedNft | null]> = [];
  for (let i = 0; i < shown.length; i += 2) rows.push([shown[i], shown[i + 1] ?? null]);

  const open = (n: CollectedNft) => {
    if (TRADED.has(n.chainId)) {
      setSheet({ chainId: n.chainId, contract: n.contract, tokenId: n.tokenId, standard: n.standard, name: n.name, image: n.image, collectionName: n.collectionName, postTokenId: n.riftnPost ? n.tokenId : undefined } as NftTarget);
    } else {
      void Linking.openURL(`https://opensea.io/assets/${OPENSEA_SLUG[n.chainId] ?? "matic"}/${n.contract}/${n.tokenId}`);
    }
  };

  if (q.hidden && !own) {
    return (
      <PageEmpty
        icon="nfts"
        title={t("collected.private", { defaultValue: "Collected is private" })}
        body={t("collected.privateBody", { defaultValue: "This person keeps the NFTs they hold to themselves." })}
      />
    );
  }

  return (
    <View style={styles.wrap} testID="collected-nfts">
      {own && showSwitch ? <HideSwitch /> : null}
      {canEdit && q.items.length > 0 ? (
        <View style={styles.switchRow}>
          <Text style={styles.switchText}><Text style={styles.muted}>{t("wallet.title")} · {t("sessions.thisDevice", { defaultValue: "This device" })}</Text></Text>
          <KitButton variant="quiet" label={editing ? t("common.done") : t("common.edit")} onPress={() => setEditing(!editing)} />
        </View>
      ) : null}
      {chainsHeld.length > 1 ? (
        <GlowTabs
          value={chain}
          onChange={setChain}
          style={styles.tabs}
          tabs={[
            { id: "all", label: t("collected.all", { defaultValue: "All" }) },
            ...chainsHeld.map((c) => ({ id: String(c), label: CHAIN_LABEL[c] ?? String(c) })),
          ]}
        />
      ) : null}

      {q.isLoading ? (
        <View style={styles.center}><ActivityIndicator color="#aaa" /></View>
      ) : q.isError ? (
        <PageEmpty
          icon="nfts"
          title={t("collected.error", { defaultValue: "Could not read NFTs right now" })}
          action={<KitButton label={t("common.retry")} variant="quiet" onPress={() => { void q.refetch(); }} />}
        />
      ) : shown.length === 0 && selected.length > 0 ? null : shown.length === 0 ? (
        <PageEmpty
          icon="nfts"
          title={own ? t("collected.emptyOwn", { defaultValue: "No NFTs in your wallet yet" }) : t("collected.empty", { defaultValue: "No NFTs yet" })}
          body={t("collected.emptyBody", { defaultValue: "NFTs on BNB, Base, Ethereum, Polygon and Robinhood show up here." })}
        />
      ) : (
        rows.map(([a, b]) => (
          <View key={`${a.chainId}:${a.contract}:${a.tokenId}`} style={styles.row}>
            {[a, b].map((n, i) => n ? (
              <View key={assetId(n)} style={styles.spacer}>
              <NftTile
                artWidth={tile}
                name={n.name || `#${n.tokenId}`}
                collection={n.collectionName ?? CHAIN_LABEL[n.chainId]}
                image={n.image}
                postTokenId={n.riftnPost ? n.tokenId : undefined}
                chainId={n.chainId}
                badge={n.standard === "erc1155" && n.balance !== "1" ? `×${n.balance}` : null}
                onPress={() => editing && canEdit ? toggle(assetId(n)) : open(n)}
              />
              {editing && canEdit ? (
                <View style={styles.switchRow}>
                  <CustomSwitch value={!hidden.has(assetId(n))} onValueChange={() => toggle(assetId(n))} accessibilityLabel={n.name || `#${n.tokenId}`} />
                </View>
              ) : null}
              </View>
            ) : <View key={`spacer-${i}`} style={styles.spacer} />)}
          </View>
        ))
      )}

      {q.failed.length > 0 && !q.isLoading ? (
        <View style={styles.notice}>
          <Text style={[styles.muted, styles.noticeText]}>
            {t("collected.someFailed", { defaultValue: "Could not read {{chains}} right now.", chains: q.failed.map((c) => CHAIN_LABEL[c] ?? c).join(", ") })}
          </Text>
          <KitButton label={t("common.retry")} variant="quiet" onPress={() => { void q.refetch(); }} />
        </View>
      ) : null}

      {q.hasNextPage ? (
        <View style={styles.more}>
          <KitButton
            label={q.isFetchingNextPage ? "…" : t("collected.more", { defaultValue: "Show more" })}
            variant="quiet"
            disabled={q.isFetchingNextPage}
            onPress={() => { void q.fetchNextPage(); }}
          />
        </View>
      ) : null}

      <NftSheet
        target={sheet}
        onClose={() => setSheet(null)}
        onSignIn={() => { setSheet(null); openSignIn(); }}
        signer={signer}
        canTrade={DIGITAL_PURCHASES_ENABLED}
        linkOut={linkOut}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: GAP },
  tabs: { marginBottom: 2, marginLeft: -12 },
  row: { flexDirection: "row", gap: GAP },
  spacer: { flex: 1 },
  center: { paddingVertical: 40, alignItems: "center" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  switchText: { flex: 1, minWidth: 0, gap: 2 },
  switchTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  muted: { color: "#A1A1AA", fontSize: 12, lineHeight: 16 },
  notice: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  noticeText: { flex: 1 },
  more: { alignItems: "center", paddingTop: 2 },
});
