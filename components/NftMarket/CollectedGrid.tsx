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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import NftTile from "./NftTile";
import NftSheet from "./NftSheet";
import { ChipRow, MarketChip } from "./MarketChips";
import { ActionRow } from "../Fractions/FractionActionsSheet";
import { FractionSheet } from "../Fractions/SheetParts";
import { GlowTabs } from "../ui/GlowTabs";
import CustomSwitch from "../ui/CustomSwitch";
import { KitButton, PageEmpty, PageTabs, ScenePane } from "../page/PageKit";
import Icon from "../ui/Icon";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { useWeb3Provider } from "../../hooks/use-web3";
import { useOpenSignIn } from "../../hooks/useOpenSignIn";
import { DIGITAL_PURCHASES_ENABLED, useWebPurchaseLinkAllowed } from "../../config/storefront";
import { COLLECTED_CHAINS, COLLECTED_VISIBILITY_KEY, collectedIsPublic, useCollectedNfts } from "../../hooks/useCollectedNfts";
import { useFractionPortfolio } from "../../hooks/useFractionPortfolio";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { AuthService } from "../../services/auth.service";
import { nftKey, type NftAsk } from "../../libs/my-asks";
import { cardKey } from "../../libs/hidden-cards";
import { formatCount } from "../../libs/format-count";
import { toastError } from "../../libs/toast";
import { supabase } from "../../services/supabase";
import { withWalletHeader } from "../../libs/supabase-wallet-client";
import { saveAccountPrefs } from "../../libs/feed-interests";
import { CHAIN_LABEL, isSpamNft, type CollectedNft, type NftTarget, type Signer } from "../../services/nft-market.service";
import PageContentSkeleton from "../common/PageContentSkeleton";

/** Chains the in-app sheet trades on; others open where they are listed. */
const TRADED = new Set([56, 8453, 1, 4663, 137]);
const OPENSEA_SLUG: Record<number, string> = { 137: "matic", 1: "ethereum", 8453: "base", 56: "bsc" };
const GAP = 10;
/** Tiles per row, and full rows shown before "Show more". */
const COLUMNS = 2;
const PREVIEW_ROWS = 3;

function HideSwitch({ hint }: { hint?: string }) {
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
          {hint ? ` ${hint}` : null}
        </Text>
      </View>
      <CustomSwitch value={on} onValueChange={save} disabled={saving} accessibilityLabel={t("collected.showOnProfile", { defaultValue: "Show on my profile" })} />
    </View>
  );
}

const assetId = (n: CollectedNft) => nftKey(n);

/**
 * NFTs hidden from the wallet grid, saved on the account (synced preferences
 * blob) so every device shows the same picks. Wallet address (lowercase) ->
 * hidden asset ids. Same key and shape as riftn-web CollectedNfts.tsx.
 */
const HIDDEN_NFTS_PREF = "walletHiddenNfts";
/** Wallet grid order the owner picked; same key as riftn-web. */
const NFT_SORT_PREF = "walletNftSort";
type NftSort = "newest" | "oldest";
type HiddenNftsMap = Record<string, string[]>;

function cleanHiddenIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string"))] : [];
}

function cleanHiddenMap(value: unknown): HiddenNftsMap {
  const map: HiddenNftsMap = {};
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, ids] of Object.entries(value as Record<string, unknown>)) map[key] = cleanHiddenIds(ids);
  }
  return map;
}

/** Bigger token id first; ids are decimal strings of any length. */
function tokenIdDesc(a: string, b: string): number {
  const x = a.replace(/^0+/, ""), y = b.replace(/^0+/, "");
  if (x.length !== y.length) return y.length - x.length;
  return x < y ? 1 : x > y ? -1 : 0;
}

function mintTime(n: CollectedNft): number | null {
  const at = n.mintedAt ? Date.parse(n.mintedAt) : NaN;
  return Number.isFinite(at) ? at : null;
}

