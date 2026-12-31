/**
 * The NFT market's own Create tab. It opens on your NFTs as market tiles with
 * "New NFT" first; that opens one screen where the art is shown as the tile
 * buyers will see, and copies, resale earnings and the chain sit under it with
 * one button to mint. What is made here is an NFT, not a post: it never shows
 * in feeds.
 *
 * Published off-chain first (nftOnly), then minted with the creator's copies
 * and royalties, so a mint that fails is finished later from its tile without
 * uploading again. Port of web's CreateNftPanel.
 */
import React, { useEffect, useState } from "react";
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet, ActivityIndicator, Image as RNImage, LayoutAnimation, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import * as Crypto from "expo-crypto";
import Icon from "../ui/Icon";
import { KitButton, PageEmpty, ThemeIcon, useKitColors } from "../page/PageKit";
import { CardFrost, useCardFrost } from "../theme/CardFrost";
import NftTile, { NftArt } from "./NftTile";
import { OwnFeeLine, describeCost } from "../common/MintChainSheet";
import { useMintExistingPost } from "../../hooks/useMintExistingPost";
import { useWalletAddress } from "../../hooks/useCommunityAdmin";
import { getMintFee, minNft, type MintFeeQuoteResponse } from "../../services/nft.service";
import { collect, type Creation } from "../../services/collect.service";
import { MARKET_CHAINS, type NftTarget } from "../../services/nft-market.service";
import { chainIcons, supportedChainIdsForMinting } from "../../config/constants";
import { TIP_CHAIN_NAMES } from "../../libs/tip-funding";
import { getAuthMethod } from "../../libs/auth.utils";
import { getDefaultChainId } from "../../libs/defaultChain";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { HAS_SKIA, optionalSkia } from "../../libs/skia";
import { formatCount } from "../../libs/format-count";
import { toastError, toastSuccess } from "../../libs/toast";
import { createLogger } from "../../libs/logger";
import CreditPaywallSheet from "../Assistant/CreditPaywallSheet";
import { DEFAULT_IMAGE_MODEL, IMAGE_MODEL_OPTIONS } from "../../config/ai-models.constants";
import * as FileSystem from "expo-file-system/legacy";
import { GlowTabButton } from "../ui/GlowTabs";

const createLog = createLogger("CreateNft");

