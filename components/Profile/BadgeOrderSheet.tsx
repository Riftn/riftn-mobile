import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import AutoSaveStatus from "../ui/AutoSaveStatus";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import BadgeArtwork from "../common/BadgeArtwork";
import StreamerBadge from "../Live/StreamerBadge";
import { EarlySupporterBadgeArt } from "../common/EarlySupporterChip";
import { CategoryBadge, categoryBadgeFor } from "./ProfileNameBadges";
import { ReorderItem, useReorder } from "../common/Reorder";
import { useAppTheme } from "../../context/ThemeContext";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { AuthService } from "../../services/auth.service";
import { getAccountProfile } from "../../services/user.service";
import { usePremiumLook } from "../../hooks/usePremiumStatus";
import { PremiumArt } from "../Premium/PremiumMark";
import { useAutoSave } from "../../hooks/useAutoSave";
import { useStreamerProgress } from "../../hooks/useStreamerProgress";
import { useEarlyAccess, useEarlySupporter } from "../../hooks/useEarlyAccess";
import { useMilestones } from "../../hooks/useMilestones";
import { EARLY_SUPPORTER_OPEN_BY, EARLY_SUPPORTER_REQUEST_ID } from "../../libs/early-access";
import { showEarlySupporterBadge } from "../../libs/earlySupporterPref";
import { getBadgeUrl, getProfileBadgeStyle, resolveBadgeBalance, resolveBadgeLock, resolveBadgeUsername } from "../../libs/misc";
import {
  DEFAULT_BADGE_LAYOUT,
  UNDER_NAME_MARK,
  customsWithBadgeLayout,
  isDefaultBadgeLayout,
  layoutForCategoryWord,
  readCategoryAsWord,
  layoutToList,
  listToLayout,
  readBadgeLayout,
  writeBadgeLayout,
  type BadgeLayout,
  type NameBadgeId,
} from "../../libs/badgeOrder";
import PageContentSkeleton from "../common/PageContentSkeleton";

/**
 * Arrange your badges (Requests 0c38db9c). The app's side of web's
 * `BadgeOrderSheet`: people drag the badges by their name into any order with
 * the same hold, lift, haptic and slide as rearranging the menu
 * (components/common/Reorder). The "Under your name" line is in the list too:
 * badges dragged below it sit under the name, by the @handle.
 *
 * Saves on its own after every drop into the public profile
 * (`customs.badgeOrder`, libs/badgeOrder), so everyone sees this order.
 */

const ROW = 52;
const GAP = 6;
const ART = 28;
/** Screenshots: the wallet whose streamer badge the preview draws. */
export const PREVIEW_STREAMER = "0x7777777777777777777777777777777777777779";

interface BadgeOrderSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Screenshots: start from these customs, show every badge and save nothing. */
  preview?: Record<string, unknown>;
  /** Screenshots: the customs a save would send. */
  onPreviewSave?: (customs: Record<string, unknown>) => void;
}