/** Newest minted first (same order as web): mint time, else latest token id per collection. */
function newestMintedFirst(items: CollectedNft[]): CollectedNft[] {
  const firstSeen = new Map<string, number>();
  items.forEach((n, i) => {
    const key = `${n.chainId}:${n.contract.toLowerCase()}`;
    if (!firstSeen.has(key)) firstSeen.set(key, i);
  });
  return [...items].sort((a, b) => {
    const ta = mintTime(a), tb = mintTime(b);
    if (ta !== null && tb !== null && ta !== tb) return tb - ta;
    if (ta !== null && tb === null) return -1;
    if (ta === null && tb !== null) return 1;
    const ca = `${a.chainId}:${a.contract.toLowerCase()}`, cb = `${b.chainId}:${b.contract.toLowerCase()}`;
    if (ca !== cb) return (firstSeen.get(ca) ?? 0) - (firstSeen.get(cb) ?? 0);
    return tokenIdDesc(a.tokenId, b.tokenId);
  });
}

/** Oldest minted first; NFTs without a mint time follow, lowest token id first. */
function oldestMintedFirst(items: CollectedNft[]): CollectedNft[] {
  const newest = newestMintedFirst(items);
  const timed = newest.filter((n) => mintTime(n) !== null).reverse();
  const untimed = newest.filter((n) => mintTime(n) === null).reverse();
  return [...timed, ...untimed];
}

