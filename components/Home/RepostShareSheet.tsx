import React, { memo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { getShareRefCode, shareWithRef, withLiveShareRef, withShareRef } from "../../libs/shareRef";
import { track } from "../../libs/analytics";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import type { IconName } from "../ui/Icon";
import { formatCompactNumber } from "../../libs/numbers.util";
import { useAppTheme } from "../../context/ThemeContext";
import { copyToClipboard } from "../../libs/clipboard.utils";
import { toastSuccess } from "../../libs/toast";
import { postEmbedCode } from "../../libs/embed-code";
import { reportPostEvent } from "../../services/post-stats.service";
import { QUOTE_WAIT_MS, usePostShotStep } from "../PostShot/usePostShotStep";

import { formatCount } from '../../libs/format-count';
const TEXT = "#F4F4F5";
const MUTED = "#9A9AA2";
const CHIP = "rgba(255,255,255,0.08)";
const LINE = "rgba(255,255,255,0.10)";

// Brand names, the same in every language.
const BRAND_X = "X";
const BRAND_WHATSAPP = "WhatsApp";

export interface RepostShareSheetProps {
  visible: boolean;
  onClose: () => void;
  isReposted: boolean;
  onRepost: () => void;
  onUndoRepost: () => void;
  onQuote: () => void;
  /** False when the author lets nobody else quote this post: the tile stays, disabled, saying so. */
  canQuote?: boolean;
  /** False for a followers-only or direct post: the Repost tile stays, disabled, saying why. */
  canRepost?: boolean;
  onCopyLink: () => void;
  /** The post's public link, for the share targets. */
  shareUrl: string;
  liveShare?: boolean;
  /** The post's tokenId, for the share count (a readable link carries no number). */
  tokenId?: string | number;
  /** The post's title, carried along as the share text where a target takes one. */
  shareText?: string;
  quoteCount: number;
  repostCount: number;
  /** Omit both to leave out the who-quoted / who-reposted lists (a governance proposal has none). */
  onViewQuotes?: () => void;
  onViewReposts?: () => void;
  /** The post to offer embed code for; omit to leave the Embed target out. */
  embedTokenId?: string | number;
  /** The post to offer "Screenshot" for; omit to leave the target out. */
  screenshotTokenId?: string | number;
}

/** Share targets that take a link in their URL; each falls back to its web page. */
export function shareTargetUrl(target: "x" | "telegram" | "whatsapp", url: string, text?: string): string {
  const u = encodeURIComponent(url);
  const msg = encodeURIComponent(text ? `${text} ${url}` : url);
  switch (target) {
    case "x":
      return `https://x.com/intent/post?url=${u}${text ? `&text=${encodeURIComponent(text)}` : ""}`;
    case "telegram":
      return `https://t.me/share/url?url=${u}${text ? `&text=${encodeURIComponent(text)}` : ""}`;
    case "whatsapp":
      return `https://wa.me/?text=${msg}`;
  }
}

function ShareTarget({ icon, glyph, label, onPress, radius }: { icon?: IconName; glyph?: string; label: string; onPress: () => void; radius: number }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.target}>
      <View style={[styles.targetIcon, { borderRadius: radius }]}>
        {icon ? <Icon name={icon} size={20} color={TEXT} /> : <Text style={styles.glyph}>{glyph}</Text>}
      </View>
      <Text numberOfLines={1} style={styles.targetLabel}>{label}</Text>
    </Pressable>
  );
}

/**
 * The post page's one sheet for passing a post on: repost (or undo it) and
 * quote as two big tiles, a row of places to share the link, then the lists
 * of who quoted it and who reposted it.
 */
