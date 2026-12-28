/**
 * Make an earned NFT: picture (or words), name, how people earn it (join one of
 * your groups, like one of your posts, buy one of your products) and copies.
 * Nothing is minted now; each person who earns it mints their own copy on
 * claim, and we pay that fee. Port of web CreateEarnNftForm.
 */
import React, { useState } from "react";
import LoadErrorState from "../ui/LoadErrorState";
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import Icon from "../ui/Icon";
import { KitButton, useKitColors } from "../page/PageKit";
import { NftArt } from "../NftMarket/NftTile";
import { GlowTabButton } from "../ui/GlowTabs";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { HAS_SKIA, optionalSkia } from "../../libs/skia";
import { withWalletHeader } from "../../libs/supabase-wallet-client";
import { toastError } from "../../libs/toast";
import { supabase } from "../../services/supabase";
import { resolvePostTarget as postIdFrom } from '../../libs/resolve-post-target';
import { useWalletAddress } from "../../hooks/useCommunityAdmin";
import { earnNfts, MAX_EARN_COPIES, type EarnAction, type EarnNft } from "../../services/earn.service";
import { EarnNftRow, earnHowLine } from "./EarnNft";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { cdnImage } from "../../libs/cdnImage";
import SmartImage from "../common/SmartImage";