const MAX_ART_BYTES = 42 * 1024 * 1024;
const MAX_SUPPLY = 1_000_000_000;
const MAX_ROYALTY_BPS = 1000;
/** A fraction is the same token split into this many pieces, like a minted post. */
const FRACTION_PIECES = 1000;
/** Words-only NFTs are drawn on this card (same as web and libs/nftTextArt). */
const TEXT_CARD = { background: "#0b0b0c", ink: "#ffffff" };
/** What the picture maker is asked for: the writer's words, as square art with no lettering (same as web). */
const picturePrompt = (words: string) => `Square artwork for a collectible NFT, no words or letters in the picture. ${words}`;
const EARN_CHOICES = [0, 250, 500, 1000];
const CHAINS = (supportedChainIdsForMinting as number[]).filter((c) => (MARKET_CHAINS as readonly number[]).includes(c));
const pctLabel = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 1 : 0)}%`;

/** Normal NFT (1 of 1 or copies) or Fraction (1K pieces to trade). */
export type NftKind = "nft" | "fraction";
/** Where the maker opens: the kind choice, or straight on one kind. */
export type NftMakeStart = "pick" | NftKind;

interface Made { tokenId: number; name: string; image: string | null; kind: NftKind }

interface Props {
  onOpen: (target: NftTarget) => void;
  /** Open the maker at once (the + Create menu's "Create NFT"). */
  start?: NftMakeStart | null;
  onSignIn: () => void;
  /** Bottom padding so the last row clears the tab bar. */
  bottomInset?: number;
  /** "Earned NFT": open the earned NFT maker (free to claim for people who join, like or buy). */
  onEarn?: () => void;
  /** Override for previews. */
  preview?: { creations: Creation[]; making?: boolean; kind?: NftKind | null; art?: string; text?: string; made?: boolean; quotes?: Record<number, MintFeeQuoteResponse> };
}

interface Art { uri: string; name: string; mimeType: string }

// Picked = the glowing underline (like Messages tabs), never a filled chip.
function Chip({ label, on, onPress, disabled }: { label: string; on: boolean; onPress: () => void; disabled?: boolean }) {
  return <GlowTabButton label={label} on={on} disabled={disabled} onPress={onPress} />;
}

export default function CreateNftPanel({ onOpen, onSignIn, start = null, bottomInset = 120, onEarn, preview }: Props) {
  const { t } = useTranslation();
  const kit = useKitColors();
  // Scenery themes (Winter, Osaka...): the form's boxes sit on the blurred
  // picture, like every other card, so the snow never runs through the words.
  const frosted = useCardFrost() && !kit.flat && !!kit.cardMaterial;
  const frost = (radius: number) => (frosted ? <CardFrost radius={radius} tint={kit.cardMaterial?.backgroundColor} /> : null);
  const { width } = useWindowDimensions();
  const tileSize = Math.floor((width - 32 - 16) / 3);
  const me = useWalletAddress()?.toLowerCase() ?? null;
  const queryClient = useQueryClient();
  const { mint, isMinting } = useMintExistingPost();

  const defaultChain = CHAINS.includes(getDefaultChainId()) ? getDefaultChainId() : CHAINS[0];
  const [making, setMaking] = useState(!!preview?.making || !!start);
  const [kind, setKind] = useState<NftKind | null>(preview ? (preview.kind !== undefined ? preview.kind : preview.making ? "nft" : null) : start === "nft" || start === "fraction" ? start : null);
  const [made, setMade] = useState<Made | null>(preview?.made ? { tokenId: 0, name: "Neon harbour", image: preview.art ?? null, kind: preview.kind ?? "nft" } : null);
  const [posting, setPosting] = useState(false);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [art, setArt] = useState<Art | null>(null);
  const [artUri, setArtUri] = useState<string | null>(preview?.art ?? null);
  const [name, setName] = useState(preview?.making && preview.art ? "Neon harbour" : "");
  const [description, setDescription] = useState(preview?.text ?? "");
  // Normal NFT: "1 of 1", or "Set number of copies" and type the amount.
  const [setCopies, setSetCopies] = useState(false);
  const [copiesText, setCopiesText] = useState("");
  const [earnBps, setEarnBps] = useState(500);
  const [chainId, setChainId] = useState<number>(defaultChain);
  const [uploading, setUploading] = useState(false);
  const [openRow, setOpenRow] = useState<"copies" | "earn" | "chain" | null>(null);
  const [sponsored, setSponsored] = useState(!!preview);

  useEffect(() => {
    if (preview) return;
    getAuthMethod().then(({ method }) => setSponsored(method === "local")).catch(() => {});
  }, [preview]);

  const creations = useQuery({
    queryKey: ["nft-creations", me],
    queryFn: () => collect.creations(),
    enabled: !preview && !!me,
    staleTime: 15_000,
    refetchInterval: (q) => ((q.state.data as { items: Creation[] } | undefined)?.items?.some((c) => c.minting) ? 10_000 : false),
  });
  const items = preview?.creations ?? creations.data?.items ?? [];

  const quotes = useQueries({
    queries: CHAINS.map((id) => ({
      queryKey: ["mint-fee", id],
      queryFn: () => getMintFee(id),
      enabled: making && !preview,
      staleTime: 55_000,
      refetchInterval: making && !preview ? 60_000 : (false as const),
    })),
  });
  const costOf = (id: number) => {
    const q = preview?.quotes?.[id] ?? quotes[CHAINS.indexOf(id)]?.data;
    return q ? describeCost(q, sponsored, t) : null;
  };

  // "Make a picture from my words": the usual image sheet (free starter images first).
  const [drawing, setDrawing] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [pictureModel, setPictureModel] = useState<string>(DEFAULT_IMAGE_MODEL);
  const busy = uploading || isMinting || drawing;
  const typed = Number(copiesText);
  const copies = kind === "fraction"
    ? FRACTION_PIECES
    : setCopies ? (Number.isInteger(typed) && typed >= 1 && typed <= MAX_SUPPLY ? typed : null) : 1;
  const text = description.trim();
  // A picture, some words (drawn as the art where this build can), or both.
  const canDrawText = HAS_SKIA || !!preview;
  const ready = !!copies && earnBps <= MAX_ROYALTY_BPS && (pendingId != null || !!art || (canDrawText && text.length > 0) || !!preview);
  // No title typed: the first words of the text, or "Untitled".
  const finalName = name.trim() || text.split(/\r?\n/)[0].slice(0, 60).trim() || t("nftCreate.untitled", { defaultValue: "Untitled" });
  const chainName = TIP_CHAIN_NAMES[chainId] ?? "";
  const cost = costOf(chainId);
  const piecesLabel = t("nftCreate.fractionPieces", { pieces: formatCount(FRACTION_PIECES), defaultValue: "{{pieces}} fractions" });

  const reset = () => {
    setArt(null);
    setArtUri(null);
    setName("");
    setDescription("");
    setSetCopies(false);
    setCopiesText("");
    setEarnBps(500);
    setPendingId(null);
    setOpenRow(null);
  };

  const startNew = () => {
    if (!me && !preview) { onSignIn(); return; }
    reset();
    setKind(null);
    setMade(null);
    setChainId(defaultChain);
    setMaking(true);
  };

  const backToGrid = () => {
    reset();
    setKind(null);
    setMade(null);
    setMaking(false);
  };

  const finish = (c: Creation) => {
    reset();
    setMade(null);
    setKind(c.creationKind ?? "nft");
    setSetCopies(c.creationKind !== "fraction" && c.supply > 1);
    setCopiesText(String(c.supply));
    setPendingId(c.tokenId);
    setName(c.name);
    setArtUri(c.image);
    setChainId(CHAINS.includes(c.chainId) ? c.chainId : defaultChain);
    setMaking(true);
  };

  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, allowsEditing: false });
    const a = res.canceled ? null : res.assets?.[0];
    if (!a) return;
    if ((a.fileSize ?? 0) > MAX_ART_BYTES) {
      toastError(t("nftCreate.tooBig", { defaultValue: "That file is over 42 MB" }));
      return;
    }
    const mimeType = a.mimeType || "image/jpeg";
    setArt({ uri: a.uri, name: a.fileName || `nft.${mimeType.split("/")[1] || "jpg"}`, mimeType });
    setArtUri(a.uri);
  };

  const makePicture = () => {
    if (busy || !text) return;
    if (!me && !preview) { onSignIn(); return; }
    setPayOpen(true);
  };

  const draw = async (pay: { txHash?: string; useFree?: boolean }) => {
    setPayOpen(false);
    if (!text || preview) return;
    setDrawing(true);
    try {
      const { generateImage } = await import("../../services/ai.service");
      const res = await generateImage({ prompt: picturePrompt(text), model: pictureModel, aspectRatio: "1:1", ...(pay.txHash ? { txHash: pay.txHash } : { useFree: true }) }, me);
      if (!res?.imageUrl) throw new Error(res?.error || "no picture");
      const ext = /\.png(\?|$)/i.test(res.imageUrl) || res.imageUrl.startsWith("data:image/png") ? "png" : "jpg";
      const dest = `${FileSystem.cacheDirectory}nft-picture-${Date.now()}.${ext}`;
      if (res.imageUrl.startsWith("data:")) {
        await FileSystem.writeAsStringAsync(dest, res.imageUrl.split(",")[1] ?? "", { encoding: FileSystem.EncodingType.Base64 });
      } else {
        const got = await FileSystem.downloadAsync(res.imageUrl, dest);
        if (got.status >= 400) throw new Error("download failed");
      }
      const mimeType = ext === "png" ? "image/png" : "image/jpeg";
      setArt({ uri: dest, name: `nft-picture.${ext}`, mimeType });
      setArtUri(dest);
    } catch {
      toastError(t("nftCreate.pictureFailed", { defaultValue: "Couldn't make the picture. Try again." }));
    } finally {
      setDrawing(false);
    }
  };

  const confirm = async () => {
    if (!ready || busy || !copies || preview) return;
    const edition = { supply: copies, royalties: me && earnBps > 0 ? [{ address: me, bps: earnBps }] : [] };
    let tokenId = pendingId;
    const madeName = pendingId != null ? name : finalName;
    let madeImage = artUri;
    try {
      if (tokenId == null) {
        if (!me || (!art && !text)) return;
        setUploading(true);
        // Words only: they are drawn on a card that becomes the art.
        let upload = art;
        if (!upload) {
          const draw = optionalSkia(() => require("../../libs/nftTextArt") as typeof import("../../libs/nftTextArt"));
          upload = draw ? await draw.renderTextArt(text) : null;
          if (!upload) throw new Error(t("nftCreate.addArt", { defaultValue: "Add a picture or GIF" }));
          madeImage = upload.uri;
        }
        const fd = new FormData();
        fd.append("idempotencyKey", Crypto.randomUUID());
        fd.append("name", madeName);
        fd.append("description", text);
        fd.append("chainId", String(chainId));
        fd.append("category", "[]");
        fd.append("postType", "feed-images");
        // @ts-ignore RN FormData file shape
        fd.append("feed-images", { uri: upload.uri, name: upload.name, type: upload.mimeType } as any);
        fd.append("streamInfo", "{}");
        fd.append("plans", "[]");
        fd.append("address", me);
        fd.append("mintOptOut", "true");
        fd.append("nftOnly", "true");
        fd.append("creationKind", kind === "fraction" ? "fraction" : "nft");
        const res = await minNft(fd);
        tokenId = Number(res?.createdTokenId);
        setUploading(false);
        if (!Number.isFinite(tokenId) || tokenId <= 0) throw new Error(res?.msg || t("nftCreate.failed", { defaultValue: "Could not create the NFT" }));
        // From here the upload is safe: a failed mint is finished from its tile.
        setPendingId(tokenId);
        void queryClient.invalidateQueries({ queryKey: ["nft-creations", me] });
      }
      const ok = await mint(tokenId, chainId, chainId, edition);
      if (ok) {
        reset();
        // Made. Posting it is the person's choice, asked next.
        setMade({ tokenId, name: madeName, image: madeImage, kind: kind ?? "nft" });
      }
    } catch (e) {
      setUploading(false);
      createLog.error((e as Error)?.message || "Create NFT failed", { step: tokenId == null ? "upload" : "mint", chainId, type: art?.mimeType ?? "text" });
      toastError((e as Error)?.message || t("nftCreate.failed", { defaultValue: "Could not create the NFT" }));
    } finally {
      void queryClient.invalidateQueries({ queryKey: ["nft-creations", me] });
      void queryClient.invalidateQueries({ queryKey: ["nft-market"] });
    }
  };

  const postIt = async () => {
    if (!made || posting || preview) return;
    setPosting(true);
    try {
      await collect.postCreation(made.tokenId);
      toastSuccess(t("nftCreate.posted", { defaultValue: "Posted to your feed" }));
      void queryClient.invalidateQueries({ queryKey: ["nft-creations", me] });
      backToGrid();
    } catch (e) {
      toastError((e as Error)?.message || t("nftCreate.postFailed", { defaultValue: "Could not post it. Try again." }));
    } finally {
      setPosting(false);
    }
  };

  if (!me && !preview) {
    return (
      <PageEmpty
        icon="nfts"
        title={t("nftCreate.signIn", { defaultValue: "Sign in to create an NFT" })}
        action={<KitButton label={t("nftMarket.signIn", { defaultValue: "Sign in" })} onPress={onSignIn} />}
      />
    );
  }

  if (!making) {
    return (
      <ScrollView contentContainerStyle={[styles.wrap, { paddingBottom: bottomInset }]} testID="nft-create">
        <View style={styles.grid}>
          <Pressable
            onPress={startNew}
            accessibilityRole="button"
            testID="nft-create-new"
            style={({ pressed }) => [styles.newTile, { width: tileSize, height: tileSize, backgroundColor: kit.card, borderColor: kit.hairline, opacity: pressed ? 0.85 : 1 }, kit.cardMaterial]}
          >
            <ThemeIcon icon="nfts" size={40} />
            <Text style={styles.newText}>{t("nftCreate.newNft", { defaultValue: "New NFT" })}</Text>
          </Pressable>
          {creations.isLoading && !preview
            ? [0, 1, 2, 3, 4].map((i) => <View key={i} style={[styles.skeleton, { width: tileSize, height: tileSize }]} />)
            : items.map((c) => (
              <View key={c.tokenId} style={{ width: tileSize }}>
                <NftTile
                  compact
                  artWidth={tileSize}
                  name={c.name}
                  image={c.image}
                  chainId={c.chainId}
                  priceLabel={
                    c.minted
                      ? (c.creationKind === "fraction" ? piecesLabel : c.supply === 1 ? t("collect.oneOfOne", { defaultValue: "1 of 1" }) : t("collect.copiesPill", { copies: formatCount(c.supply), defaultValue: "{{copies}} copies" }))
                      : c.minting ? t("nftCreate.minting", { defaultValue: "Minting…" }) : t("nftCreate.finish", { defaultValue: "Finish minting" })
                  }
                  dimmed={c.minting}
                  onPress={() => {
                    if (c.minted && c.contract) onOpen({ chainId: c.chainId, contract: c.contract, tokenId: String(c.tokenId), standard: "erc1155", name: c.name, image: c.image });
                    else if (!c.minting && !busy) finish(c);
                  }}
                />
              </View>
            ))}
        </View>
      </ScrollView>
    );
  }

  const earnText = earnBps > 0 ? pctLabel(earnBps) : t("collect.noRoyalty", { defaultValue: "Nothing" });
  const toggleRow = (id: "copies" | "earn" | "chain") => {
    LayoutAnimation.configureNext(LayoutAnimation.create(200, "easeInEaseOut", "opacity"));
    setOpenRow((cur) => (cur === id ? null : id));
  };
  // One setting row open at a time; it opens in place under its row.
  const row = (id: "copies" | "earn" | "chain", label: string, value: React.ReactNode, body: React.ReactNode, last?: boolean) => {
    const open = openRow === id;
    return (
      <View key={id} style={!last ? styles.rowDivider : undefined} testID={`nft-create-row-${id}`}>
        <Pressable onPress={() => !busy && toggleRow(id)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.row}>
          <Text style={styles.rowLabel} numberOfLines={1}>{label}</Text>
          <View style={styles.rowValue}>
            {value}
            <View style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}>
              <Icon name="ChevronRight" size={16} color="rgba(255,255,255,0.6)" />
            </View>
          </View>
        </Pressable>
        {open ? <View style={styles.rowBody}>{body}</View> : null}
      </View>
    );
  };

  // Back from the form goes to the kind choice; from there (or a pending
  // finish, or the made step) back to your NFTs.
  const back = () => {
    if (busy) return;
    if (made || pendingId != null || !kind) backToGrid();
    else setKind(null);
  };
  const backLink = (
    <Pressable onPress={back} hitSlop={8} style={styles.back} accessibilityRole="button" testID="nft-create-back">
      <Icon name="ChevronLeft" size={16} color="rgba(255,255,255,0.7)" />
      <Text style={styles.backText}>
        {made || !kind || pendingId != null ? t("nftCreate.yours", { defaultValue: "Your NFTs" }) : t("nftCreate.back", { defaultValue: "Back" })}
      </Text>
    </Pressable>
  );

  // 1. What to make.
  if (!kind && !made) {
    const choice = (id: NftKind | "earn", icon: "nfts" | "fractions", title: string, hint: string, last?: boolean) => (
      <Pressable key={id} onPress={() => (id === "earn" ? onEarn?.() : setKind(id))} accessibilityRole="button" testID={`nft-kind-${id}`}
        style={({ pressed }) => [styles.kindRow, !last && styles.rowDivider, { opacity: pressed ? 0.85 : 1 }]}>
        <ThemeIcon icon={icon} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.kindTitle}>{title}</Text>
          <Text style={styles.kindHint}>{hint}</Text>
        </View>
        <Icon name="ChevronRight" size={16} color="rgba(255,255,255,0.35)" />
      </Pressable>
    );
    return (
      <ScrollView contentContainerStyle={[styles.wrap, { paddingBottom: bottomInset }]} testID="nft-create-kind">
        {backLink}
        <Text style={styles.title}>{t("nftCreate.kindTitle", { defaultValue: "Create NFT" })}</Text>
        <View>
          <View style={[styles.group, { borderColor: kit.hairline }, frosted && { backgroundColor: "transparent" }]}>
            {frost(18)}
            {choice("nft", "nfts", t("nftCreate.kindNft", { defaultValue: "Normal NFT" }), t("nftCreate.kindNftHint", { defaultValue: "1 of 1, or as many copies as you like" }))}
            {choice("fraction", "fractions", t("nftCreate.kindFraction", { defaultValue: "Fraction" }), t("nftCreate.kindFractionHint", { defaultValue: "Split into 1K pieces people can buy and sell" }), !onEarn)}
            {onEarn ? choice("earn", "nfts", t("earnNft.kind", { defaultValue: "Earned NFT" }), t("earnNft.kindHint", { defaultValue: "Free for people who join your group, like a post or buy a product" }), true) : null}
          </View>
          <Text style={styles.note}>{t("nftCreate.notPosted", { defaultValue: "It is not posted to your feed. You can post it after it is made." })}</Text>
        </View>
      </ScrollView>
    );
  }

  // 3. Made: post it or not.
  if (made) {
    return (
      <ScrollView contentContainerStyle={[styles.wrap, { paddingBottom: bottomInset }]} testID="nft-create-made">
        {backLink}
        <View style={styles.tile}>
          <KeepDarkScope>
            <View style={StyleSheet.absoluteFill}>
              {made.image ? <NftArt uri={made.image} style={StyleSheet.absoluteFill} /> : null}
            </View>
          </KeepDarkScope>
        </View>
        <View style={{ gap: 4 }}>
          <Text style={styles.madeEyebrow}>
            {made.kind === "fraction" ? t("nftCreate.madeFraction", { defaultValue: "Your fractions are made" }) : t("nftCreate.madeNft", { defaultValue: "Your NFT is made" })}
          </Text>
          <Text style={styles.title} numberOfLines={2}>{made.name}</Text>
          <Text style={styles.madeSub}>{t("nftCreate.showsSoon", { defaultValue: "Shows on the market about a minute after minting." })}</Text>
        </View>
        <Text style={styles.postAsk}>{t("nftCreate.postAsk", { defaultValue: "Post it to your feed?" })}</Text>
        <View style={styles.postRow}>
          <View style={{ flex: 1 }}>
            <KitButton variant="quiet" label={t("nftCreate.notNow", { defaultValue: "Not now" })} disabled={posting} onPress={backToGrid} />
          </View>
          <View style={{ flex: 1 }}>
            <KitButton
              label={posting ? "" : t("nftCreate.post", { defaultValue: "Post" })}
              icon={posting ? <ActivityIndicator size="small" color="#0B0B0C" /> : undefined}
              disabled={posting}
              onPress={() => void postIt()}
            />
          </View>
        </View>
      </ScrollView>
    );
  }

  // 2. Picture, words or both, then copies and Generate.
  const generateLabel = kind === "fraction"
    ? t("nftCreate.generateFractions", { defaultValue: "Generate fractions" })
    : t("nftCreate.generate", { defaultValue: "Generate NFT" });
  return (
    <ScrollView contentContainerStyle={[styles.wrap, { paddingBottom: bottomInset }]} keyboardShouldPersistTaps="handled" testID="nft-create-making">
      {backLink}

      <View>
      <Pressable onPress={pick} disabled={busy || pendingId != null} style={styles.tile} accessibilityRole="button" accessibilityLabel={t("nftCreate.pickArt", { defaultValue: "Pick the art" })}>
        {/* Empty: themed like the page (light themes get dark words). Art and the words card stay dark. */}
        {!artUri && !(text && canDrawText) ? (
          <View style={styles.addArt}>
            <Icon name="ImagePlus" size={28} color="rgba(255,255,255,0.6)" />
            <Text style={styles.addArtText}>{t("nftCreate.addArt", { defaultValue: "Add a picture or GIF" })}</Text>
            {canDrawText ? <Text style={styles.addArtHint}>{t("nftCreate.pickArtOrText", { defaultValue: "Or just write something: your words become the art" })}</Text> : null}
          </View>
        ) : null}
        <KeepDarkScope>
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {artUri ? <NftArt uri={artUri} style={StyleSheet.absoluteFill} /> : text && canDrawText ? (
              <View style={[styles.textCard, { backgroundColor: TEXT_CARD.background }]} testID="nft-text-art">
                <Text style={[styles.textCardText, { color: TEXT_CARD.ink }]} numberOfLines={9}>{text}</Text>
              </View>
            ) : null}
            {(artUri || (text && canDrawText)) && pendingId == null ? (
              <View style={styles.change} pointerEvents="none">
                <Text style={styles.changeText}>{artUri ? t("launchpad.replaceImage", { defaultValue: "Replace image" }) : t("nftCreate.addPicture", { defaultValue: "Add picture" })}</Text>
              </View>
            ) : null}
          </View>
        </KeepDarkScope>
      </Pressable>
      {/* The chosen picture: X takes it off (back to words or the empty tile); tapping the tile replaces it. */}
      {artUri && pendingId == null ? (
        <Pressable
          className="dark-surface"
          onPress={() => { if (!busy) { setArt(null); setArtUri(null); } }}
          disabled={busy}
          hitSlop={8}
          style={styles.removeArt}
          accessibilityRole="button"
          accessibilityLabel={t("upload.removeImage", { defaultValue: "Remove image" })}
          testID="nft-remove-art"
        >
          <Icon name="X" size={16} color="#fff" />
        </Pressable>
      ) : null}
      </View>

      {pendingId != null ? (
        <Text style={styles.title} numberOfLines={2}>{name}</Text>
      ) : (
        <View>
          <TextInput
            value={name}
            onChangeText={(v) => setName(v.slice(0, 120))}
            editable={!busy}
            accessibilityLabel={t("nftCreate.name", { defaultValue: "Title" })}
            placeholder={t("nftCreate.namePlaceholder", { defaultValue: "Name your NFT" })}
            placeholderTextColor="rgba(255,255,255,0.6)"
            style={styles.title}
          />
          <View style={styles.textBoxFrame}>
          {frost(12)}
          <TextInput
            value={description}
            onChangeText={(v) => setDescription(v.slice(0, 2000))}
            editable={!busy}
            multiline
            accessibilityLabel={t("nftCreate.text", { defaultValue: "Text" })}
            placeholder={t("nftCreate.writeSomething", { defaultValue: "Write something" })}
            placeholderTextColor="rgba(255,255,255,0.7)"
            textAlignVertical="top"
            style={[styles.description, styles.textBox, { borderColor: kit.hairline }, frosted && { backgroundColor: "transparent" }]}
          />
          </View>
          {text ? (
            <View style={styles.pictureRow}>
              <KitButton
                variant="quiet"
                label={drawing
                  ? t("nftCreate.makingPicture", { defaultValue: "Making the picture…" })
                  : art ? t("nftCreate.remakePicture", { defaultValue: "Make another picture" }) : t("nftCreate.makePicture", { defaultValue: "Make a picture from this" })}
                icon={drawing ? <ActivityIndicator size="small" color="rgba(255,255,255,0.8)" /> : <Icon name="WandSparkles" size={16} color="rgba(255,255,255,0.85)" />}
                disabled={busy}
                onPress={makePicture}
              />
            </View>
          ) : null}
        </View>
      )}
      <CreditPaywallSheet
        visible={payOpen}
        title={t("nftCreate.makePicture", { defaultValue: "Make a picture from this" })}
        icon="Image"
        models={IMAGE_MODEL_OPTIONS.map((m) => ({ id: m.id, name: m.name, description: m.description, baseCostUsd: m.baseCostUsd }))}
        selectedModelId={pictureModel}
        onSelectModel={setPictureModel}
        quoteKind="image"
        prompt={text}
        isBusy={drawing}
        onClose={() => setPayOpen(false)}
        onConfirm={(txHash) => { void draw({ txHash }); }}
        onConfirmFree={() => { void draw({ useFree: true }); }}
      />

      <View>
        <View style={[styles.group, { borderColor: kit.hairline }, frosted && { backgroundColor: "transparent" }]}>
          {frost(18)}
          {kind === "fraction" ? (
            <View style={[styles.row, styles.rowDivider]} testID="nft-create-row-copies">
              <Text style={styles.rowLabel} numberOfLines={1}>{t("nftCreate.piecesRow", { defaultValue: "Pieces" })}</Text>
              <Text style={styles.rowValueText}>{piecesLabel}</Text>
            </View>
          ) : (
            <View style={[styles.copiesBox, styles.rowDivider]} testID="nft-create-row-copies">
              <Text style={[styles.rowLabel, { marginBottom: 8 }]}>{t("nftCreate.copiesRow", { defaultValue: "Copies" })}</Text>
              <View style={styles.chips}>
                <Chip label={t("collect.oneOfOne", { defaultValue: "1 of 1" })} on={!setCopies} disabled={busy} onPress={() => setSetCopies(false)} />
                <Chip label={t("nftCreate.setCopies", { defaultValue: "Set number of copies" })} on={setCopies} disabled={busy} onPress={() => setSetCopies(true)} />
              </View>
              {setCopies ? (
                <TextInput
                  autoFocus
                  keyboardType="number-pad"
                  value={copiesText}
                  onChangeText={(v) => setCopiesText(v.replace(/[^\d]/g, "").slice(0, 10))}
                  editable={!busy}
                  accessibilityLabel={t("nftCreate.copiesAmount", { defaultValue: "How many copies" })}
                  placeholder={t("nftCreate.otherPlaceholder", { defaultValue: "Any number, like 250 or 50000" })}
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  style={[styles.input, { marginTop: 8, borderColor: kit.hairline }]}
                />
              ) : null}
            </View>
          )}
          {row("earn", t("collect.yourRoyaltyShort", { defaultValue: "You earn on resales" }), <Text style={styles.rowValueText}>{earnText}</Text>, (
            <View style={styles.chips}>
              {EARN_CHOICES.map((bps) => (
                <Chip key={bps} label={bps === 0 ? t("collect.noRoyalty", { defaultValue: "Nothing" }) : pctLabel(bps)} on={earnBps === bps} disabled={busy} onPress={() => setEarnBps(bps)} />
              ))}
            </View>
          ))}
          {row("chain", t("nftCreate.chain", { defaultValue: "Chain" }), (
            <>
              {chainIcons[chainId] ? <RNImage source={chainIcons[chainId]} style={styles.rowChainIcon} /> : null}
              <Text style={styles.rowValueText}>{chainName}</Text>
            </>
          ), (
            <View accessibilityRole="radiogroup">
              {CHAINS.map((id, i) => {
                const on = id === chainId;
                const q = quotes[i];
                const rowCost = costOf(id);
                return (
                  <Pressable
                    key={id}
                    onPress={() => { if (busy) return; setChainId(id); toggleRow("chain"); }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    style={[styles.chainRow, on && { backgroundColor: "rgba(255,255,255,0.10)" }]}
                  >
                    <RNImage source={chainIcons[id]} style={styles.chainIcon} />
                    <Text style={styles.chainName} numberOfLines={1}>{TIP_CHAIN_NAMES[id] ?? String(id)}</Text>
                    {q?.isLoading && !preview ? (
                      <View style={styles.costSkeleton} />
                    ) : (
                      <Text style={styles.chainCost} numberOfLines={1}>{rowCost ? rowCost.secondary : t("mintChain.priceUnavailable", { defaultValue: "Price unavailable" })}</Text>
                    )}
                    <View style={{ width: 20, alignItems: "center" }}>{on ? <Icon name="Check" size={16} color="#FFFFFF" /> : null}</View>
                  </Pressable>
                );
              })}
            </View>
          ), true)}
        </View>
        <OwnFeeLine chainId={sponsored ? chainId : null} style={{ marginTop: 10, paddingHorizontal: 4 }} />
        <Text style={styles.note}>
          {cost?.secondary ? `${cost.secondary}. ` : ""}{t("nftCreate.showsSoon", { defaultValue: "Shows on the market about a minute after minting." })}
        </Text>
      </View>

      <KitButton
        label={busy && !drawing ? t("nftCreate.minting", { defaultValue: "Minting…" }) : cost
          ? t("nftCreate.generateWithCost", { defaultValue: "{{label}} · {{cost}}", label: generateLabel, cost: cost.primary })
          : generateLabel}
        icon={busy && !drawing ? <ActivityIndicator size="small" color="#0B0B0C" /> : undefined}
        disabled={!ready || busy}
        onPress={() => void confirm()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  newTile: { borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", gap: 6 },
  newText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  skeleton: { borderRadius: 12, backgroundColor: "rgba(255,255,255,0.05)" },
  back: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginBottom: -4 },
  backText: { color: "rgba(255,255,255,0.7)", fontSize: 13, fontWeight: "500" },
  title: { color: "#FFFFFF", fontSize: 24, fontWeight: "700", letterSpacing: -0.3, paddingHorizontal: 4, paddingVertical: 0 },
  description: { color: "rgba(255,255,255,0.7)", fontSize: 15, paddingHorizontal: 4, paddingTop: 4, paddingBottom: 0 },
  // Post-sized writing box: room for a few lines, like the post composer.
  textBox: { minHeight: 160, maxHeight: 320, fontSize: 16, lineHeight: 22, color: "rgba(255,255,255,0.9)", paddingHorizontal: 12, paddingTop: 12, paddingBottom: 12, borderRadius: 12, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.05)" },
  textBoxFrame: { marginTop: 10, borderRadius: 12, overflow: "hidden" },
  pictureRow: { flexDirection: "row", marginTop: 10 },
  group: { borderRadius: 18, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.05)", overflow: "hidden" },
  row: { height: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, gap: 12 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.10)" },
  rowLabel: { color: "#FFFFFF", fontSize: 15, flexShrink: 1 },
  rowValue: { flexDirection: "row", alignItems: "center", gap: 6 },
  rowValueText: { color: "rgba(255,255,255,0.85)", fontSize: 15 },
  rowChainIcon: { width: 16, height: 16, borderRadius: 4 },
  rowBody: { paddingHorizontal: 12, paddingBottom: 12 },
  note: { color: "rgba(255,255,255,0.8)", fontSize: 12, marginTop: 10, paddingHorizontal: 4 },
  change: { position: "absolute", right: 12, top: 12, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "rgba(0,0,0,0.5)" },
  changeText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  tile: { width: "100%", aspectRatio: 1, borderRadius: 16, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.05)" },
  removeArt: { position: "absolute", top: 10, right: 10, width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.6)", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)" },
  textCard: { flex: 1, justifyContent: "center", paddingHorizontal: "9%" },
  textCardText: { fontSize: 28, lineHeight: 35, fontWeight: "700" },
  kindRow: { minHeight: 72, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  kindTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  kindHint: { color: "rgba(255,255,255,0.6)", fontSize: 13, lineHeight: 17, marginTop: 2 },
  copiesBox: { paddingHorizontal: 16, paddingVertical: 12 },
  madeEyebrow: { color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: "500", paddingHorizontal: 4 },
  madeSub: { color: "rgba(255,255,255,0.6)", fontSize: 13, paddingHorizontal: 4 },
  postAsk: { color: "#FFFFFF", fontSize: 17, fontWeight: "600", paddingHorizontal: 4, marginTop: 8 },
  postRow: { flexDirection: "row", gap: 8, marginTop: -4 },
  addArt: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 24 },
  addArtText: { color: "rgba(255,255,255,0.7)", fontSize: 13 },
  addArtHint: { color: "rgba(255,255,255,0.6)", fontSize: 12, textAlign: "center" },
  input: { color: "#FFFFFF", fontSize: 15, borderRadius: 12, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.1)", paddingHorizontal: 12, paddingVertical: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", marginLeft: -12 },
  chainRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 12 },
  chainIcon: { width: 24, height: 24, borderRadius: 6 },
  chainName: { flexShrink: 0, color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  chainCost: { flex: 1, minWidth: 0, textAlign: "right", color: "rgba(255,255,255,0.8)", fontSize: 12 },
  costSkeleton: { height: 14, width: 64, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.1)" },
});
