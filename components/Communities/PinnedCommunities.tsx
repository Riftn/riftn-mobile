import React, { useCallback, useEffect, useState } from "react";
import LoadErrorState from "../ui/LoadErrorState";
import { useSceneText } from "../../theme/sceneText";
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
    StyleSheet,
  Pressable,
  useWindowDimensions,
} from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { Image } from "expo-image";
import EntityCover from "../covers/EntityCover";
import { storageImageSource } from "../../libs/cdnImage";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";
import type { Community } from "../../types/community";
import {
  getPinnedCommunities,
  getUserCommunities,
  pinCommunity,
  showPinFirst,
  unpinCommunity,
} from "../../services/communities.service";
import { useUser } from "../../context/AuthContext";
import { ProfilePins } from "../Profile/MediaProfileSummary";
import ProfilePane from "../Profile/ProfilePane";
import { ScreenNames } from "../../navigation/ScreenNames";
import { memberCountLabel } from "../../libs/member-count";
import { toastError, toastSuccess } from "../../libs/toast";
import { ButtonLoader } from "../DeHubLoader";
import { useAppTheme } from "../../context/ThemeContext";
import { minimalRow } from "../../theme/minimal";
import { PinnedCommunityDissolve, PinnedCommunityStrip } from "./PinnedCommunityStage";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { DrawerSurface, SheetGlassFill } from "../ui/SheetGlass";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import useCinematicPhone from "../../hooks/useCinematicPhone";
import CommunityDescription from "./CommunityDescription";
import { LATE_ROW_HOLD_MS, useRouteBusy } from "../../context/RouteBusyContext";
import LateArrival from "../common/LateArrival";
import { ShareLinks } from "../../navigation/linking.config";
import { holdPage } from "../../libs/item-menu";
import { useOnOpen } from "../../hooks/useOnOpen";
import SheetModal from "../ui/SheetModal";

const MAX_PINS = 3;

interface Props {
  walletAddress: string;
  isOwnProfile: boolean;
  /**
   * Called before navigating away. The profile sheet is a native Modal above
   * the whole navigator, so without closing it first the community screen
   * opens underneath the still-presented sheet.
   */
  onNavigate?: () => void;
  /** Share the loaded pin with the header without a second request. */
  renderHeader?: (featuredCommunity: Community | null) => React.ReactNode;
}

/** Last pins seen per wallet, so reopening a profile does not wait on them. */
const pinsCache = new Map<string, (Community & { pinId: string })[]>();

async function fetchPins(walletAddress: string) {
  const rows = await getPinnedCommunities(walletAddress);
  const next = rows
    .map((p) => {
      const c = p.communities;
      if (!c?.id) return null;
      return { ...c, pinId: p.id };
    })
    .filter(Boolean) as (Community & { pinId: string })[];
  pinsCache.set(walletAddress, next);
  if (pinsCache.size > 50) pinsCache.delete(pinsCache.keys().next().value!);
  return next;
}

/**
 * Your own pins, fetched once the app has settled, so your profile opens with
 * them in place. Otherwise the "Pin community" row arrived after the page
 * and pushed everything under it down.
 */
export function warmPinnedCommunities(walletAddress: string) {
  if (!walletAddress || pinsCache.has(walletAddress)) return;
  fetchPins(walletAddress).catch(() => {});
}

