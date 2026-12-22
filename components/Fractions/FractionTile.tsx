/**
 * The square-thumbnail tile both fraction grids are built from — a market
 * listing and a held position are the same shape with different lines under
 * the picture, so they share the frame, the "n / 1000" chip and the fallback.
 *
 * The title and thumbnail come off the listing's snapshot (or the position's),
 * never a per-card fetch: a grid of sixty is one query.
 */
import { fractionPostNumber } from "../../libs/fractionPostNumber";
import React, { memo, useState } from "react";
import { View, Text, Pressable, StyleSheet, Platform } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import { TOTAL_FRACTIONS } from "../../hooks/useFractionMarket";
import { getNFT } from "../../services/nft.service";
import { fractionImageFor, firstFeedImage } from "../../libs/fractionThumb";

const SERIF = Platform.select({ ios: "Georgia", android: "serif", default: "serif" });

/**
 * Older listings of multi-image posts were saved without a picture, posts can
 * be deleted, and text and audio posts never had one. When the snapshot is
 * missing or fails to load, ask the post itself once (cached for an hour).
 */
function useFractionPostPreview(tokenId: string, postType: string | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["fraction-post-preview", tokenId],
    enabled,
    staleTime: 60 * 60_000,
    retry: false,
    queryFn: async () => {
      try {
        const post: any = (await getNFT(tokenId, { allowAnonymous: true })).result;
        return {
          imageUrl: fractionImageFor(post, 200) || firstFeedImage(tokenId, postType),
          title: String(post?.name || "").trim() || null,
          text: String(post?.description || "").trim() || null,
          postType: (post?.postType as string) || null,
        };
      } catch {
        return { imageUrl: firstFeedImage(tokenId, postType), title: null, text: null, postType: null };
      }
    },
  });
}

