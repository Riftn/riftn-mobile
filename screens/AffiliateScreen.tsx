import SkeletonBlock from '../components/Feed/SkeletonBlock';
import { useTranslation as _useCopy } from 'react-i18next';
import { useSurfaceDraft, draftIdentity } from '../hooks/useSurfaceDraft';
/**
 * AffiliateScreen
 * ===============
 * Native port of the web AffiliatePage (/affiliate). Reads the same Supabase
 * tables through libs/affiliate (`loadAffiliateStats`), so the numbers here and
 * on the web are the same rows with the same tier maths.
 *
 * Parity notes vs web:
 *  - Preview and save the same public PNG as the web invite page.
 *  - Referral rows open the user profile bottom sheet instead of routing to
 *    /:username, which is how every other list in the app opens a profile.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  TextInput,
  KeyboardAvoidingView,
  AppState,
} from "react-native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import AffiliateGuideCard from "../components/Affiliate/AffiliateGuideCard";
import InviteCodeClaimCard from "../components/Affiliate/InviteCodeClaimCard";
import { useFocusEffect, useRoute } from "@react-navigation/native";
import { PageEmpty, PageSection, PageTabs } from "../components/page/PageKit";
import PodcasterKitRow from "../components/Affiliate/PodcasterKitRow";
import BulkInviteCard from "../components/Affiliate/BulkInviteCard";
import Avatar from "../components/common/Avatar";
import { useUser, useAuthState } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { useGateToHome } from "../hooks/useGateToHome";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { getAccountSummaries, type AccountSummary } from "../services/user.service";
import { getAvatarUrl, shareProfile } from "../libs/misc";
import { copyToClipboard } from "../libs/clipboard.utils";
import { buildReferralDeepLink, sanitizeDeepLinkPath } from "../libs/affiliate-deeplink";
import { track } from "../libs/analytics";
import { toastError, toastSuccess } from "../libs/toast";
import Svg, { Path } from "react-native-svg";
import qrcode from "qrcode-generator";
import { saveToLibrary } from "../libs/assistantMedia";
import { DEFAULT_PASS, PASS_KEY, PASS_STYLES, passStyle, withPass, type PassStyle } from "../libs/guestPass";
import { BACKGROUNDS, BACKGROUND_KEY, backgroundId, type Background } from "../libs/guestPass";
import { saveAccountPrefs } from "../libs/feed-interests";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { supabase } from "../services/supabase";
import { appLocale } from "../libs/date.util";
import {
  AFFILIATE_L1_COMMISSION_PCT,
  AFFILIATE_L2_COMMISSION_PCT,
  buildInviteLink,
  buildInviteMessage,
  getAffiliateShareImageUrl,
  inviteProfileTag,
  type InviteLayout,
  loadAffiliateStats,
  saveAffiliateLanding,
  DEFAULT_AFFILIATE_LANDING,
  AFFILIATE_CTA_PRESETS,
  MAX_AFFILIATE_LANDING_CTAS,
  isSafeLandingDestination,
  type AffiliateLandingCustomization,
  type AffiliateLandingCta,
  type AffiliateStats,
  type AffiliateReferralEntry,
  joinedPercent,
} from "../libs/affiliate";
import { formatAffiliateViews, formatCount } from "../libs/format-count";
import { useFlatStyles } from "../components/page/openPage";
import { minimalRow } from "../theme/minimal";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { personName, someone } from "../libs/person-name";
import { holdPerson } from "../libs/item-menu";

const AFFILIATES_PAGE_SIZE = 12;

function formatMoney(cents: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat(appLocale(), { style: "currency", currency }).format(cents / 100);
  } catch {
    return `$${(cents / 100).toFixed(2)}`;
  }
}

const truncateAddress = (address: string) =>
  address.length <= 10 ? address : `${address.slice(0, 6)}…${address.slice(-4)}`;

function formatReferralDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return d.toLocaleDateString(appLocale(), { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return null;
  }
}

function InviteQr({ code, design, background }: { code: string; design: PassStyle; background: Background }) {
  const qr = useMemo(() => {
    const symbols = qrcode(0, "M");
    symbols.addData(withPass(`https://riftn.com/r/${code}`, design, background));
    symbols.make();
    const size = symbols.getModuleCount();
    let path = "";
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (symbols.isDark(y, x)) path += `M${x + 4},${y + 4}h1v1h-1z`;
      }
    }
    return { path, size: size + 8 };
  }, [code, design, background]);
  return (
    <View style={styles.qr}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${qr.size} ${qr.size}`}>
        <Path d={qr.path} fill="#100f10" />
      </Svg>
    </View>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────────

/**
 * Counters stay short (1K). When the short form hides the real figure, a tap
 * on it shows the exact number, and the detail line under it carries it.
 */