function RepostShareSheetComponent({
  visible,
  onClose,
  isReposted,
  onRepost,
  onUndoRepost,
  onQuote,
  canQuote = true,
  canRepost = true,
  onCopyLink,
  shareUrl,
  liveShare,
  tokenId,
  shareText,
  quoteCount,
  repostCount,
  onViewQuotes,
  onViewReposts,
  embedTokenId,
  screenshotTokenId,
}: RepostShareSheetProps) {
  const { t } = useTranslation();
  const shot = usePostShotStep(visible, onClose, screenshotTokenId);
  const { skin } = useAppTheme();
  const radius = skin?.square ? 0 : 12;

  // Every way out of this sheet counts as a share in the creator's stats.
  const reportShare = useCallback(
    () => reportPostEvent(tokenId != null ? String(tokenId) : shareUrl.match(/\/post\/(\d+)/)?.[1], "share"),
    [tokenId, shareUrl],
  );

  const later = useCallback((fn: () => void, ms = 300) => {
    onClose();
    setTimeout(fn, ms);
  }, [onClose]);

  const openTarget = useCallback((target: "x" | "telegram" | "whatsapp") => {
    onClose();
    const url = liveShare ? withLiveShareRef(shareUrl, canRepost) : withShareRef(shareUrl);
    Linking.openURL(shareTargetUrl(target, url, shareText)).catch(() => {});
    track("share", { kind: liveShare ? "live" : "post", channel: target, has_ref: liveShare ? url !== shareUrl : !!getShareRefCode() });
    reportShare();
  }, [onClose, shareUrl, shareText, reportShare, liveShare, canRepost]);

  const nativeShare = useCallback(() => {
    later(() => {
      const url = liveShare ? withLiveShareRef(shareUrl, canRepost) : shareUrl;
      shareWithRef({ message: shareText ? `${shareText}\n${url}` : url, url }, undefined, liveShare ? "live" : "post")
        .then((result) => { if (result.action === Share.sharedAction) reportShare(); })
        .catch(() => {});
    });
  }, [later, shareUrl, shareText, reportShare, liveShare, canRepost]);

  const noRepost = !isReposted && !canRepost;

  return (
    <>
    <GlassModal visible={shot.menuVisible} onClose={onClose} onDismiss={shot.onMenuDismiss} presentation="bottom" scrollable maxHeight="80%" blurIntensity={50}>
      <View style={styles.grabWrap}>
        <View style={styles.grab} />
      </View>
      <View style={styles.body} testID="repost-share-sheet">
        <Text style={styles.title}>{t("feedCard.repostAndShare")}</Text>
        <View style={styles.tiles}>
          <Pressable
            onPress={() => {
              if (isReposted) onUndoRepost();
              else onRepost();
              onClose();
            }}
            disabled={!isReposted && !canRepost}
            accessibilityRole="button"
            accessibilityState={{ disabled: !isReposted && !canRepost }}
            accessibilityLabel={isReposted ? t("feedCard.undoRepost") : t("feedCard.repost")}
            style={[styles.bigTile, { borderRadius: radius }, !isReposted && !canRepost && { opacity: 0.45 }]}
          >
            <View style={styles.tileHead}>
              <Icon name="Repeat2" size={20} color={TEXT} strokeWidth={isReposted ? 2.6 : 2} />
              <Text style={styles.tileTitle}>{isReposted ? t("feedCard.undoRepost") : t("feedCard.repost")}</Text>
            </View>
            {noRepost && canQuote ? <Text style={styles.tileHint}>{t("postVisibility.noRepost")}</Text> : null}
          </Pressable>
          <Pressable
            onPress={() => later(onQuote, QUOTE_WAIT_MS)}
            disabled={!canQuote}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canQuote }}
            accessibilityLabel={t("transcript.quote")}
            style={[styles.bigTile, { borderRadius: radius }, !canQuote && { opacity: 0.45 }]}
          >
            <View style={styles.tileHead}>
              <Icon name="Quote" size={20} color={TEXT} />
              <Text style={styles.tileTitle}>{t("transcript.quote")}</Text>
            </View>
            {canQuote || noRepost ? null : <Text style={styles.tileHint}>{canRepost ? t("quotePolicy.off") : t("postVisibility.noRepost")}</Text>}
          </Pressable>
        </View>
        {/* One reason for both, said once. */}
        {noRepost && !canQuote ? <Text style={[styles.tileHint, { marginTop: 8, paddingHorizontal: 12 }]}>{t("postVisibility.noRepost")}</Text> : null}

        <Text style={styles.section}>{t("feedCard.shareTo")}</Text>
        <View style={styles.targets}>
          <ShareTarget
            icon="Link"
            label={t("postOptions.copyLink")}
            radius={radius}
            onPress={() => {
              onCopyLink();
              reportShare();
              onClose();
            }}
          />
          {screenshotTokenId != null && (
            <ShareTarget icon="Camera" label={t("postShot.short")} radius={radius} onPress={shot.start} />
          )}
          <ShareTarget glyph="𝕏" label={BRAND_X} radius={radius} onPress={() => openTarget("x")} />
          <ShareTarget icon="Send" label={t("careers.telegram")} radius={radius} onPress={() => openTarget("telegram")} />
          <ShareTarget icon="MessageCircle" label={BRAND_WHATSAPP} radius={radius} onPress={() => openTarget("whatsapp")} />
          {embedTokenId != null && (
            <ShareTarget
              icon="CodeXml"
              label={t("postOptions.embed")}
              radius={radius}
              onPress={() => {
                copyToClipboard(postEmbedCode(embedTokenId));
                toastSuccess(t("postOptions.embedCodeCopied"));
                track("share", { kind: "post", channel: "embed", has_ref: false });
                onClose();
              }}
            />
          )}
          <ShareTarget icon="Ellipsis" label={t("feedCard.moreShare")} radius={radius} onPress={nativeShare} />
        </View>

        {onViewQuotes && onViewReposts && (
        <View style={styles.lists}>
          <Pressable
            onPress={() => later(onViewQuotes)}
            accessibilityRole="button"
            accessibilityLabel={`${t("feedCard.viewQuotes")}, ${formatCount(quoteCount)}`}
            style={styles.listRow}
          >
            <Icon name="Quote" size={18} color={TEXT} />
            <Text style={styles.listLabel}>{t("feedCard.viewQuotes")}</Text>
            {quoteCount > 0 ? <Text style={styles.listCount}>{formatCompactNumber(quoteCount)}</Text> : null}
            <Icon name="ChevronRight" size={16} color={MUTED} />
          </Pressable>
          <View style={styles.listDivider} />
          <Pressable
            onPress={() => later(onViewReposts)}
            accessibilityRole="button"
            accessibilityLabel={`${t("feedCard.viewReposts")}, ${formatCount(repostCount)}`}
            style={styles.listRow}
          >
            <Icon name="Repeat2" size={18} color={TEXT} />
            <Text style={styles.listLabel}>{t("feedCard.viewReposts")}</Text>
            {repostCount > 0 ? <Text style={styles.listCount}>{formatCompactNumber(repostCount)}</Text> : null}
            <Icon name="ChevronRight" size={16} color={MUTED} />
          </Pressable>
        </View>
        )}
      </View>
    </GlassModal>
    {shot.sheet}
    </>
  );
}