interface Props {
  tokenId: string;
  title: string | null;
  imageUrl: string | null;
  postType?: string | null;
  /** The number on the chip: fractions available, or held. */
  units: number;
  showYours?: boolean;
  /** A free giveaway listing. */
  showFree?: boolean;
  onPress: () => void;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Just the picture part of a tile: the post's image, or for picture-less
 * posts (text, audio) a small text card. Fills its parent.
 */
export const FractionArt = memo(function FractionArt({ tokenId, title, imageUrl, postType, compact }: {
  tokenId: string;
  title?: string | null;
  imageUrl?: string | null;
  postType?: string | null;
  /** Small row thumbnails: the full card's top gap pushed the words below the edge. */
  compact?: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const needsPost = !imageUrl || failed === imageUrl;
  const { data: post } = useFractionPostPreview(tokenId, postType, needsPost);
  const fallback = post?.imageUrl && failed !== post.imageUrl ? post.imageUrl : null;
  const src = needsPost ? fallback : imageUrl;
  const heading = (title || "").trim() || post?.title || "";
  const body = post?.text || "";
  const isAudio = /audio/.test(postType || post?.postType || "");
  if (!src && compact) {
    return (
      <View style={styles.compactCard}>
        {isAudio ? (
          <Icon name="Music" size={18} color="rgba(255,255,255,0.6)" />
        ) : (
          <Text style={styles.compactText} numberOfLines={3}>
            {heading || body || `#${tokenId}`}
          </Text>
        )}
      </View>
    );
  }
  return src ? (
    <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} onError={() => setFailed(src)} />
  ) : (
    // Text card: poems and other picture-less posts read as themselves.
    <View style={styles.textCard}>
      {isAudio && <Icon name="Music" size={22} color="rgba(255,255,255,0.3)" />}
      {!!heading && (
        <Text style={styles.cardTitle} numberOfLines={2}>
          {heading}
        </Text>
      )}
      {!!body && (
        <Text style={styles.cardBody} numberOfLines={4}>
          {body}
        </Text>
      )}
      {!heading && !body && <Text style={styles.cardBody}>#{tokenId}</Text>}
    </View>
  );
});

const FractionTile: React.FC<Props> = ({
  tokenId,
  title,
  imageUrl,
  postType,
  units,
  showYours,
  showFree,
  onPress,
  children,
  footer,
}) => {
  const { t } = useTranslation();
  const [failed, setFailed] = useState<string | null>(null);
  const needsPost = !imageUrl || failed === imageUrl;
  const { data: post } = useFractionPostPreview(tokenId, postType, needsPost);
  const fallback = post?.imageUrl && failed !== post.imageUrl ? post.imageUrl : null;
  const src = needsPost ? fallback : imageUrl;
  const heading = (title || "").trim() || post?.title || "";
  const body = post?.text || "";
  const isAudio = /audio/.test(postType || post?.postType || "");
  const postNumber = fractionPostNumber(heading, tokenId);
  const name = heading || t("fractions.postNumber", { id: tokenId });
  return (
    <View style={styles.card}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={postNumber ? `${name}, ${postNumber}` : name}>
        <View style={styles.thumb}>
          {src ? (
            <Image
              source={{ uri: src }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={150}
              onError={() => setFailed(src)}
            />
          ) : (
            // Text card: poems and other picture-less posts read as themselves.
            <View style={styles.textCard}>
              {isAudio && <Icon name="Music" size={22} color="rgba(255,255,255,0.3)" />}
              {!!heading && (
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {heading}
                </Text>
              )}
              {!!body && (
                <Text style={styles.cardBody} numberOfLines={4}>
                  {body}
                </Text>
              )}
              {!heading && !body && <Text style={styles.cardBody}>#{tokenId}</Text>}
            </View>
          )}
          <View style={styles.chipRow}>
            <View style={styles.chip}>
              <Text style={styles.chipText}>
                {units} / {TOTAL_FRACTIONS}
              </Text>
            </View>
            {showYours && (
              <View style={[styles.chip, styles.chipYours]}>
                <Text style={[styles.chipText, styles.chipYoursText]}>{t("fractions.yours")}</Text>
              </View>
            )}
          </View>
          {showFree && !showYours && (
            <View style={[styles.chip, styles.chipRight, styles.chipFree]}>
              <Text style={[styles.chipText, styles.chipFreeText]}>{t("fractions.freeBadge")}</Text>
            </View>
          )}
        </View>
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={1}>
            {name}
          </Text>
          {postNumber && <Text style={styles.postNumber}>{postNumber}</Text>}
          {children}
        </View>
      </Pressable>
      {footer}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  thumb: {
    aspectRatio: 1,
    backgroundColor: "rgba(255,255,255,0.04)",
    alignItems: "center",
    justifyContent: "center",
  },
  textCard: {
    ...StyleSheet.absoluteFillObject,
    paddingHorizontal: 12,
    paddingTop: 34,
    paddingBottom: 10,
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  compactCard: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    padding: 4,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  compactText: { fontFamily: SERIF, color: "rgba(255,255,255,0.85)", fontSize: 9, lineHeight: 11, fontWeight: "600", textAlign: "center" },
  cardTitle: { fontFamily: SERIF, color: "rgba(255,255,255,0.92)", fontSize: 14, lineHeight: 19, fontWeight: "700" },
  cardBody: { fontFamily: SERIF, color: "rgba(255,255,255,0.55)", fontSize: 10.5, lineHeight: 15 },
  chipRow: {
    position: "absolute",
    top: 8,
    left: 8,
    right: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: 2,
  },
  chip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  chipRight: { position: "absolute", top: 8, right: 8 },
  chipYours: { paddingHorizontal: 4, marginStart: "auto", maxWidth: "100%", backgroundColor: "rgba(255,255,255,0.9)" },
  chipText: { color: "rgba(255,255,255,0.9)", fontSize: 10, fontWeight: "700", flexShrink: 0 },
  chipYoursText: { textAlign: "center", color: "#09090B" },
  chipFree: { backgroundColor: "hsla(160, 84%, 39%, 0.92)" },
  chipFreeText: { color: "#FFFFFF" },
  body: { padding: 10, gap: 3 },
  postNumber: { color: "#A1A1AA", fontSize: 12 },
  title: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
});

export default memo(FractionTile);