const BadgeOrderSheet: React.FC<BadgeOrderSheetProps> = ({ visible, onClose, preview, onPreviewSave }) => {
  const { t } = useTranslation();
  const { colors, isLight } = useAppTheme();
  const user = useUser();
  const { patchUser } = useAuthActions();
  const address = user?.address || user?.walletAddress || "";
  const [customs, setCustoms] = useState<Record<string, unknown> | null>(preview ?? null);
  const [layout, setLayout] = useState<BadgeLayout>(() => readBadgeLayout(preview));
  const [asWord, setAsWord] = useState<boolean>(() => readCategoryAsWord(preview));
  const [saved, setSaved] = useState(() => `${writeBadgeLayout(readBadgeLayout(preview))}#${readCategoryAsWord(preview) ? "word" : "badge"}`);

  useEffect(() => {
    if (!visible || preview || !address) return;
    let live = true;
    getAccountProfile(address)
      .then((account) => {
        if (!live) return;
        const loaded = ((account?.customs ?? {}) as Record<string, unknown>);
        const stored = readBadgeLayout(loaded);
        setCustoms(loaded);
        setLayout(stored);
        setAsWord(readCategoryAsWord(loaded));
        setSaved(`${writeBadgeLayout(stored)}#${readCategoryAsWord(loaded) ? "word" : "badge"}`);
      })
      .catch(() => { if (live) setCustoms((user?.customs as Record<string, unknown> | undefined) ?? {}); });
    return () => { live = false; };
  }, [visible, address, preview, user?.customs]);

  // Which badges you wear right now; only those are listed.
  const badgeVal = resolveBadgeBalance(user as any);
  const badgeImage = getBadgeUrl(badgeVal, { lock: resolveBadgeLock(user as any), username: resolveBadgeUsername(user as any) });
  const streamer = useStreamerProgress(visible ? address : null).data;
  const streamerCard = streamer?.cards.find((card) => card.id === streamer.selectedBadgeId && card.earnedAt);
  const earlyOpen = useEarlyAccess(EARLY_SUPPORTER_REQUEST_ID, EARLY_SUPPORTER_OPEN_BY);
  const early = useEarlySupporter(address, user?.username ?? null, visible && earlyOpen).data;
  const museum = useMilestones(visible ? address : undefined).data;
  const category = categoryBadgeFor(customs);
  const mark = usePremiumLook(address);
  const has = useCallback((id: NameBadgeId): boolean => {
    if (preview) return true;
    switch (id) {
      case "nft": return !!badgeImage || !!mark;
      case "streamer": return !!(streamer && streamer.totalStreams > 0 && streamerCard);
      case "early": return earlyOpen && !!early && early.shipped >= 1 && showEarlySupporterBadge(customs, !!museum && !museum.hidden);
      case "category": return !!category;
      default: return false;
    }
  }, [preview, badgeImage, mark, streamer, streamerCard, earlyOpen, early, customs, museum, category]);

  const ids = useMemo(() => layoutToList(layout, has), [layout, has]);
  const commit = useCallback((next: string[]) => setLayout((prev) => listToLayout(next, prev)), []);
  const reorder = useReorder({ ids, onCommit: commit, disabled: !customs, liftScale: 1.02 });

  const key = `${writeBadgeLayout(layout)}#${asWord ? "word" : "badge"}`;
  const save = async (): Promise<boolean> => {
    if (!customs) return false;
    const next = customsWithBadgeLayout(customs, layout, asWord);
    if (preview) { setCustoms(next); setSaved(key); onPreviewSave?.(next); return true; }
    try {
      await AuthService.updateProfile({ customs: JSON.stringify(next) });
      setCustoms(next);
      setSaved(key);
      await patchUser({ customs: next } as any);
      return true;
    } catch {
      return false;
    }
  };
  const autoSave = useAutoSave({ pendingKey: customs && key !== saved ? key : null, delay: 0, save });

  const art = (id: NameBadgeId): React.ReactNode => {
    switch (id) {
      case "nft": return mark ? <PremiumArt look={mark} size={ART} /> : badgeImage ? <BadgeArtwork source={badgeImage as any} contentFit="contain" style={getProfileBadgeStyle(badgeImage as number, ART, ART)} /> : null;
      case "streamer": return <StreamerBadge address={address || (preview ? PREVIEW_STREAMER : "")} size={ART} />;
      case "early": return <EarlySupporterBadgeArt size={ART} />;
      case "category": return <CategoryBadge customs={customs} as="badge" />;
      default: return null;
    }
  };
  const label = (id: NameBadgeId): string => {
    switch (id) {
      case "nft": return mark === "crown" ? t("premium.crownLabel") : mark ? t("premium.markLabel") : t("badgeOrder.nft");
      case "streamer": return streamerCard ? t(`live.progress.card.${streamerCard.id}.name`, { defaultValue: t("badgeOrder.streamer") }) : t("badgeOrder.streamer");
      case "early": return t("badgeOrder.early");
      case "category": return category ? t(category.labelKey) : t("badgeOrder.category");
      default: return "";
    }
  };

  const ink = colors.foreground;
  const muted = isLight ? "hsla(240,8%,4%,0.76)" : "hsla(0,0%,100%,0.72)";
  const rowFill = isLight ? "hsla(240,6%,8%,0.05)" : "hsla(0,0%,100%,0.06)";
  const rowLine = isLight ? "hsla(240,6%,8%,0.10)" : "hsla(0,0%,100%,0.10)";
  const liftLine = isLight ? "hsla(240,6%,8%,0.28)" : "hsla(0,0%,100%,0.30)";
  const empty = ids.length <= 1;
  const resetDisabled = !customs || isDefaultBadgeLayout(layout);

  return (
    <GlassModal surface="theme" visible={visible} onClose={onClose} presentation="bottom" maxHeight="88%">
      <View className="px-3 pb-5 pt-2" style={styles.sheet}>
        <Text style={[styles.title, { color: ink }]}>{t("badgeOrder.title")}</Text>
        <Text style={[styles.hint, { color: muted }]}>{t("badgeOrder.hint")}</Text>
        <Animated.ScrollView
          ref={reorder.scrollRef}
          onLayout={reorder.onViewportLayout}
          scrollEnabled={!reorder.draggingId}
          style={styles.scroll}
          contentContainerStyle={styles.inside}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {!customs && <PageContentSkeleton section={false} count={5} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />}
          {!!customs && empty && <Text style={[styles.note, { color: muted }]}>{t("badgeOrder.empty")}</Text>}
          {!!customs && !empty && (
            <>
              <Text style={[styles.lane, { color: muted }]}>{t("badgeOrder.beside")}</Text>
              <View style={styles.list}>
                {reorder.order.map((id) => {
                  const lifted = reorder.draggingId === id;
                  if (id === UNDER_NAME_MARK) {
                    return (
                      <ReorderItem key={id} id={id} ctx={reorder.ctx} style={styles.slot}>
                        <View
                          testID="badge-order-line"
                          style={[styles.row, lifted && { backgroundColor: rowFill, borderColor: liftLine }]}
                        >
                          <Text style={[styles.lineLabel, { color: muted }]}>{t("badgeOrder.under")}</Text>
                          <View style={[styles.rule, { backgroundColor: rowLine }]} />
                          <Icon name="Grip" size={18} color={muted} />
                        </View>
                      </ReorderItem>
                    );
                  }
                  const badgeId = id as NameBadgeId;
                  return (
                    <ReorderItem key={id} id={id} ctx={reorder.ctx} style={styles.slot}>
                      <View
                        testID={`badge-order-row-${id}`}
                        accessible
                        accessibilityLabel={label(badgeId)}
                        style={[styles.row, lifted && { backgroundColor: rowFill, borderColor: liftLine }]}
                      >
                        <View pointerEvents="none" style={styles.art}>{art(badgeId)}</View>
                        <Text numberOfLines={1} style={[styles.label, { color: ink }]}>{label(badgeId)}</Text>
                        <Icon name="Grip" size={18} color={muted} />
                      </View>
                    </ReorderItem>
                  );
                })}
              </View>
              {!!category && (
                <SwitchLine testID="badge-order-category-word" style={[styles.switchRow, { borderColor: rowLine }]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.label, { color: ink }]}>{t("badgeOrder.asWord", { name: t(category.labelKey) })}</Text>
                    <Text style={[styles.switchHint, { color: muted }]}>{t("badgeOrder.asWordHint")}</Text>
                  </View>
                  <CustomSwitch
                    accessibilityLabel={t("badgeOrder.asWord", { name: t(category.labelKey) })}
                    value={asWord}
                    disabled={!customs}
                    onValueChange={(on) => {
                      setAsWord(on);
                      if (on) setLayout((prev) => layoutForCategoryWord(prev));
                    }}
                  />
                </SwitchLine>
              )}
            </>
          )}
        </Animated.ScrollView>
        <View style={styles.actions}>
          <Pressable
            onPress={() => setLayout({ beside: [...DEFAULT_BADGE_LAYOUT.beside], under: [...DEFAULT_BADGE_LAYOUT.under] })}
            disabled={resetDisabled}
            accessibilityRole="button"
            hitSlop={6}
          >
            <View style={[styles.chip, { backgroundColor: rowFill, borderColor: rowLine }, resetDisabled && styles.disabled]}>
              <Text style={[styles.chipText, { color: ink }]}>{t("badgeOrder.reset")}</Text>
            </View>
          </Pressable>
          <AutoSaveStatus status={autoSave.status} onRetry={autoSave.retry} />
        </View>
      </View>
    </GlassModal>
  );
};