const PinnedCommunities: React.FC<Props> = ({ walletAddress, isOwnProfile, onNavigate, renderHeader }) => {
  const { t } = useTranslation();
  const onScene = useSceneText();
  const { isMinimal, isLight, theme } = useAppTheme();
  const media = !!renderHeader && (theme === "scroller" || theme === "immersive");
  // Pin banners fill the full-width row behind the text.
  const { width: rowWidth } = useWindowDimensions();
  const navigation = useNavigation<any>();
  const currentUser = useUser() as any;
  const ownWallet = currentUser?.address || currentUser?.walletAddress || "";
  const [pinned, setPinned] = useState<(Community & { pinId: string })[]>(() => pinsCache.get(walletAddress) ?? []);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const cinematicPhone = useCinematicPhone();
  // A profile opened before paints its pins at once and refreshes quietly.
  const [loading, setLoading] = useState(() => !pinsCache.has(walletAddress));
  // The pins sit above the tabs: a profile opened as a page keeps its opening
  // placeholder until they are in, so the row never arrives after the page.
  useRouteBusy(loading, LATE_ROW_HOLD_MS);
  // Slower than that, it opens gently instead of knocking the tabs down.
  const [late] = useState(loading);

  const loadPins = useCallback(async () => {
    if (!walletAddress) {
      setPinned([]);
      setLoading(false);
      return;
    }
    try {
      setPinned(await fetchPins(walletAddress));
    } catch {
      if (!pinsCache.has(walletAddress)) setPinned([]);
    } finally {
      setLoading(false);
    }
  }, [walletAddress]);

  useEffect(() => {
    loadPins();
  }, [loadPins]);

  const openCommunity = useCallback(
    (slug: string) => {
      onNavigate?.();
      navigation.navigate(ScreenNames.CommunityDetail, { slug });
    },
    [navigation, onNavigate],
  );

  // The owner's top pin wears the header when it has art; without art it
  // leads the list as a card, so the chosen order always holds.
  const featured = !media && renderHeader && pinned[0]?.banner_url ? pinned[0] : null;
  const remaining = pinned.filter((community) => community.id !== featured?.id);
  // One pin shows; the rest wait behind More instead of stacking.
  const shown = media || featured ? null : remaining[0] ?? null;
  const more = shown ? remaining.slice(1) : remaining;
  // The header (avatar, name, cover) sits in the same slot whether or not the
  // pins have arrived, so it is kept instead of being torn down and built
  // again (avatar and cover went blank for ~0.9s after the page showed).
  // Light themes: the whole header sits on one dark stage, so the art can fade
  // into it. A dark base on the details alone covered the art rising behind
  // the community row, which then started at a hard edge.
  const darkStage = !!featured && isLight;
  const rounded = !!featured && !isMinimal && !cinematicPhone;
  // Never collapsed: Android leaves out a view that only groups, and when the
  // pins gave this one its corners it came back and re-hung the photo and the
  // cover inside it, which went blank for a moment.
  const head = (
    <View collapsable={false} className={rounded ? (darkStage ? "rounded-xl overflow-hidden" : "rounded-b-xl overflow-hidden") : undefined}>
      {darkStage ? (
        <KeepDarkScope>
          <View pointerEvents="none" style={[StyleSheet.absoluteFillObject, styles.darkStage]} />
        </KeepDarkScope>
      ) : null}
      {featured ? <PinnedCommunityDissolve community={featured} /> : null}
      {renderHeader?.(featured)}
      {featured ? (
        <LateArrival late={late}>
          <PinnedCommunityStrip
            community={featured}
            onOpen={() => openCommunity(featured.slug)}
            onManagePins={isOwnProfile ? () => setPickerOpen(true) : undefined}
            onMore={more.length > 0 ? () => setMoreOpen(true) : undefined}
          />
        </LateArrival>
      ) : null}
    </View>
  );
  // Your own profile shows its "Pin community" row from the first frame: it
  // used to arrive with the pins and push the tabs down.
  if (!isOwnProfile && (loading || pinned.length === 0)) return renderHeader && !media ? <ProfilePane>{head}</ProfilePane> : <>{head}</>;

  const moveFirst = async (community: Community) => {
    setMoreOpen(false);
    try {
      await showPinFirst(ownWallet, community.id, pinned.map((p) => p.id));
      loadPins();
    } catch {
      toastError(t("communities.pinUpdateFailed"));
    }
  };

  const pinCard = (community: Community & { pinId: string }, action?: { label: string; onPress: () => void }) => (
    <TouchableOpacity
      key={community.pinId}
      className="dark-surface"
      style={[styles.pinCard, isMinimal && minimalRow]}
      activeOpacity={0.8}
      onPress={() => { setMoreOpen(false); openCommunity(community.slug); }}
      onLongPress={() => holdPage({ title: community.name, sub: community.description, image: community.avatar_url, url: ShareLinks.community(community.slug), open: () => { setMoreOpen(false); openCommunity(community.slug); } })}
    >
      {community.banner_url ? (
        <Image source={storageImageSource(community.banner_url, rowWidth)} style={styles.pinBanner} contentFit="cover" />
      ) : (
        <EntityCover kind="community" source={{ id: community.id, title: community.name }} variant="scene" style={styles.pinBanner} />
      )}
      <View style={styles.pinScrim} />
      <View style={styles.pinAvatar}>
        {community.avatar_url ? (
          <Image source={storageImageSource(community.avatar_url, 48)} style={styles.pinAvatarImg} contentFit="cover" />
        ) : (
          <Icon name="Users" size={20} color="#808089" />
        )}
      </View>
      <View style={styles.pinBody}>
        <Text style={styles.pinName} numberOfLines={1}>
          {community.name}
        </Text>
        {!!community.description && (
          <CommunityDescription text={community.description} style={styles.pinDesc} singleLine />
        )}
        <Text style={styles.pinMembers}>
          {memberCountLabel(t, community.member_count)}
        </Text>
      </View>
      {isOwnProfile && (
        <TouchableOpacity
          style={[styles.pinManage, action && styles.pinManageInline]}
          onPress={(e) => {
            e.stopPropagation?.();
            setMoreOpen(false);
            setPickerOpen(true);
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("communities.pinToProfile")}
        >
          <Icon name="Pin" size={14} color="#a1a1aa" />
        </TouchableOpacity>
      )}
      {action && (
        <TouchableOpacity style={styles.pinMore} onPress={action.onPress} hitSlop={6} accessibilityRole="button">
          <Text style={styles.pinMoreText}>{action.label}</Text>
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );

  const controls = (
    <View style={[styles.wrap, isMinimal && styles.minimalWrap, renderHeader && !media && styles.inset, featured && styles.emptyWrap]}>
      {media && pinned.length > 0 && (
        <TouchableOpacity onPress={() => setMoreOpen(true)} accessibilityRole="button"
          style={{ minHeight: 36, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
          <Icon name="Users" size={16} color="#aaa" />
          <Text style={styles.addPinText} numberOfLines={1}>{t("nav.communities")} · {pinned.length}</Text>
        </TouchableOpacity>
      )}
      {shown && pinCard(shown, more.length > 0 ? { label: t("communities.pinnedMore"), onPress: () => setMoreOpen(true) } : undefined)}
      <PinnedMoreSheet visible={moreOpen} onClose={() => setMoreOpen(false)}>
        {more.map((community) => pinCard(community, isOwnProfile ? { label: t("communities.showFirst"), onPress: () => moveFirst(community) } : undefined))}
      </PinnedMoreSheet>
      {isOwnProfile && !featured && pinned.length < MAX_PINS && (
        <TouchableOpacity style={[styles.addPin, isMinimal && { marginTop: 8 }]} onPress={() => setPickerOpen(true)} activeOpacity={0.7}>
          <Icon name="Plus" size={14} color="#808089" />
          <Text style={[styles.addPinText, onScene]}>{t("communities.pinCommunity")}</Text>
        </TouchableOpacity>
      )}
      <PinPickerModal
        visible={pickerOpen}
        onClose={() => {
          setPickerOpen(false);
          loadPins();
        }}
        walletAddress={ownWallet}
        pinnedIds={new Set(pinned.map((p) => p.id))}
        nextOrder={pinned.length}
      />
    </View>
  );
  if (media) return <ProfilePins.Provider value={controls}>{head}</ProfilePins.Provider>;
  const rows = isOwnProfile ? controls : <LateArrival late={late}>{controls}</LateArrival>;
  return renderHeader ? <ProfilePane>{head}{rows}</ProfilePane> : <>{head}{rows}</>;
};

/** The rest of a profile's pins, in the same glass sheet as the app's other drawers. */
function PinnedMoreSheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const backdrop = useSheetBackdrop(visible);
  return (
    <SheetModal visible={visible} onRequestClose={onClose} backdrop={<SheetBackdrop backdrop={backdrop} />}>
      <View style={styles.moreRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.moreSheet, { paddingBottom: Math.max(24, insets.bottom + 16) }]}>
          <SheetGlassFill backdropBlurred={backdrop.blurred} style={StyleSheet.absoluteFill} />
          <Text style={styles.modalTitle}>{t("comments.pinnedBadge")}</Text>
          <View style={styles.moreList}>{children}</View>
        </View>
      </View>
    </SheetModal>
  );
}

function PinPickerModal({
  visible,
  onClose,
  walletAddress,
  pinnedIds,
  nextOrder,
}: {
  visible: boolean;
  onClose: () => void;
  walletAddress: string;
  pinnedIds: Set<string>;
  nextOrder: number;
  onUpdated?: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useOnOpen(visible && !!walletAddress, () => { setLoading(true); setFailed(false); });
  useEffect(() => {
    if (!visible || !walletAddress) return;
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    getUserCommunities(walletAddress)
      .then((rows) => {
        if (cancelled) return;
        setCommunities(rows.map((r) => r.communities).filter((c) => c?.id));
      })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, walletAddress, tries]);

  const togglePin = async (community: Community) => {
    if (!walletAddress || busyId) return;
    setBusyId(community.id);
    try {
      if (pinnedIds.has(community.id)) {
        await unpinCommunity(walletAddress, community.id);
        toastSuccess(t("communities.unpin"));
      } else if (pinnedIds.size >= MAX_PINS) {
        toastError(t("communities.maxPins"));
      } else {
        await pinCommunity(walletAddress, community.id, nextOrder);
        toastSuccess(t("communities.pin"));
      }
      onClose();
    } catch {
      toastError(t("communities.pinUpdateFailed"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SheetModal visible={visible} onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        {/* Edge-to-edge Modal: the last row has to clear the nav bar itself. */}
        <Pressable
          style={[styles.modalSheet, { paddingBottom: Math.max(32, insets.bottom + 16) }]}
          onPress={(e) => e.stopPropagation()}
        >
          <DrawerSurface />
          <Text style={styles.modalTitle}>{t("communities.pinToProfile")}</Text>
          {loading ? (
            <PageContentSkeleton section count={4} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
          ) : failed ? (
            <LoadErrorState compact onRetry={() => setTries((n) => n + 1)} />
          ) : communities.length === 0 ? (
            <Text style={styles.modalEmpty}>{t("communities.noCommunities")}</Text>
          ) : (
            <FlatList
              data={communities}
              keyExtractor={(item) => item.id}
              style={{ maxHeight: 360 }}
              renderItem={({ item }) => {
                const isPinned = pinnedIds.has(item.id);
                const canAdd = isPinned || pinnedIds.size < MAX_PINS;
                return (
                  <TouchableOpacity
                    style={styles.pickerRow}
                    disabled={!canAdd || busyId === item.id}
                    onPress={() => togglePin(item)}
                  >
                    <View style={styles.pickerAvatar}>
                      {item.avatar_url ? (
                        <Image source={storageImageSource(item.avatar_url, 36)} style={styles.pickerAvatarImg} contentFit="cover" />
                      ) : (
                        <Icon name="Users" size={16} color="#808089" />
                      )}
                    </View>
                    <Text style={styles.pickerName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {busyId === item.id ? (
                      /* Pinning is a write plus a refetch — the row that was
                         tapped carries the mark so the press is not lost. */
                      <ButtonLoader size={18} />
                    ) : isPinned ? (
                      <Icon name="X" size={18} color="#F4F4F5" />
                    ) : canAdd ? (
                      <Icon name="Plus" size={18} color="#808089" />
                    ) : null}
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </Pressable>
      </Pressable>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  darkStage: { backgroundColor: "#0b0b0d" },
  wrap: { marginTop: 12, gap: 8 },
  inset: { marginHorizontal: 12 },
  emptyWrap: { marginTop: 0 },
  // Minimal: pins stack as hairline-separated rows, so no gap between them.
  minimalWrap: { gap: 0 },
  pinCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
    position: "relative",
  },
  pinBanner: { ...StyleSheet.absoluteFillObject, opacity: 0.35 },
  pinScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.45)" },
  pinAvatar: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    zIndex: 1,
  },
  pinAvatarImg: { width: "100%", height: "100%" },
  pinBody: { flex: 1, zIndex: 1 },
  pinName: { color: "#fff", fontSize: 14, fontWeight: "600" },
  pinDesc: { color: "#a1a1aa", fontSize: 12, marginTop: 2 },
  pinMembers: { color: "#A1A1AA", fontSize: 12, marginTop: 4 },
  pinManage: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  pinManageInline: { position: "relative", top: 0, right: 0 },
  pinMore: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(255,255,255,0.1)",
    zIndex: 2,
  },
  pinMoreText: { fontSize: 13, fontWeight: "500", color: "#fff" },
  moreRoot: { flex: 1, justifyContent: "flex-end" },
  moreSheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
    padding: 20,
    maxHeight: "70%",
  },
  moreList: { gap: 8 },
  addPin: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderStyle: "dashed",
  },
  addPinText: { color: "#A1A1AA", fontSize: 12 },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalSheet: {
    overflow: "hidden",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 32,
    maxHeight: "70%",
  },
  modalTitle: { color: "#fff", fontSize: 16, fontWeight: "600", marginBottom: 12 },
  modalEmpty: { color: "#808089", textAlign: "center", paddingVertical: 24, fontSize: 14 },
  pickerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
  },
  pickerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  pickerAvatarImg: { width: "100%", height: "100%" },
  pickerName: { flex: 1, color: "#fff", fontSize: 14 },
});

export default PinnedCommunities;