export default function CollectedGrid({ address, own, showSwitch, profileHint, quickRemove, manage, skip, asks, waiting, horizontalInset = 0 }: {
  address: string;
  /** The signed-in person is looking at their own wallet. */
  own: boolean;
  /** Show "Show on my profile" above the grid. */
  showSwitch?: boolean;
  profileHint?: string;
  /** An X on every shown NFT, outside the editor too, to take it off the list in one tap. */
  quickRemove?: boolean;
  /** My collection: All / Hidden chips on top and a menu on each NFT to hide it or bring it back. */
  manage?: boolean;
  /** Leaves these out unless they are for sale, as `chainId:tokenId` of Riftn posts (the ones held as fractions). */
  skip?: Set<string>;
  /** What is for sale, by nftKey: its price goes on the picture, and with `manage` it gets its own chips. */
  asks?: Map<string, NftAsk>;
  /** The lists that decide what belongs here are still loading: keep the placeholders until they land. */
  waiting?: boolean;
  /** Padding the parent already puts on each side, for the tile size. */
  horizontalInset?: number;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const q = useCollectedNfts(address);
  const loading = q.isLoading || !!waiting;
  const [chain, setChain] = useState<string>("all");
  const [sheet, setSheet] = useState<NftTarget | null>(null);
  const { provider, account, chainId } = useWeb3Provider();
  const signer: Signer | null = useMemo(
    () => (provider && account ? { provider, account: account.toLowerCase(), chainId: Number(chainId) || 8453 } : null),
    [provider, account, chainId],
  );
  const openSignIn = useOpenSignIn();
  const linkOut = useWebPurchaseLinkAllowed();

  const held = useMemo(
    () => (skip?.size ? q.items.filter((n) => !n.riftnPost || !skip.has(cardKey(n)) || asks?.has(nftKey(n))) : q.items),
    [q.items, skip, asks],
  );
  // The wallet keeps whole NFTs and posts held as fractions in one grid; these
  // chips split it the way NFTs & Fractions does, so both pages give the same numbers.
  const inWallet = own && !!showSwitch;
  const { data: positions } = useFractionPortfolio(address, { enabled: inWallet, includeWallet: true });
  const asFractions = useMemo(() => new Set((positions ?? []).map((p) => cardKey(p))), [positions]);
  const isFraction = (n: CollectedNft) => n.riftnPost && asFractions.has(cardKey(n));
  const [kind, setKind] = useState<"all" | "nfts" | "fractions">("all");
  // Airdropped spam stays out of the grid until the owner asks to see it: the
  // flag now and then catches a real collection, so it is never just dropped.
  const [showSpam, setShowSpam] = useState(false);
  const spamCount = useMemo(() => held.filter(isSpamNft).length, [held]);
  const items = useMemo(() => (showSpam ? held : held.filter((n) => !isSpamNft(n))), [held, showSpam]);
  const chainsHeld = COLLECTED_CHAINS.filter((c) => items.some((n) => n.chainId === c));
  const [list, setList] = useState<"all" | "sale" | "unsold" | "hidden">("all");
  const onHidden = !!manage && list === "hidden";
  /** The NFT whose menu is open. */
  const [menu, setMenu] = useState<CollectedNft | null>(null);
  const storageKey = own && (showSwitch || manage) ? `wallet-hidden-nfts:${address.toLowerCase()}` : "";
  const user = useUser() as any;
  const me = ((user?.walletAddress || user?.address || "") as string).toLowerCase();
  const [editing, setEditing] = useState(false);
  const [visibility, setVisibility] = useState<{ key: string; hidden: string[] } | null>(null);
  const [sort, setSort] = useState<NftSort>("newest");
  const sortPicked = useRef(false);
  const pickSort = (next: NftSort) => {
    sortPicked.current = true;
    setSort(next);
    if (me) void saveAccountPrefs(me, { [NFT_SORT_PREF]: next }).catch(() => { /* kept for this session */ });
  };
  // The account's saved map, so a save keeps the other wallets' picks.
  const remoteHidden = useRef<HiddenNftsMap>({});
  const saveHidden = useCallback((ids: string[]) => {
    if (!me) return;
    remoteHidden.current = { ...remoteHidden.current, [address.toLowerCase()]: ids };
    void saveAccountPrefs(me, { [HIDDEN_NFTS_PREF]: remoteHidden.current }).catch(() => { /* the device copy stands */ });
  }, [me, address]);
  useEffect(() => {
    setEditing(false);
    if (!storageKey) return;
    let active = true;
    const addr = address.toLowerCase();
    const restore = async () => {
      let hidden: string[] = [];
      try {
        const saved = JSON.parse((await AsyncStorage.getItem(storageKey)) ?? "[]");
        if (Array.isArray(saved)) hidden = saved.filter(id => typeof id === "string");
      } catch { /* Corrupt or unavailable device storage. */ }
      if (!active) return;
      setVisibility({ key: storageKey, hidden });
      if (!me) return;
      try {
        const { data, error } = await withWalletHeader(
          supabase.from("user_display_preferences").select("preferences").eq("wallet_address", me).maybeSingle(),
          me,
        );
        if (!active || error) return;
        const prefs = (data as { preferences?: Record<string, unknown> } | null)?.preferences ?? {};
        if (!sortPicked.current) setSort(prefs[NFT_SORT_PREF] === "oldest" ? "oldest" : "newest");
        const map = cleanHiddenMap(prefs[HIDDEN_NFTS_PREF]);
        remoteHidden.current = map;
        if (addr in map) {
          setVisibility({ key: storageKey, hidden: map[addr] });
          void AsyncStorage.setItem(storageKey, JSON.stringify(map[addr])).catch(() => {});
        } else if (hidden.length) {
          // Picks made on this phone before they were saved to the account.
          saveHidden(hidden);
        }
      } catch { /* the device copy stands */ }
    };
    void restore();
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, me]);
  const canEdit = !!storageKey && visibility?.key === storageKey;
  const editable = canEdit && !manage && items.length > 0;
  const hidden = new Set(canEdit ? visibility.hidden : []);
  const toggle = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    const ids = [...next];
    setVisibility({ key: storageKey, hidden: ids });
    void AsyncStorage.setItem(storageKey, JSON.stringify(ids)).catch(error => toastError(error, t("settings.failedUpdateSetting")));
    saveHidden(ids);
  };
  const order: NftSort = canEdit ? sort : "newest";
  const sorted = useMemo(() => (order === "oldest" ? oldestMintedFirst : newestMintedFirst)(items), [items, order]);
  const inList = editing || !canEdit ? sorted : sorted.filter((n) => hidden.has(assetId(n)) === onHidden);
  const fractionCount = inWallet ? inList.filter(isFraction).length : 0;
  const nftCount = inList.length - fractionCount;
  const split = inWallet && fractionCount > 0 && nftCount > 0;
  const ofKind = split && kind !== "all" ? sorted.filter((n) => isFraction(n) === (kind === "fractions")) : sorted;
  const selected = chain === "all" ? ofKind : ofKind.filter((n) => String(n.chainId) === chain);
  const inView = editing || !canEdit ? selected : selected.filter(n => hidden.has(assetId(n)) === onHidden);
  const onSale = manage && !loading && asks?.size ? items.filter((n) => asks.has(assetId(n)) && !hidden.has(assetId(n))).length : 0;
  // The last one sold takes its chips with it.
  const saleList = onSale > 0 && (list === "sale" || list === "unsold") ? list : null;
  const shown = saleList ? inView.filter((n) => !!asks?.has(assetId(n)) === (saleList === "sale")) : inView;

  // Preview is always whole rows: COLUMNS x PREVIEW_ROWS, then a row block per "Show more".
  const [blocks, setBlocks] = useState(1);
  useEffect(() => { setBlocks(1); }, [chain, kind, address, list]);
  const limit = COLUMNS * PREVIEW_ROWS * blocks;
  const visible = editing ? shown : shown.slice(0, limit);
  const moreLeft = !editing && shown.length > limit;
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, isLoading: firstLoad, fetchNextPage } = q;
  // Something for sale can sit on a later page, and its price and chips have to show from the start.
  const saleUnread = useMemo(() => {
    if (!manage || !asks?.size || !hasNextPage) return false;
    const read = new Set(q.items.map(assetId));
    return [...asks.keys()].some((key) => !read.has(key));
  }, [manage, asks, hasNextPage, q.items]);
  // Pages from the API can be short (or mostly hidden picks): keep reading until the preview is full.
  // The editor and oldest-first need every page to put them in order, the wallet to count them.
  useEffect(() => {
    if (q.retryPage || firstLoad || !hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
    if (editing || order === "oldest" || inWallet || saleUnread || shown.length < limit) void fetchNextPage();
  }, [q.retryPage, firstLoad, hasNextPage, isFetchingNextPage, isFetchNextPageError, editing, order, inWallet, saleUnread, shown.length, limit, fetchNextPage]);
  const showMore = () => {
    if (moreLeft || hasNextPage) setBlocks((b) => b + 1);
  };

  const tile = Math.floor((width - horizontalInset * 2 - GAP) / COLUMNS);
  const rows: Array<[CollectedNft, CollectedNft | null]> = [];
  for (let i = 0; i < visible.length; i += 2) rows.push([visible[i], visible[i + 1] ?? null]);

  const open = (n: CollectedNft, burn = false) => {
    if (TRADED.has(n.chainId)) {
      setSheet({ chainId: n.chainId, contract: n.contract, tokenId: n.tokenId, standard: n.standard, name: n.name, image: n.image, collectionName: n.collectionName, postTokenId: n.riftnPost ? n.tokenId : undefined, burn } as NftTarget);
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

  const chainTabs = chainsHeld.length > 1 && !manage ? (
    <GlowTabs
      value={chain}
      onChange={setChain}
      style={styles.tabs}
      tabs={[
        { id: "all", label: t("collected.all", { defaultValue: "All" }) },
        ...chainsHeld.map((c) => ({ id: String(c), label: CHAIN_LABEL[c] ?? String(c) })),
      ]}
    />
  ) : null;

  const hasControls = (own && showSwitch) || (manage && canEdit) || split || !!chainTabs || editable;
  // Chips and buttons have their own glass. Only plain words need a pane under them.
  const wordy = (own && showSwitch) || !!chainTabs;
  const controls = (
    <View style={styles.controls}>
      {own && showSwitch ? <HideSwitch hint={profileHint} /> : null}
      {manage && canEdit ? (
        <ChipRow inset={horizontalInset}>
          <MarketChip label={t("collected.all", { defaultValue: "All" })} on={!onHidden && !saleList} onPress={() => setList("all")} />
          {onSale ? (
            <MarketChip
              label={t("fractions.forSaleTab", { defaultValue: "For sale" })}
              count={hasNextPage ? undefined : onSale}
              on={saleList === "sale"}
              onPress={() => setList("sale")}
              testID="collected-for-sale"
            />
          ) : null}
          {onSale ? (
            <MarketChip
              label={t("fractions.notForSale", { defaultValue: "Not for sale" })}
              count={hasNextPage ? undefined : items.filter((n) => !hidden.has(assetId(n))).length - onSale}
              on={saleList === "unsold"}
              onPress={() => setList("unsold")}
              testID="collected-not-for-sale"
            />
          ) : null}
          <MarketChip
            label={t("fractions.ownHidden", { defaultValue: "Hidden" })}
            count={items.filter((n) => hidden.has(assetId(n))).length}
            on={onHidden}
            onPress={() => setList("hidden")}
            testID="collected-hidden"
          />
        </ChipRow>
      ) : null}
      {split || chainTabs || editable ? (
        <View style={styles.chipLine}>
          <View style={styles.chipLineChips}>
            {split ? <ChipRow inset={horizontalInset}>
          <MarketChip label={t("collected.all", { defaultValue: "All" })} count={nftCount + fractionCount} on={kind === "all"} onPress={() => setKind("all")} />
          <MarketChip label={t("collected.walletTitle", { defaultValue: "NFTs" })} count={nftCount} on={kind === "nfts"} onPress={() => setKind("nfts")} />
          <MarketChip label={t("fractions.title", { defaultValue: "Fractions" })} count={fractionCount} on={kind === "fractions"} onPress={() => setKind("fractions")} />
        </ChipRow> : chainTabs}
          </View>
          {editable ? <KitButton variant="quiet" label={editing ? t("common.done") : t("common.edit")} onPress={() => setEditing(!editing)} /> : null}
        </View>
      ) : null}
      {split ? chainTabs : null}
      {editing && canEdit && items.length > 1 ? (
        <PageTabs<NftSort>
          size="sm"
          value={sort}
          onChange={pickSort}
          tabs={[
            { id: "newest", label: t("collected.newestFirst") },
            { id: "oldest", label: t("collected.oldestFirst") },
          ]}
        />
      ) : null}
    </View>
  );
  return (
    <View style={styles.wrap} testID="collected-nfts">
      {!hasControls ? null : wordy ? <ScenePane gutter={horizontalInset}>{controls}</ScenePane> : controls}

      {loading ? (
        <PageContentSkeleton section shape="tiles" count={4} style={styles.waiting} />
      ) : q.isError ? (
        <PageEmpty
          icon="nfts"
          title={t("collected.error", { defaultValue: "Could not read NFTs right now" })}
          action={<KitButton label={t("common.retry")} variant="quiet" onPress={() => { void q.refetch(); }} />}
        />
      ) : onHidden && !shown.length && !hasNextPage ? (
        <View style={styles.none}>
          <Text style={styles.noneTitle}>{t("fractions.ownNoneHidden", { defaultValue: "Nothing hidden" })}</Text>
          <Text style={[styles.muted, styles.noneText]}>{t("fractions.noneHiddenNftHint", { defaultValue: "NFTs you hide from this list wait here. You still own them." })}</Text>
        </View>
      ) : shown.length === 0 && selected.length > 0 ? null : shown.length === 0 ? (
        <PageEmpty
          icon="nfts"
          title={own ? t("collected.emptyOwn", { defaultValue: "No NFTs in your wallet yet" }) : t("collected.empty", { defaultValue: "No NFTs yet" })}
        />
      ) : (
        rows.map(([a, b]) => (
          <View key={`${a.chainId}:${a.contract}:${a.tokenId}`} style={styles.row}>
            {[a, b].map((n, i) => {
              if (!n) return <View key={`spacer-${i}`} style={styles.spacer} />;
              const id = assetId(n);
              const editable = editing && canEdit;
              const off = editable && hidden.has(id);
              const label = n.name || `#${n.tokenId}`;
              const removable = editable ? !off : !!quickRemove && canEdit;
              return (
              <View key={id} style={styles.spacer}>
              <NftTile
                artWidth={tile}
                name={label}
                collection={n.collectionName ?? CHAIN_LABEL[n.chainId]}
                image={n.image}
                postTokenId={n.riftnPost ? n.tokenId : undefined}
                chainId={n.chainId}
                badge={!removable && n.standard === "erc1155" && n.balance !== "1" ? `×${formatCount(Number(n.balance))}` : null}
                ask={asks?.get(id)}
                dimmed={off}
                onMore={manage && canEdit ? () => setMenu(n) : undefined}
                onPress={() => editable ? toggle(id) : open(n)}
              />
              {removable ? (
                // On the art, so System Light leaves it dark like the tile's own badges.
                <KeepDarkScope>
                  <Pressable
                    onPress={() => toggle(id)}
                    accessibilityRole="button"
                    accessibilityLabel={t("collected.removeShown", { name: label })}
                    hitSlop={4}
                    style={({ pressed }) => [styles.removeHit, pressed && { opacity: 0.85 }]}
                  >
                    <View style={styles.removeBadge}>
                      <Icon name="X" size={14} strokeWidth={2.5} color="#FFFFFF" />
                    </View>
                  </Pressable>
                </KeepDarkScope>
              ) : null}
              {editable ? (
                <View style={styles.switchRow}>
                  <CustomSwitch value={!off} onValueChange={() => toggle(id)} accessibilityLabel={label} />
                </View>
              ) : null}
              </View>
              );
            })}
          </View>
        ))
      )}

      {q.failed.length > 0 && !loading ? (
        <View style={styles.notice}>
          <Text style={[styles.muted, styles.noticeText]}>
            {t("collected.someFailed", { defaultValue: "Could not read {{chains}} right now.", chains: q.failed.map((c) => CHAIN_LABEL[c] ?? c).join(", ") })}
          </Text>
          <KitButton disabled={q.isFetching} label={t("common.retry")} variant="quiet" onPress={() => { void q.retryFailed(); }} />
        </View>
      ) : null}

      {!loading && !q.isError && (moreLeft || (!editing && !q.retryPage && hasNextPage)) ? (
        <View style={styles.more}>
          <KitButton
            label={t("collected.more", { defaultValue: "Show more" })}
            variant="quiet"
            disabled={!moreLeft && isFetchingNextPage}
            onPress={showMore}
          />
        </View>
      ) : null}

      {own && spamCount > 0 && !loading ? (
        <View style={styles.more}>
          <KitButton
            label={showSpam
              ? t("collected.hideSpam", { defaultValue: "Hide spam NFTs" })
              : t("collected.showSpam", { value: formatCount(spamCount), defaultValue: "Show {{value}} hidden as spam" })}
            variant="quiet"
            onPress={() => setShowSpam((v) => !v)}
          />
        </View>
      ) : null}

      <FractionSheet visible={!!menu} onClose={() => setMenu(null)} title={menu?.name || `#${menu?.tokenId ?? ""}`}>
        <ActionRow
          icon={onHidden ? "Eye" : "EyeOff"}
          title={onHidden ? t("fractions.ownShow", { defaultValue: "Show in list" }) : t("fractions.ownHide", { defaultValue: "Hide from list" })}
          hint={menu ? menu.collectionName ?? CHAIN_LABEL[menu.chainId] ?? "" : ""}
          onPress={() => {
            if (menu) toggle(assetId(menu));
            setMenu(null);
          }}
          testID="collected-hide"
        />
        {menu && signer && TRADED.has(menu.chainId) ? (
          <ActionRow
            icon="Flame"
            title={t("nftMarket.burn", { defaultValue: "Burn" })}
            hint={t("nftMarket.burnHint", { defaultValue: "Gone for good, nobody can bring it back." })}
            onPress={() => {
              const nft = menu;
              setMenu(null);
              open(nft, true);
            }}
            testID="collected-burn"
          />
        ) : null}
      </FractionSheet>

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
  controls: { gap: GAP },
  tabs: { marginBottom: 2, marginLeft: -12 },
  row: { flexDirection: "row", gap: GAP },
  spacer: { flex: 1 },
  waiting: { maxWidth: undefined, paddingHorizontal: 0 },
  chipLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  chipLineChips: { flex: 1, minWidth: 0, overflow: "hidden" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  switchText: { flex: 1, minWidth: 0, gap: 2 },
  switchTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  muted: { color: "#A1A1AA", fontSize: 12, lineHeight: 16 },
  notice: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  noticeText: { flex: 1 },
  more: { alignItems: "center", paddingTop: 2 },
  none: { alignItems: "center", gap: 6, paddingVertical: 28, paddingHorizontal: 20 },
  noneTitle: { color: "#D4D4D8", fontSize: 13 },
  noneText: { textAlign: "center" },
  removeHit: { position: "absolute", top: 0, right: 0, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  removeBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.62)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.25)",
  },
});