const StatCard: React.FC<{
  icon: React.ComponentProps<typeof Icon>["name"];
  label: string;
  value: string | null;
  hint?: string;
  exact?: number | null;
  wrapCount?: boolean;
}> = ({ icon, label, value, hint, exact, wrapCount }) => {
  const { row } = useFlatStyles();
  const [showExact, setShowExact] = useState(false);
  const exactText = exact == null ? null : new Intl.NumberFormat().format(exact); // exact-number
  const shortened = !!exactText && value !== null && value !== exactText;
  const detail = shortened ? [exactText, hint].filter(Boolean).join(" · ") : hint;
  return (
    <View style={[styles.statCard, row]}>
      <View style={styles.statHead}>
        <Icon name={icon} size={13} color="#A1A1AA" />
        <Text style={styles.statLabel}>{label}</Text>
      </View>
      {value === null ? (
        <SkeletonBlock style={styles.statSkeleton} />
      ) : shortened ? (
        <Pressable
          onPress={() => setShowExact((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${exactText}`}
          accessibilityState={{ selected: showExact }}
          hitSlop={8}
          style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1, alignSelf: "flex-start" })}
        >
          <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {showExact ? exactText : value}
          </Text>
        </Pressable>
      ) : (
        <Text style={styles.statValue} numberOfLines={wrapCount ? undefined : 1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {value}
        </Text>
      )}
      {detail ? <Text style={styles.statHint}>{detail}</Text> : null}
    </View>
  );
};

const Step: React.FC<{ n: number; title: string; body: string }> = ({ n, title, body }) => (
  <View style={styles.step}>
    <View style={styles.stepNum}>
      <Text style={styles.stepNumText}>{n}</Text>
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.stepTitle}>{title}</Text>
      <Text style={styles.stepBody}>{body}</Text>
    </View>
  </View>
);

/**
 * One referred account. Resolves its own profile so the list paints instantly
 * from addresses and enriches with names/avatars as they load — react-query
 * dedupes across rows and caches between visits.
 */
const AffiliateRow: React.FC<{ entry: AffiliateReferralEntry; profile?: AccountSummary }> = ({ entry, profile }) => {
  const { showUserProfile } = useUserProfileSheet();
  const { t } = useTranslation();
  const { row } = useFlatStyles();

  const username = profile?.username || null;
  const name = personName({ displayName: profile?.displayName, username });
  const joined = formatReferralDate(entry.createdAt);

  return (
    <Pressable
      style={[styles.row, row && styles.minimalListRow]}
      onPress={() => showUserProfile(username || entry.address, { source: "affiliate" })}
      onLongPress={() => holdPerson({ ...profile, address: entry.address }, () => showUserProfile(username || entry.address, { source: "affiliate" }))}
    >
      <Avatar
        uri={getAvatarUrl(profile?.avatarImageUrl)}
        size={40}
        name={name}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.rowName} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {username ? `@${username}` : ''}
          {joined ? t("affiliate.joinedOn", { date: joined }) : ""}
          {entry.subId ? ` · sub=${entry.subId}` : ''}
        </Text>
      </View>
      <Icon name="ChevronRight" size={16} color="#52525B" />
    </Pressable>
  );
};

// ── Screen ──────────────────────────────────────────────────────────────────

export default function AffiliateScreen() {
  const user = useUser();
  const wallet = user?.walletAddress || user?.address || null;
  return <WalletAffiliateScreen key={wallet?.toLowerCase()} wallet={wallet} />;
}

function WalletAffiliateScreen({ wallet }: { wallet: string | null }) {
  const requestId = useRef(0);
  const { t: _copy } = _useCopy();
  const guideRequested = (useRoute().params as { guide?: boolean } | undefined)?.guide === true;
  const insets = useSafeAreaInsets();
  // The KeyboardAvoidingView is the outermost element, so only the device
  // inset sits above it; the header is inside and already in its layout.
  const keyboardOffset = useKeyboardOffset();
  const { t, i18n } = useTranslation();
  const user = useUser() as any;
  const { isSignedIn, needsUsername } = useAuthState();
  useGateToHome(isSignedIn && !needsUsername);

  const displayName: string | null = user?.displayName || user?.username || null;

  const [stats, setStats] = useState<AffiliateStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<"direct" | "secondary">("direct");
  const [visible, setVisible] = useState(AFFILIATES_PAGE_SIZE);
  const scrollRef = useRef<ScrollView>(null);
  const editorY = useRef(0);
  const [format, setFormat] = useState<InviteLayout>("wide");
  const [design, setDesign] = useState<PassStyle>(DEFAULT_PASS);
  const [background, setBackground] = useState<Background>("cover");
  const [showArt, setShowArt] = useState(true);
  const edits = useRef({ [PASS_KEY]: 0, [BACKGROUND_KEY]: 0 });
  useEffect(() => {
    if (!wallet) return;
    const address = wallet.toLowerCase();
    let active = true;
    const restore = async () => {
      const { data, error } = await withWalletHeader(
        supabase.from("user_display_preferences").select("preferences").eq("wallet_address", address).maybeSingle(),
        address,
      );
      if (!active || error) return;
      const prefs = (data as { preferences?: Record<string, unknown> } | null)?.preferences;
      if (!edits.current[PASS_KEY]) setDesign(passStyle(prefs?.[PASS_KEY]));
      if (!edits.current[BACKGROUND_KEY]) setBackground(backgroundId(prefs?.[BACKGROUND_KEY]));
    };
    void restore().catch(() => undefined);
    return () => { active = false; };
  }, [wallet]);
  const choosePass = (key: typeof PASS_KEY | typeof BACKGROUND_KEY, value: PassStyle | Background) => {
    setShowQr(false);
    setShowPreview(false);
    if (key === PASS_KEY) setDesign(passStyle(value));
    else setBackground(backgroundId(value));
    const edit = ++edits.current[key];
    if (wallet) void saveAccountPrefs(wallet, { [key]: value }).catch(() => {
      if (edits.current[key] === edit) toastError(t("affiliate.pageSaveFailed"));
    });
  };
  const [showQr, setShowQr] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showEarnings, setShowEarnings] = useState(false);
  const [imgVersion, setImgVersion] = useState("1");
  const [loadedImage, setLoadedImage] = useState("");
  const [failedImage, setFailedImage] = useState("");
  const [savingImage, setSavingImage] = useState(false);
  const [landing, setLanding] = useSurfaceDraft<AffiliateLandingCustomization>("screens/AffiliateScreen.tsx:landing", DEFAULT_AFFILIATE_LANDING);
  const [savingLanding, setSavingLanding] = useState(false);
  // Bumped on focus and pull-to-refresh so the email invites list reloads too.
  const [inviteFocus, setInviteFocus] = useState(0);

  const statsRef = useRef(stats);
  useEffect(() => {
    statsRef.current = stats;
  }, [stats]);

  const load = useCallback(
    async (opts?: { refreshImage?: boolean }) => {
      if (!wallet) {
        setLoading(false);
        return;
      }
      const request = ++requestId.current;
      if (!statsRef.current) setLoading(true);
      try {
        const fallbackName = someone();
        const s = await loadAffiliateStats(wallet, displayName ?? fallbackName);
        if (request !== requestId.current) return;
        setStats(s);
        setLanding.initialize(s.landing);
        if (opts?.refreshImage && s.code) {
          setImgVersion(String(Date.now()));
        }
      } catch (e) {
        if (request !== requestId.current) return;
        toastError(t("affiliate.loadFailed", "Could not load affiliate stats"));
      } finally {
        if (request === requestId.current) setLoading(false);
      }
    },
    [wallet, displayName, t, setLanding],
  );

  useFocusEffect(useCallback(() => {
    void load();
    setInviteFocus((n) => n + 1);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void load();
    });
    return () => {
      requestId.current++;
      subscription.remove();
    };
  }, [load]));

  useEffect(() => {
    setVisible(AFFILIATES_PAGE_SIZE);
  }, [tab]);

  const inviteName = displayName || stats?.shareName;
  const inviteLink = stats?.code ? withPass(buildInviteLink(stats.code, inviteName, user), design, background) : "";
  const revision = inviteProfileTag(inviteName, user) + "-" + imgVersion;
  const imageUrl = stats?.code ? withPass(getAffiliateShareImageUrl(stats.code, format, revision), design, background) : "";
  const imgFailed = !!imageUrl && failedImage === imageUrl;
  const imgLoaded = imgFailed || (!!imageUrl && loadedImage === imageUrl);
  const formats = [
    ["wide", _copy("copy.147170e793c6", { defaultValue: "Wide" })],
    ["square", _copy("copy.c11092bc0861", { defaultValue: "Square" })],
    ["story", _copy("copy.e9e509dcd358", { defaultValue: "Story" })],
  ] as const;
  const savePass = async () => {
    if (!imageUrl || !imgLoaded || imgFailed || savingImage) return;
    setSavingImage(true);
    try { await saveToLibrary(imageUrl, "image"); }
    finally { setSavingImage(false); }
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setInviteFocus((n) => n + 1);
    void load({ refreshImage: true }).finally(() => setRefreshing(false));
  }, [load]);

  const onCopy = useCallback(() => {
    if (!inviteLink) return;
    copyToClipboard(inviteLink);
    track("invite_link_copied", { source: "affiliate_screen" });
    toastSuccess(t("affiliate.linkCopied", "Invite link copied"));
  }, [inviteLink, t]);

  const onShare = useCallback(() => {
    if (!stats?.code || !inviteLink) return;
    void shareProfile(inviteLink, buildInviteMessage(stats.code, inviteLink, stats.landing?.message), "invite");
  }, [stats?.code, stats?.landing?.message, inviteLink]);

  const landingCtas = landing.ctas ?? [];
  const updateCta = (index: number, patch: Partial<AffiliateLandingCta>) =>
    setLanding((v) => ({ ...v, ctas: (v.ctas ?? []).map((c, i) => (i === index ? { ...c, ...patch } : c)) }));
  const addCta = (cta: AffiliateLandingCta) =>
    setLanding((v) => ((v.ctas ?? []).length >= MAX_AFFILIATE_LANDING_CTAS ? v : { ...v, ctas: [...(v.ctas ?? []), cta] }));
  const removeCta = (index: number) =>
    setLanding((v) => ({ ...v, ctas: (v.ctas ?? []).filter((_, i) => i !== index) }));

  const onSaveLanding = useCallback(async () => {
    if (!wallet || !stats?.code) return;
    setSavingLanding(true);
    try {
      await saveAffiliateLanding(wallet, stats.code, landing);
      setLanding.complete(landing, landing);
      setStats((current) => current ? { ...current, landing } : current);
      toastSuccess(t("affiliate.pagePublished"));
    } catch (error) {
      toastError(error instanceof Error ? error.message : t("affiliate.pageSaveFailed"));
    } finally {
      setSavingLanding(false);
    }
  }, [wallet, stats?.code, landing, setLanding, t]);

  const l1List = stats?.l1List ?? [];
  const l2List = stats?.l2List ?? [];
  const list = tab === "direct" ? l1List : l2List;
  const activeCount = tab === "direct" ? stats?.referrals ?? 0 : stats?.l2Referrals ?? 0;
  // A positive count with no rows means the list is still hydrating — show a
  // spinner rather than an "empty" state that would read as wrong.
  const hydrating = list.length === 0 && (loading || activeCount > 0);
  const hasSecondary = l2List.length > 0 || (stats?.l2Referrals ?? 0) > 0;
  const shown = list.slice(0, visible);
  const { data: shownProfiles = [] } = useQuery({
    queryKey: ["affiliate-profiles", shown.map((entry) => entry.address.toLowerCase()).join(",")],
    queryFn: () => getAccountSummaries(shown.map((entry) => entry.address)),
    enabled: shown.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const profileByAddress = useMemo(
    () => new Map(shownProfiles.map((profile) => [profile.address.toLowerCase(), profile] as const)),
    [shownProfiles],
  );

  // No stats once loading has finished means the load failed: show a dash
  // rather than a 0 that reads as a real number.
  const statValue = (read: (s: AffiliateStats) => string): string | null =>
    loading ? null : stats ? read(stats) : "—";
  const statsMissing = !loading && !stats;

  const bgName = (id: Background) => t(`guestPass.bg.${id}`, { defaultValue: BACKGROUNDS.find(item => item.id === id)?.name });
  const styleName = (id: PassStyle) => t(`guestPass.style.${id}`, { defaultValue: PASS_STYLES.find(item => item.id === id)?.name });
  const landingPreview = (
    <View className="dark-surface" style={styles.preview}>
      <Text style={styles.previewLabel}>{t("affiliate.livePreview")}</Text>
      {stats?.code && (
        <Image key={stats.code} source={{ uri: withPass(getAffiliateShareImageUrl(stats.code, "welcome", revision), design, background) }}
          style={styles.welcomeImage} contentFit="contain" cachePolicy="none" />
      )}
      <Text style={styles.previewHeadline}>{landing.headline || DEFAULT_AFFILIATE_LANDING.headline}</Text>
      <Text style={styles.previewMessage}>{landing.message || DEFAULT_AFFILIATE_LANDING.message}</Text>
      {landingCtas.length > 0 && (
        <View style={styles.ctaChips}>
          {landingCtas.map((c, i) => (
            <View key={i} style={styles.ctaChip}><Text style={styles.ctaChipText}>{c.label || "…"}</Text></View>
          ))}
        </View>
      )}
      <View style={styles.previewButton}><Text style={styles.previewButtonText}>{landing.ctaLabel || DEFAULT_AFFILIATE_LANDING.ctaLabel}</Text></View>
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
      <ScreenHeader
        title={t("nav.affiliate", "Affiliate")}
        subtitle={t("affiliate.subtitle", "Earn from everyone you invite — forever")}
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: insets.bottom + 32, paddingTop: 4 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <DeHubRefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#ffffff" />
        }
      >
        <PageSection
          title={t("affiliate.yourLink", "Your invite link")}
          action={stats?.code ? (
            <View style={styles.headerActions}>
              <Pressable accessibilityRole="button" style={styles.smallAction}
                onPress={() => scrollRef.current?.scrollTo({ y: editorY.current, animated: true })}>
                <Text style={styles.secondaryBtnText}>{t("common.edit")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showPreview }}
                style={styles.smallAction} onPress={() => setShowPreview((value) => !value)}>
                <Text style={styles.secondaryBtnText}>{showPreview ? t("common.close") : t("liveStudio.preview")}</Text>
              </Pressable>
            </View>
          ) : null}
        >
          {showPreview && stats?.code ? landingPreview : (
            <View style={[styles.shareImageWrap, format === "square" && styles.square, format === "story" && styles.story, showQr && styles.expandedQr]}>
              {stats?.code && !imgFailed ? (
                <Image key={imageUrl} source={{ uri: imageUrl }} style={StyleSheet.absoluteFill}
                  contentFit="contain" cachePolicy="none" transition={150}
                  onLoad={() => setLoadedImage(imageUrl)} onError={() => setFailedImage(imageUrl)} />
              ) : null}
              {(loading || (!!stats?.code && !imgLoaded)) && (
                <View style={styles.shareImagePlaceholder}>
                  <ActivityIndicator color="#FFFFFF" />
                </View>
              )}
              {!loading && !stats?.code && (
                <Pressable
                  style={styles.shareImagePlaceholder}
                  onPress={onRefresh}
                  disabled={refreshing}
                  accessibilityRole="button"
                >
                  <Text style={[styles.cardSub, styles.shareImageMessage]}>{t("affiliate.noCode")}</Text>
                </Pressable>
              )}
              {imgFailed && (
                <Pressable accessibilityRole="button" style={styles.shareImagePlaceholder} onPress={onRefresh} disabled={refreshing}>
                  <Text style={styles.secondaryBtnText}>{t("common.retry")}</Text>
                </Pressable>
              )}
              {stats?.code && (!imgFailed || showQr) ? (
                <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowQr((value) => !value)}
                  accessibilityRole="button" accessibilityLabel={showQr ? t("common.close") : t("twoFactor.showQr")}>
                  {showQr && <InviteQr code={stats.code} design={design} background={background} />}
                </Pressable>
              ) : null}
            </View>
          )}
          {loading ? (
            <SkeletonBlock style={styles.linkSkeleton} />
          ) : stats?.code ? (
            <>
              <View style={styles.formatRow}>
                {[true, false].map(art => (
                  <Pressable key={String(art)} accessibilityRole="button" accessibilityState={{ selected: showArt === art }}
                    onPress={() => setShowArt(art)} style={[styles.passTab, showArt === art && styles.activeFormat]}>
                    <Text style={styles.secondaryBtnText}>{art ? t("stories.backdrop") : t("poster.style")}</Text>
                    <Text style={styles.passLabel}>{art ? bgName(background) : styleName(design)}</Text>
                  </Pressable>
                ))}
              </View>
              <ScrollView key={String(showArt)} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.passChoices}>
                {showArt ? BACKGROUNDS.map(({ id, icon }) => (
                  <Pressable key={id} accessibilityRole="button" accessibilityLabel={bgName(id)}
                    accessibilityState={{ selected: background === id }} onPress={() => choosePass(BACKGROUND_KEY, id)}
                    style={[styles.passOption, background === id && styles.chosenPass]}>
                    <View style={styles.passArt}>
                      <Svg width={32} height={32} viewBox="0 0 32 32">
                        <Path d={icon} stroke="#fff" strokeWidth={1.5} fill="none" />
                      </Svg>
                    </View>
                    <Text style={styles.passLabel}>{background === id ? "✓ " : ""}{bgName(id)}</Text>
                  </Pressable>
                )) : PASS_STYLES.map(({ id, motif, dark }) => (
                  <Pressable key={id} accessibilityRole="button" accessibilityLabel={styleName(id)}
                    accessibilityState={{ selected: design === id }} onPress={() => choosePass(PASS_KEY, id)}
                    style={[styles.passOption, design === id && styles.chosenPass]}>
                    <View style={[styles.passArt, { backgroundColor: dark ? "#000" : "#e5e5e5" }]}>
                      <Svg width={80} height={32} viewBox="0 0 80 32">
                        <Path d={motif} stroke={dark ? "#fff" : "#000"} strokeWidth={1.25} fill="none" />
                      </Svg>
                    </View>
                    <Text style={styles.passLabel}>{design === id ? "✓ " : ""}{styleName(id)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <View style={styles.formatRow}>
                {formats.map(([value, label]) => (
                  <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: format === value && !showQr && !showPreview }}
                    onPress={() => { setShowQr(false); setShowPreview(false); setFormat(value); }}
                    style={[styles.smallAction, format === value && !showQr && !showPreview && styles.activeFormat]}>
                    <Text style={styles.secondaryBtnText}>{label}</Text>
                  </Pressable>
                ))}
                {!showPreview && !showQr && imgLoaded && !imgFailed && (
                  <Pressable accessibilityRole="button" style={styles.smallAction} onPress={() => void savePass()} disabled={savingImage}>
                    {savingImage ? <ActivityIndicator size="small" color="#FFFFFF" /> : (
                      <Text style={styles.secondaryBtnText}>{_copy("copy.58e909c0f4cc", { defaultValue: "Save image" })}</Text>
                    )}
                  </Pressable>
                )}
              </View>
              <Pressable onPress={onCopy} accessibilityRole="button" accessibilityLabel={inviteLink} accessibilityHint={t("affiliate.copyHint")}>
                <Text style={styles.shortLink} numberOfLines={1} adjustsFontSizeToFit>riftn.com/r/{stats.code}</Text>
              </Pressable>
              <View style={styles.linkActions}>
                <Pressable style={styles.secondaryBtn} onPress={onCopy}>
                  <Icon name="Copy" size={15} color="#E4E4E7" />
                  <Text style={styles.secondaryBtnText}>{t("affiliateGuide.copy", "Copy link")}</Text>
                </Pressable>
                <Pressable style={styles.primaryBtn} onPress={onShare}>
                  <Icon name="Share2" size={15} color="#000000" />
                  <Text style={styles.primaryBtnText}>{t("affiliate.share", "Share")}</Text>
                </Pressable>
              </View>
            </>
          ) : null}
          <Pressable style={styles.earnings} accessibilityRole="button" accessibilityState={{ expanded: showEarnings }}
            onPress={() => setShowEarnings((value) => !value)}>
            <Text style={styles.earningsLabel}>
              {t("affiliate.headline", { l1: AFFILIATE_L1_COMMISSION_PCT, l2: AFFILIATE_L2_COMMISSION_PCT })}
            </Text>
            {showEarnings && <Text style={styles.intro}>{t("affiliate.intro")}</Text>}
          </Pressable>
        </PageSection>
        <PageSection>
          <InviteCodeClaimCard style={{ marginTop: 16 }} />
          <AffiliateGuideCard autoOpen={guideRequested} />
          {stats?.code && <DeepLinkBuilder inviteLink={inviteLink} />}
          <PodcasterKitRow />
        </PageSection>

        {/* Email invites: paste friends' addresses, preview, send, see who joined */}
        {stats?.code ? (
          <BulkInviteCard
            focusKey={inviteFocus}
            senderName={user?.displayName || (user?.username ? `@${user.username}` : null)}
          />
        ) : null}

        {/* Stats */}
        <PageSection>
        <View style={styles.statGrid}>
          <StatCard
            icon="ExternalLink"
            label={t("affiliate.pageViews")}
            value={statValue((s) => formatAffiliateViews(s.totalViews ?? 0, i18n.language))}
            wrapCount
            hint={statsMissing ? undefined : t("affiliate.inLast30Days", { count: stats?.views30d ?? 0 })}
          />
          <StatCard
            icon="Users"
            label={t("affiliate.uniqueVisitors")}
            value={statValue((s) => formatAffiliateViews(s.uniqueVisitors ?? 0, i18n.language))}
            wrapCount
            hint={
              statsMissing
                ? undefined
                : stats?.uniqueVisitors
                  ? t("affiliate.percentJoined", {
                      pct: joinedPercent(stats.referrals, stats.uniqueVisitors),
                    })
                  : t("affiliate.noVisits")
            }
          />
          <StatCard
            icon="Users"
            label={t("affiliate.direct", "Direct")}
            value={statValue((s) => formatCount(s.referrals))}
            exact={stats && !loading ? stats.referrals ?? 0 : null}
            hint={`${AFFILIATE_L1_COMMISSION_PCT}%`}
          />
          <StatCard
            icon="Users"
            label={t("affiliate.secondary", "Secondary")}
            value={statValue((s) => formatCount(s.l2Referrals))}
            exact={stats && !loading ? stats.l2Referrals ?? 0 : null}
            hint={`${AFFILIATE_L2_COMMISSION_PCT}%`}
          />
          <StatCard
            icon="Wallet"
            label={t("affiliate.totalEarned", "Total earned")}
            value={statValue((s) => formatMoney(s.totalEarnedCents, s.currency || "USD"))}
            hint={
              loading || !stats
                ? undefined
                : `T1 ${formatMoney(stats.l1EarnedCents, stats.currency || "USD")} · T2 ${formatMoney(
                    stats.l2EarnedCents,
                    stats.currency || "USD",
                  )}`
            }
          />
          <StatCard
            icon="Sparkles"
            label={t("affiliate.commission", "Commission")}
            value={`${AFFILIATE_L1_COMMISSION_PCT}% + ${AFFILIATE_L2_COMMISSION_PCT}%`}
            hint={t("affiliate.residual", "residual · perpetual")}
          />
        </View>
        <Text style={styles.statNote}>{t("affiliate.selfVisitsExcluded")}</Text>
        </PageSection>

        <View onLayout={(event) => { editorY.current = event.nativeEvent.layout.y; }} />
        <PageSection title={t("affiliate.customizeTitle")}>
          <Text style={[styles.cardSub, styles.sectionSub]}>{t("affiliate.customizeSub")}</Text>

          <Text style={styles.fieldLabel}>
            {t("affiliate.fieldHeadline", { count: landing.headline.length })}
          </Text>
          <TextInput
            value={landing.headline}
            onChangeText={(headline) => setLanding((v) => ({ ...v, headline }))}
            maxLength={80}
            placeholder={DEFAULT_AFFILIATE_LANDING.headline}
            placeholderTextColor="#52525B"
            style={styles.input}
          />
          <Text style={styles.fieldLabel}>
            {t("affiliate.fieldMessage", { count: landing.message.length })}
          </Text>
          <TextInput
            value={landing.message}
            onChangeText={(message) => setLanding((v) => ({ ...v, message }))}
            maxLength={280}
            multiline
            textAlignVertical="top"
            style={[styles.input, styles.messageInput]}
          />
          <Text style={styles.fieldLabel}>
            {t("affiliate.fieldCta", { count: landing.ctaLabel.length })}
          </Text>
          <TextInput
            value={landing.ctaLabel}
            onChangeText={(ctaLabel) => setLanding((v) => ({ ...v, ctaLabel }))}
            maxLength={32}
            style={styles.input}
          />
          <Text style={styles.fieldLabel}>{t("affiliate.fieldDestination")}</Text>
          <TextInput
            value={landing.destination}
            onChangeText={(destination) => setLanding((v) => ({ ...v, destination }))}
            maxLength={200}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={_copy("copy.f53b52ad6d21", { defaultValue: "/app" })}
            placeholderTextColor="#52525B"
            style={styles.input}
          />

          <Text style={styles.fieldLabel}>
            {t("affiliateLanding.extraTitle", { count: landingCtas.length, max: MAX_AFFILIATE_LANDING_CTAS })}
          </Text>
          <Text style={styles.cardSub}>{t("affiliateLanding.extraHint")}</Text>
          {landingCtas.map((cta, i) => (
            <View key={i} style={styles.ctaRow}>
              <TextInput
                value={cta.label}
                onChangeText={(label) => updateCta(i, { label })}
                maxLength={32}
                placeholder={t("affiliateLanding.extraLabel")}
                placeholderTextColor="#52525B"
                accessibilityLabel={t("affiliateLanding.extraLabel")}
                style={[styles.input, styles.ctaInput]}
              />
              <TextInput
                value={cta.destination}
                onChangeText={(destination) => updateCta(i, { destination })}
                maxLength={200}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder={_copy("copy.ae16d3d53b5c", { defaultValue: "/editor" })}
                placeholderTextColor="#52525B"
                accessibilityLabel={t("affiliateLanding.destination")}
                style={[styles.input, styles.ctaInput]}
              />
              <Pressable onPress={() => removeCta(i)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("affiliateLanding.removeButton")} style={styles.ctaRemove}>
                <Icon name="X" size={16} color="#A1A1AA" />
              </Pressable>
            </View>
          ))}
          {landingCtas.length < MAX_AFFILIATE_LANDING_CTAS && (
            <View style={styles.ctaChips}>
              {AFFILIATE_CTA_PRESETS.filter((p) => !landingCtas.some((c) => c.destination === p.destination)).map((p) => (
                <Pressable key={p.key} style={styles.ctaChip} onPress={() => addCta({ label: t(`affiliateLanding.presets.${p.key}`), destination: p.destination })}>
                  <Text style={styles.ctaChipText}>+ {t(`affiliateLanding.presets.${p.key}`)}</Text>
                </Pressable>
              ))}
              <Pressable style={styles.ctaChip} onPress={() => addCta({ label: "", destination: "/" })}>
                <Text style={styles.ctaChipText}>+ {t("affiliateLanding.addCustom")}</Text>
              </Pressable>
            </View>
          )}

          {landingPreview}

          <View style={styles.linkActions}>
            <Pressable style={styles.secondaryBtn} onPress={() => setLanding(DEFAULT_AFFILIATE_LANDING)}>
              <Text style={styles.secondaryBtnText}>{t("settings.reset")}</Text>
            </Pressable>
            <Pressable style={styles.primaryBtn} onPress={() => void onSaveLanding()} disabled={savingLanding || !landing.headline.trim() || !landing.message.trim() || !landing.ctaLabel.trim() || landingCtas.some((c) => !c.label.trim() || !isSafeLandingDestination(c.destination.trim()))}>
              {savingLanding ? <ActivityIndicator size="small" color="#000000" /> : <Text style={styles.primaryBtnText}>{t("affiliate.publishChanges")}</Text>}
            </Pressable>
          </View>

          {(stats?.ctaClicks?.length ?? 0) > 0 && (
            <View style={styles.ctaStats}>
              <Text style={styles.fieldLabel}>{t("affiliateLanding.clicksTitle")}</Text>
              {(stats?.ctaClicks ?? []).map((c) => (
                <View key={c.destination} style={styles.ctaStatRow}>
                  <Text style={styles.ctaStatDest} numberOfLines={1}>{c.destination}</Text>
                  <Text style={styles.ctaStatCount}>{t("affiliateLanding.clicksRow", { count: c.clicks, clicks: c.clicks, unique: c.uniqueVisitors })}</Text>
                </View>
              ))}
            </View>
          )}
        </PageSection>

        {/* Your affiliates */}
        <PageSection title={t("affiliate.yourAffiliates", "Your affiliates")}>
          <Text style={[styles.cardSub, styles.sectionSub]}>
            {t("affiliate.yourAffiliatesSub", "The accounts you've referred to Riftn.")}
          </Text>

          {hasSecondary && (
            <PageTabs
              size="sm"
              style={styles.tabs}
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "direct", label: t("affiliate.direct", "Direct"), count: stats?.referrals ?? 0 },
                { id: "secondary", label: t("affiliate.secondary", "Secondary"), count: stats?.l2Referrals ?? 0 },
              ]}
            />
          )}

          {hydrating ? (
            <PageContentSkeleton style={{ marginVertical: 24 }} />
          ) : list.length === 0 ? (
            <PageEmpty
              icon={<View style={{ marginBottom: 10 }}><Icon name="Users" size={32} color="#3F3F46" /></View>}
              title={
                tab === "direct"
                  ? t("affiliate.emptyDirect", "No affiliates yet")
                  : t("affiliate.emptySecondary", "No secondary affiliates yet")
              }
              body={
                tab === "direct"
                  ? t(
                      "affiliate.emptyDirectBody",
                      "Share your invite link — everyone who joins through it shows up here.",
                    )
                  : t(
                      "affiliate.emptySecondaryBody",
                      "When your affiliates invite their own friends, they'll appear here.",
                    )
              }
            />
          ) : (
            <>
              {shown.map((entry) => (
                <AffiliateRow
                  key={entry.address}
                  entry={entry}
                  profile={profileByAddress.get(entry.address.toLowerCase())}
                />
              ))}
              {visible < list.length && (
                <Pressable
                  style={styles.showMore}
                  onPress={() => setVisible((v) => v + AFFILIATES_PAGE_SIZE)}
                >
                  <Text style={styles.showMoreText}>
                    {t("affiliate.showMore", "Show more")} ({list.length - visible})
                  </Text>
                </Pressable>
              )}
            </>
          )}
        </PageSection>

        {/* How it works */}
        <PageSection title={t("affiliate.howItWorks", "How it works")}>
          <Step
            n={1}
            title={t("affiliate.step1Title", "Share your link")}
            body={t(
              "affiliate.step1Body",
              "Drop your invite link into Discord, X, YouTube, your stream — anywhere.",
            )}
          />
          <Step
            n={2}
            title={t("affiliate.step2Title", "They join Riftn")}
            body={t(
              "affiliate.step2Body",
              "Anyone who lands via your link is permanently attributed to you (first-touch wins, 90-day cookie).",
            )}
          />
          <Step
            n={3}
            title={t("affiliate.step3Title", {
              defaultValue: "Earn {{l1}}% direct",
              l1: AFFILIATE_L1_COMMISSION_PCT,
            })}
            body={t("affiliate.step3Body", {
              defaultValue:
                "You receive {{l1}}% of every dollar of revenue your invites ever generate on Riftn.",
              l1: AFFILIATE_L1_COMMISSION_PCT,
            })}
          />
          <Step
            n={4}
            title={t("affiliate.step4Title", {
              defaultValue: "Earn {{l2}}% secondary",
              l2: AFFILIATE_L2_COMMISSION_PCT,
            })}
            body={t("affiliate.step4Body", {
              defaultValue:
                "When your invites invite their friends, you also earn {{l2}}% of their revenue. Recurring, lifetime.",
              l2: AFFILIATE_L2_COMMISSION_PCT,
            })}
          />
        </PageSection>

        {wallet ? (
          <Text style={styles.footer}>
            {t("affiliate.wallet", "Affiliate wallet")}: {truncateAddress(wallet)}
            {displayName ? ` · ${displayName}` : ""}
          </Text>
        ) : null}
      </ScrollView>
      <DeHubRefreshMark refreshing={refreshing} />
    </KeyboardAvoidingView>
  );
}

/** Web's "Link to a specific page": the invite link that lands on any Riftn page. */
export function DeepLinkBuilder({ inviteLink }: { inviteLink: string }) {
  const { t } = useTranslation();
  const [target, setTarget] = useSurfaceDraft("screens/AffiliateScreen.tsx:deepLinkTarget", "");
  const trimmed = target.trim();
  const invalid = trimmed.length > 0 && !sanitizeDeepLinkPath(trimmed);
  const link = buildReferralDeepLink(inviteLink, trimmed);
  return (
    <View style={styles.deepLink}>
      <Text style={styles.sectionTitleSmall}>{t("copy.fc036ea0e9f0", { defaultValue: "Link to a specific page" })}</Text>
      <Text style={styles.cardSub}>{t("copy.ae4410aa9943", { defaultValue: "Paste any Riftn page — a docs section, a bounty, your profile. The link below still attributes the visit to you, then takes them straight there." })}</Text>
      <TextInput
        value={target}
        onChangeText={setTarget}
        placeholder={t("copy.12a7c0529934", { defaultValue: "/docs/getting-started" })}
        placeholderTextColor="#52525B"
        accessibilityLabel={t("copy.9b44fb81d89e", { defaultValue: "Destination page" })}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        style={[styles.input, { marginTop: 10 }]}
      />
      <Text style={[styles.deepLinkOut, invalid && { color: "#F87171" }]} selectable>
        {invalid ? t("copy.c184b8c9592f", { defaultValue: "That has to be a page on riftn.com." }) : link}
      </Text>
      <Pressable
        style={[styles.secondaryBtn, { marginTop: 10, flex: 0, opacity: invalid ? 0.5 : 1 }]}
        disabled={invalid}
        onPress={() => {
          copyToClipboard(link);
          toastSuccess(t("affiliate.linkCopied", "Invite link copied"));
        }}
      >
        <Icon name="Copy" size={15} color="#E4E4E7" />
        <Text style={styles.secondaryBtnText}>{t("copy.085cd98e8e2e", { defaultValue: " Copy link" }).trim()}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  deepLink: { marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" },
  sectionTitleSmall: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  deepLinkOut: { color: "#A1A1AA", fontSize: 12, marginTop: 8 },
  root: { flex: 1, backgroundColor: "#010305" },

  shareImageWrap: {
    width: "100%",
    aspectRatio: 1200 / 630,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#0A0A0A",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    alignSelf: "center",
    marginBottom: 8,
  },
  headerActions: { flexDirection: "row", alignItems: "center" },
  smallAction: { minHeight: 42, justifyContent: "center", paddingHorizontal: 10, borderRadius: 22 },
  activeFormat: { backgroundColor: "rgba(255,255,255,0.12)" },
  passChoices: { gap: 8, paddingVertical: 10 },
  passTab: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 12 },
  passOption: { width: 114, borderWidth: 1, borderColor: "#3d3d3d", borderRadius: 12, padding: 6 },
  chosenPass: { backgroundColor: "#242424", borderColor: "#fff" },
  passArt: { borderRadius: 6, overflow: "hidden", alignItems: "center" },
  passLabel: { textAlign: "center", fontSize: 11, fontWeight: "600", color: "#fff", marginTop: 6 },
  formatRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap", marginVertical: 4 },
  shortLink: { textAlign: "center", color: "#D4D4D8", fontSize: 14, fontWeight: "500", paddingVertical: 8 },
  earnings: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.15)", marginTop: 16, paddingTop: 12 },
  earningsLabel: { color: "#E4E4E7", fontSize: 13, fontWeight: "600", lineHeight: 19 },
  square: { aspectRatio: 1, maxWidth: 440 },
  story: { aspectRatio: 9 / 16, maxWidth: 248 },
  expandedQr: { aspectRatio: 1, maxWidth: 320 },
  qr: { ...StyleSheet.absoluteFillObject, backgroundColor: "#FFFFFF" },
  welcomeImage: { width: "100%", aspectRatio: 5 / 2, borderRadius: 12, marginTop: 14 },
  shareImagePlaceholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  shareImageMessage: { textAlign: "center", paddingHorizontal: 16, marginTop: 0 },

  intro: { color: "#A1A1AA", fontSize: 13, lineHeight: 19, marginTop: 6 },

  fieldLabel: { color: "#A1A1AA", fontSize: 12, fontWeight: "600", marginTop: 14, marginBottom: 6 },
  input: { minHeight: 44, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", borderRadius: 10, backgroundColor: "#18181B", color: "#FFFFFF", paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  messageInput: { minHeight: 104 },
  preview: { marginTop: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", borderRadius: 16, backgroundColor: "#000000", padding: 20, alignItems: "center" },
  previewLabel: { color: "#71717A", fontSize: 10, letterSpacing: 2, textTransform: "uppercase" },
  previewHeadline: { color: "#FFFFFF", fontSize: 22, lineHeight: 28, fontWeight: "700", textAlign: "center", marginTop: 12 },
  previewMessage: { color: "#A1A1AA", fontSize: 13, lineHeight: 19, textAlign: "center", marginTop: 8 },
  previewButton: { backgroundColor: "#FFFFFF", borderRadius: 8, paddingHorizontal: 18, paddingVertical: 10, marginTop: 16 },
  previewButtonText: { color: "#000000", fontSize: 13, fontWeight: "700" },

  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  statCard: {
    flexGrow: 1,
    flexBasis: "47%",
    backgroundColor: "rgba(255,255,255,0.03)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    borderRadius: 12,
    padding: 14,
  },
  statHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  statLabel: {
    color: "#A1A1AA",
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  statValue: { color: "#FFFFFF", fontSize: 22, fontWeight: "700", marginTop: 8 },
  statHint: { color: "#A1A1AA", fontSize: 12, marginTop: 4 },
  statNote: { color: "#71717A", fontSize: 12, lineHeight: 17 },
  statSkeleton: {
    height: 26,
    width: 80,
    marginTop: 8,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.08)",
  },

  cardSub: { color: "#A1A1AA", fontSize: 12.5, lineHeight: 18, marginTop: 4 },
  // Directly under the section title, which already carries the gap.
  sectionSub: { marginTop: -6 },

  linkSkeleton: {
    height: 44,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    marginTop: 14,
  },
  linkActions: { flexDirection: "row", gap: 8, marginTop: 10 },
  secondaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.07)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  ctaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  ctaInput: { flex: 1 },
  ctaRemove: { padding: 6 },
  ctaChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10, justifyContent: "center" },
  ctaChip: { borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  ctaChipText: { color: "#E4E4E7", fontSize: 12, fontWeight: "600" },
  ctaStats: { marginTop: 14 },
  ctaStatRow: { flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 6, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" },
  ctaStatDest: { flex: 1, color: "#E4E4E7", fontSize: 13 },
  ctaStatCount: { color: "#A1A1AA", fontSize: 12 },
  secondaryBtnText: { color: "#E4E4E7", fontSize: 13, fontWeight: "600" },
  primaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
  },
  primaryBtnText: { color: "#000000", fontSize: 13, fontWeight: "700" },

  tabs: { paddingHorizontal: 0, marginTop: 8 },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "rgba(255,255,255,0.03)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    borderRadius: 14,
    padding: 10,
    marginTop: 8,
  },
  // Referred accounts read as one list: hairline rows, no gaps between them.
  minimalListRow: { ...minimalRow, borderRadius: 0, marginTop: 0, paddingHorizontal: 0 },
  rowName: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  rowNameSkeleton: {
    height: 14,
    width: 120,
    borderRadius: 5,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  rowSub: { color: "#A1A1AA", fontSize: 12, marginTop: 3 },


  showMore: { alignItems: "center", paddingVertical: 12, marginTop: 4 },
  showMoreText: { color: "#A1A1AA", fontSize: 13, fontWeight: "600" },

  step: { flexDirection: "row", gap: 12, marginTop: 14 },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  stepTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  stepBody: { color: "#A1A1AA", fontSize: 12.5, lineHeight: 18, marginTop: 3 },

  footer: { color: "#808089", fontSize: 12, textAlign: "center", marginTop: 8, paddingHorizontal: 16 },
});