const MAX_ART_BYTES = 42 * 1024 * 1024;
const RESALE_CHOICES = [0, 250, 500, 1000];
const TEXT_CARD = { background: "#0b0b0c", ink: "#ffffff" };
const pctLabel = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 1 : 0)}%`;

interface Target { id: string; name: string; image: string | null }
interface Art { uri: string; name: string; mimeType: string }

export default function CreateEarnNft({ onBack, onDone, onSignIn, bottomInset = 120, preview }: {
  onBack: () => void;
  onDone: () => void;
  onSignIn: () => void;
  bottomInset?: number;
  preview?: { art?: string; action?: EarnAction; made?: EarnNft; targets?: Target[] };
}) {
  const { t } = useTranslation();
  const kit = useKitColors();
  const me = (useWalletAddress() ?? "").toLowerCase();
  const queryClient = useQueryClient();
  const [art, setArt] = useState<Art | null>(null);
  const [artUri, setArtUri] = useState<string | null>(preview?.art ?? null);
  const [name, setName] = useState(preview ? "Early supporter" : "");
  const [words, setWords] = useState("");
  const [action, setActionState] = useState<EarnAction>(preview?.action ?? "join_community");
  const [target, setTarget] = useState<Target | null>(preview?.targets?.[0] ?? null);
  const [postLink, setPostLink] = useState("");
  const [copiesText, setCopiesText] = useState("100");
  const [royaltyBps, setRoyaltyBps] = useState(500);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<EarnNft | null>(preview?.made ?? null);
  const canDrawText = HAS_SKIA;

  // Groups you run and your products: the things people can earn it from.
  const groups = useQuery({
    queryKey: ["earn-my-groups", me],
    enabled: !!me && !preview,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await withWalletHeader(
        supabase.from("community_members").select("role, communities(id, name, avatar_url, creator_wallet_address)").eq("status", "active").eq("wallet_address", me),
        me,
      );
      if (error) throw error;
      return (data ?? []) as unknown as { role: string; communities: { id: string; name: string; avatar_url: string | null; creator_wallet_address: string | null } | null }[];
    },
  });
  const listings = useQuery({
    queryKey: ["earn-my-products", me],
    enabled: !!me && !preview,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await withWalletHeader(
        supabase.from("store_listings").select("id, title, images").eq("wallet_address", me).neq("status", "deleted").order("created_at", { ascending: false }),
        me,
      );
      if (error) throw error;
      return (data ?? []) as { id: string; title: string; images: unknown }[];
    },
  });

  const source = action === "join_community" ? groups : listings;
  const myGroups: Target[] = preview?.targets ?? (groups.data ?? [])
    .filter((m) => m.communities && (m.role === "owner" || m.role === "admin" || String(m.communities.creator_wallet_address ?? "").toLowerCase() === me))
    .map((m) => ({ id: m.communities!.id, name: m.communities!.name, image: m.communities!.avatar_url }));
  const myProducts: Target[] = preview?.targets ?? (listings.data ?? [])
    .map((l) => ({ id: l.id, name: l.title, image: Array.isArray(l.images) && typeof l.images[0] === "string" ? l.images[0] : null }));

  const setAction = (a: EarnAction) => { if (busy) return; setActionState(a); setTarget(null); };
  const copies = Number(copiesText);
  const copiesOk = Number.isInteger(copies) && copies >= 1 && copies <= MAX_EARN_COPIES;
  const text = words.trim();
  const finalName = name.trim() || text.split(/\r?\n/)[0].slice(0, 60).trim();
  const ready = !!finalName && (!!art || (!!text && canDrawText)) && copiesOk && (action === "like_post" ? !!postLink.trim() : !!target);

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

  const create = async () => {
    if (!ready || busy || preview) return;
    if (!me) { onSignIn(); return; }
    setBusy(true);
    try {
      let targetId = target?.id ?? "";
      if (action === "like_post") {
        const id = await postIdFrom(postLink);
        if (!id) { toastError(t("earnNft.badPost", { defaultValue: "Paste a link to one of your posts" })); return; }
        targetId = id;
      }
      let upload = art;
      if (!upload) {
        const draw = optionalSkia(() => require("../../libs/nftTextArt") as typeof import("../../libs/nftTextArt"));
        upload = draw ? await draw.renderTextArt(text) : null;
        if (!upload) throw new Error(t("nftCreate.addArt", { defaultValue: "Add a picture or GIF" }));
      }
      const res = await earnNfts.create({ file: upload, name: finalName.slice(0, 80), description: text, copies, royaltyBps, action, targetId, wallet: me });
      setMade(res);
      void queryClient.invalidateQueries({ queryKey: ["earn-nfts"] });
    } catch (e) {
      toastError((e as Error)?.message || t("earnNft.createFailed", { defaultValue: "Could not make it. Try again." }));
    } finally {
      setBusy(false);
    }
  };

  const backLink = (
    <Pressable onPress={() => { if (!busy) onBack(); }} hitSlop={8} style={styles.back} accessibilityRole="button" testID="earn-create-back">
      <Icon name="ChevronLeft" size={16} color="rgba(255,255,255,0.7)" />
      <Text style={styles.backText}>{t("nftCreate.back", { defaultValue: "Back" })}</Text>
    </Pressable>
  );

  if (made) {
    return (
      <ScrollView contentContainerStyle={[styles.wrap, { paddingBottom: bottomInset }]} testID="earn-create-made">
        <View style={{ gap: 4 }}>
          <Text style={styles.eyebrow}>{t("earnNft.madeTitle", { defaultValue: "Your NFT is ready to earn" })}</Text>
          <Text style={styles.title} numberOfLines={2}>{made.name}</Text>
          <Text style={styles.sub}>
            {t("earnNft.madeBody", { how: earnHowLine(t, made), defaultValue: "{{how}}. It shows there and in the Earn tab. Each copy is made when someone claims it." })}
          </Text>
        </View>
        <View style={[styles.group, { borderColor: kit.hairline }]}>
          <EarnNftRow item={made} owner last />
        </View>
        <KitButton label={t("earnNft.done", { defaultValue: "Done" })} onPress={onDone} />
      </ScrollView>
    );
  }

  const targets = action === "join_community" ? myGroups : myProducts;
  const targetsLoading = !preview && (action === "join_community" ? groups.isLoading : listings.isLoading);
  const divider = { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: kit.hairline };

  return (
    <ScrollView contentContainerStyle={[styles.wrap, { paddingBottom: bottomInset }]} keyboardShouldPersistTaps="handled" testID="earn-create-form">
      {backLink}

      <Pressable onPress={pick} disabled={busy} style={styles.tile} accessibilityRole="button" accessibilityLabel={t("nftCreate.pickArt", { defaultValue: "Pick the art" })}>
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
              <View style={[styles.textCard, { backgroundColor: TEXT_CARD.background }]}>
                <Text style={[styles.textCardText, { color: TEXT_CARD.ink }]} numberOfLines={9}>{text}</Text>
              </View>
            ) : null}
          </View>
        </KeepDarkScope>
      </Pressable>

      <View>
        <TextInput
          value={name}
          onChangeText={(v) => setName(v.slice(0, 80))}
          editable={!busy}
          accessibilityLabel={t("nftCreate.name", { defaultValue: "Title" })}
          placeholder={t("nftCreate.namePlaceholder", { defaultValue: "Name your NFT" })}
          placeholderTextColor="rgba(255,255,255,0.3)"
          style={styles.title}
        />
        <TextInput
          value={words}
          onChangeText={(v) => setWords(v.slice(0, 2000))}
          editable={!busy}
          multiline
          accessibilityLabel={t("nftCreate.text", { defaultValue: "Text" })}
          placeholder={t("nftCreate.writeSomething", { defaultValue: "Write something" })}
          placeholderTextColor="rgba(255,255,255,0.4)"
          textAlignVertical="top"
          style={[styles.textBox, { borderColor: kit.hairline }]}
        />
      </View>

      <View>
        <View style={[styles.group, { borderColor: kit.hairline }]}>
          <View style={[styles.block, divider]} testID="earn-create-how">
            <Text style={styles.rowLabel}>{t("earnNft.howRow", { defaultValue: "How people earn it" })}</Text>
            <View style={styles.chips}>
              <GlowTabButton label={t("earnNft.actJoin", { defaultValue: "Join a group" })} on={action === "join_community"} disabled={busy} onPress={() => setAction("join_community")} />
              <GlowTabButton label={t("earnNft.actLike", { defaultValue: "Like a post" })} on={action === "like_post"} disabled={busy} onPress={() => setAction("like_post")} />
              <GlowTabButton label={t("earnNft.actBuy", { defaultValue: "Buy a product" })} on={action === "buy_product"} disabled={busy} onPress={() => setAction("buy_product")} />
            </View>
            {action === "like_post" ? (
              <TextInput
                value={postLink}
                onChangeText={(v) => setPostLink(v.slice(0, 300))}
                editable={!busy}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel={t("earnNft.postLink", { defaultValue: "Post link" })}
                placeholder={t("earnNft.postLinkPlaceholder", { defaultValue: "Paste a link to one of your posts" })}
                placeholderTextColor="rgba(255,255,255,0.4)"
                style={[styles.input, { borderColor: kit.hairline }]}
              />
            ) : (
              <View style={{ marginTop: 8 }} accessibilityRole="radiogroup">
                {targetsLoading ? (
                  <PageContentSkeleton section style={{ paddingHorizontal: 0 }} />
                ) : targets.length ? targets.map((g) => {
                  const on = target?.id === g.id;
                  return (
                    <Pressable
                      key={g.id}
                      onPress={() => { if (!busy) setTarget(on ? null : g); }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      style={[styles.targetRow, on && { backgroundColor: "rgba(255,255,255,0.10)" }]}
                    >
                      <View style={styles.targetArt}>
                        {g.image ? <SmartImage source={{ uri: cdnImage(g.image, { width: 56 }) }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                      </View>
                      <Text style={styles.targetName} numberOfLines={1}>{g.name}</Text>
                      <View style={{ width: 20, alignItems: "center" }}>{on ? <Icon name="Check" size={16} color="#FFFFFF" /> : null}</View>
                    </Pressable>
                  );
                }) : source.isLoadingError ? (
                  <LoadErrorState compact onRetry={source.refetch} />
                ) : source.isLoading ? (
                  <PageContentSkeleton section count={2} style={{ paddingHorizontal: 0, paddingVertical: 4 }} />
                ) : (
                  <Text style={styles.hint}>
                    {action === "join_community"
                      ? t("earnNft.noGroups", { defaultValue: "You do not run a group yet. Make one in Communities first." })
                      : t("earnNft.noProducts", { defaultValue: "You have no products yet. Add one in your store first." })}
                  </Text>
                )}
              </View>
            )}
          </View>
          <View style={[styles.block, divider]} testID="earn-create-copies">
            <Text style={styles.rowLabel}>{t("earnNft.copiesRow", { defaultValue: "Copies to give out" })}</Text>
            <TextInput
              keyboardType="number-pad"
              value={copiesText}
              onChangeText={(v) => setCopiesText(v.replace(/[^\d]/g, "").slice(0, 7))}
              editable={!busy}
              accessibilityLabel={t("nftCreate.copiesAmount", { defaultValue: "How many copies" })}
              style={[styles.input, { borderColor: kit.hairline }]}
            />
          </View>
          <View style={styles.block} testID="earn-create-resale">
            <Text style={styles.rowLabel}>{t("collect.yourRoyaltyShort", { defaultValue: "You earn on resales" })}</Text>
            <View style={styles.chips}>
              {RESALE_CHOICES.map((bps) => (
                <GlowTabButton key={bps} label={bps === 0 ? t("collect.noRoyalty", { defaultValue: "Nothing" }) : pctLabel(bps)} on={royaltyBps === bps} disabled={busy} onPress={() => setRoyaltyBps(bps)} />
              ))}
            </View>
          </View>
        </View>
        <Text style={styles.note}>
          {t("earnNft.freeNote", { defaultValue: "Free for you and for them: we pay the fee when someone claims. On BNB Chain." })}
        </Text>
      </View>

      <KitButton
        label={busy ? "" : t("earnNft.create", { defaultValue: "Create earned NFT" })}
        icon={busy ? <ActivityIndicator size="small" color="#0B0B0C" /> : undefined}
        disabled={!ready || busy}
        onPress={() => void create()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 16 },
  back: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginBottom: -4 },
  backText: { color: "rgba(255,255,255,0.7)", fontSize: 13, fontWeight: "500" },
  eyebrow: { color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: "500", paddingHorizontal: 4 },
  title: { color: "#FFFFFF", fontSize: 24, fontWeight: "700", letterSpacing: -0.3, paddingHorizontal: 4, paddingVertical: 0 },
  sub: { color: "rgba(255,255,255,0.6)", fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
  textBox: { minHeight: 96, maxHeight: 240, fontSize: 16, lineHeight: 22, color: "rgba(255,255,255,0.9)", marginTop: 10, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 12, borderRadius: 12, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.05)" },
  tile: { width: "100%", aspectRatio: 1, borderRadius: 16, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.05)" },
  addArt: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 24 },
  addArtText: { color: "rgba(255,255,255,0.7)", fontSize: 13 },
  addArtHint: { color: "rgba(255,255,255,0.6)", fontSize: 12, textAlign: "center" },
  textCard: { flex: 1, justifyContent: "center", paddingHorizontal: "9%" },
  textCardText: { fontSize: 28, lineHeight: 35, fontWeight: "700" },
  group: { borderRadius: 16, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.05)", overflow: "hidden" },
  block: { paddingHorizontal: 16, paddingVertical: 12 },
  rowLabel: { color: "#FFFFFF", fontSize: 15, marginBottom: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", marginLeft: -12 },
  input: { color: "#FFFFFF", fontSize: 16, borderRadius: 12, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.1)", paddingHorizontal: 12, paddingVertical: 10, marginTop: 8 },
  targetRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 12 },
  targetArt: { width: 32, height: 32, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.10)" },
  targetName: { flex: 1, minWidth: 0, color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  hint: { color: "rgba(255,255,255,0.6)", fontSize: 13, paddingVertical: 8, paddingHorizontal: 4 },
  note: { color: "rgba(255,255,255,0.5)", fontSize: 12, marginTop: 10, paddingHorizontal: 4 },
});