const styles = StyleSheet.create({
  sheet: { maxHeight: "100%" },
  title: { fontSize: 18, fontWeight: "600" },
  hint: { fontSize: 13, lineHeight: 18, marginTop: 4, marginBottom: 8 },
  // The box of a lifted badge is 8 wider than the words on both sides.
  scroll: { flexGrow: 0, marginHorizontal: -8 },
  inside: { paddingHorizontal: 8 },
  lane: { fontSize: 12, fontWeight: "600", paddingTop: 4, paddingBottom: 6 },
  list: { gap: GAP, paddingBottom: 8, marginHorizontal: -8 },
  slot: { height: ROW },
  // Plain rows: only the one in your hand is a box.
  row: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 7, borderRadius: 12, borderWidth: 1, borderColor: "transparent" },
  lineLabel: { fontSize: 12, fontWeight: "600" },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  art: { minWidth: 32, height: 32, alignItems: "center", justifyContent: "center", overflow: "visible" },
  label: { flex: 1, fontSize: 14, fontWeight: "500" },
  note: { paddingVertical: 28, textAlign: "center", fontSize: 14 },
  actions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8 },
  chip: { height: 32, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  chipText: { fontSize: 13, fontWeight: "600" },
  disabled: { opacity: 0.45 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4, marginBottom: 8, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  switchHint: { fontSize: 12, lineHeight: 16, marginTop: 2 },
});

export default BadgeOrderSheet;