const styles = StyleSheet.create({
  grabWrap: { alignItems: "center", paddingTop: 10, paddingBottom: 2 },
  grab: { width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.22)" },
  body: { paddingHorizontal: 16, paddingBottom: 18 },
  title: { color: TEXT, fontSize: 18, fontWeight: "700", paddingTop: 8, paddingBottom: 12 },
  tiles: { flexDirection: "row", gap: 8 },
  bigTile: { flex: 1, padding: 12, backgroundColor: CHIP, borderWidth: 1, borderColor: LINE },
  tileHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  tileTitle: { color: TEXT, fontSize: 15, fontWeight: "800", flexShrink: 1 },
  tileHint: { color: MUTED, fontSize: 12, marginTop: 4 },
  section: {
    color: MUTED,
    fontSize: 12,
    fontWeight: "800",
    paddingTop: 16,
    paddingBottom: 8,
  },
  // Four to a row, so no name is cut short.
  targets: { flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
  target: { width: "25%", alignItems: "center", gap: 6 },
  targetIcon: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: CHIP,
    borderWidth: 1,
    borderColor: LINE,
  },
  glyph: { color: TEXT, fontSize: 19, fontWeight: "800" },
  targetLabel: { color: "#D4D4D8", fontSize: 11.5 },
  lists: { marginTop: 12 },
  listRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  listLabel: { flex: 1, color: TEXT, fontSize: 15, fontWeight: "700" },
  listCount: { color: MUTED, fontSize: 14, fontWeight: "700" },
  listDivider: { height: StyleSheet.hairlineWidth, backgroundColor: LINE },
});

const RepostShareSheet = memo(RepostShareSheetComponent);
export default RepostShareSheet;
