import { useTranslation as _useCopy } from 'react-i18next';
/**
 * Settings — restructured to mirror web's settings system
 * (dehubweb src/pages/app/SettingsPage.tsx).
 *
 * Web's shape, reproduced here:
 *   • a page bento holding the title, the account actions (chain)
 *     and an icon-only tab row with a glass indicator on the active tab;
 *   • one panel per tab, each built from the shared row primitives in
 *     components/Settings/SettingsPrimitives.tsx.
 *
 * Tab parity with web, in web's order:
 *   profile · appearance · notifications · privacy · content · messages ·
 *   assets · support
 * Web additionally has `skills`; that library does not exist in this app, so
 * the tab is not rendered rather than rendered empty. Characters live on the
 * Creator page on both.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import MultiPostPanel from "../components/Settings/MultiPostPanel";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  Alert,
  KeyboardAvoidingView,
  Pressable,
  Linking,
} from "react-native";
import Constants from "expo-constants";
import { useUser, useAuthState, useAuthActions } from "../context/AuthContext";
import { useGateToHome } from "../hooks/useGateToHome";
import { useCanGoBack } from "../hooks/useCanGoBack";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { ScreenNames } from "../navigation/ScreenNames";
import { toastError } from "../libs";
import { requestAccountDeactivation, requestAccountErasure } from "../services/accountErasure.service";
import { Image } from "expo-image";
import { colors, LIGHT_PAIRS, type AppThemeName } from "../theme/colors";
import { useAppTheme } from "../context/ThemeContext";
import ScreenHeader from '../components/ScreenHeader';
import { PageTabs } from '../components/page/PageKit';
import { themePageIcon } from "../theme/pageIcons";
import FullScreenLoader from "../components/FullScreenLoader";
import ReviewModal from "../components/ReviewModal";
import Icon, { type IconName } from "../components/ui/Icon";
import { openInApp } from "../libs/links.utils";
import {
  TERMS_OF_SERVICE_LINK,
  PRIVACY_POLICY_LINK,
  SUPPORT_MAIL,
  WEBSITE_LINK,
} from "../config/links";
import { IS_APP_STORE_BUILD } from "../config/storefront";
import FreeDmAccessSheet from "../components/Settings/FreeDmAccessSheet";
import Avatar from "../components/common/Avatar";
import { getAvatarUrl } from "../libs/misc";
import { useRtlRows, RTL_ALIGN } from "../libs/rtl-rows";
import NotificationSettingsScreen from "./NotificationSettingsScreen";
import PrivacySettingsScreen from "./PrivacySettingsScreen";
import AppearancePanel from "../components/Settings/AppearancePanel";
import ContentPanel from "../components/Settings/ContentPanel";
import AssetsPanel from "../components/Settings/AssetsPanel";
import MessagesPanel from "../components/Settings/MessagesPanel";
import TeamPanel from "../components/Settings/TeamPanel";
import ProfilesSection from "../components/Settings/ProfilesSection";
import BadgeMuseumSection from "../components/Settings/BadgeMuseumSection";
import AccountTypeSection from "../components/Profile/AccountTypeSection";
import GithubLinkRow from "../components/Profile/GithubLinkRow";

// Brand name, the same in every language.
const GITHUB_BRAND = "GitHub";
import EnsHandleSection from "../components/Settings/EnsHandleSection";
import FediverseHandleSection from "../components/Settings/FediverseHandleSection";
import SignedFollowsSection from "../components/Settings/SignedFollowsSection";
import ConnectedAppsSection from "../components/Settings/ConnectedAppsSection";
import OwnAiKeysSection from "../components/Settings/OwnAiKeysSection";
import SignInMethodsSection from "../components/Settings/SignInMethodsSection";
import StreamKeySection from "../components/Settings/StreamKeySection";
import { TwitchMirrorSection } from "../components/Settings/TwitchMirrorSection";
import GettingStartedRow from "../components/Settings/GettingStartedRow";
import {
  SettingsSection,
  SettingsLinkRow,
  SettingsInfoRow,
  Divider,
} from "../components/Settings/SettingsPrimitives";
import SettingsSearchBar from "../components/Settings/SettingsSearchBar";
import {
  SettingsAnchor,
  SettingsPanelContext,
  SettingsScrollView,
} from "../components/Settings/SettingsAnchor";
import {
  revealSetting,
  resetSettingsReveal,
  type SettingsSearchHit,
} from "../libs/settings-search";

const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";

/** Same tabs, same order, same icons as web's `tabs` array. */
type TabKey =
  | "profile"
  | "appearance"
  | "notifications"
  | "privacy"
  | "content"
  | "messages"
  | "team"
  | "assets"
  | "multipost"
  | "support";


/**
 * Picking a theme remounts the screen tree, which dropped you on Profile. The
 * open tab is kept here while the screen is mounted. React builds the new
 * screen before the old one's cleanup runs, so a remount finds `live` still
 * set and restores the tab. Opening Settings later (more than a few seconds
 * after it closed) still starts on Profile.
 */
let lastTab: { tab: TabKey; live: boolean; closedAt: number } | null = null;
const REMOUNT_WINDOW_MS = 3000;
function restoredTab(): TabKey | null {
  if (!lastTab) return null;
  return lastTab.live || Date.now() - lastTab.closedAt < REMOUNT_WINDOW_MS ? lastTab.tab : null;
}

const AccountSettingsScreen: React.FC<any> = ({ navigation, route }) => {
  const { t: _copy } = _useCopy();
  const user = useUser();
  const { isSignedIn, needsUsername } = useAuthState();
  const { signOut } = useAuthActions();
  const [activeTab, setActiveTab] = useState<TabKey>(() =>
    (route?.params?.initialTab as TabKey) ?? restoredTab() ?? "profile");
  useEffect(() => { lastTab = { tab: activeTab, live: true, closedAt: 0 }; }, [activeTab]);
  useEffect(() => () => {
    if (lastTab) lastTab = { ...lastTab, live: false, closedAt: Date.now() };
  }, []);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deactivatingAccount, setDeactivatingAccount] = useState(false);
  const [reviewModalVisible, setReviewModalVisible] = useState(false);
  const [freeDmModalVisible, setFreeDmModalVisible] = useState(false);
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const { theme, themeChoice, isLight, setTheme } = useAppTheme();
  // The light mode toggle only switches within a theme that has both halves
  // (System, Scroller); themes with no light mode don't show it.
  const lightTwin = LIGHT_PAIRS[themeChoice];
  const darkTwin = (Object.keys(LIGHT_PAIRS) as AppThemeName[]).find((dark) => LIGHT_PAIRS[dark] === themeChoice);
  const canToggleMode = !!(lightTwin || darkTwin);
  const toggleMode = () => {
    const next = isLight ? darkTwin : lightTwin;
    if (next) setTheme(next);
  };
  // Opened from the menu, a render-time canGoBack() is still false; this
  // follows the stack once the push is saved.
  const canPop = useCanGoBack();
  // The header bento sits above the panel in the same parent, so
  // the panel's own position already counts them. The offset is only where
  // that parent starts on screen.
  const keyboardOffset = useKeyboardOffset();
  const allow = isSignedIn && !needsUsername;
  useGateToHome(allow);

  const TABS: { key: TabKey; icon: IconName; label: string }[] = useMemo(
    () => [
      { key: "profile", icon: "User", label: t("settings.profile") },
      { key: "appearance", icon: "Palette", label: t("settings.appearance") },
      { key: "notifications", icon: "Bell", label: t("settings.notifications") },
      { key: "privacy", icon: "Shield", label: t("settings.privacy") },
      { key: "content", icon: "Eye", label: t("settings.content") },
      { key: "messages", icon: "MessageEnvelope", label: t("settings.messages") },
      { key: "team", icon: "Users", label: t("teamAccess.title") },
      { key: "assets", icon: "Wallet", label: t("settings.assets") },
      { key: "multipost", icon: "Share2", label: t("multiPost.tab") },
      { key: "support", icon: "LifeBuoy", label: t("settings.support") },
    ],
    [t]
  );

  // A search hit lands on the setting, not just its tab: switch tab, then
  // scroll its section into view and flash it. revealSetting waits for the
  // section to lay out, so it copes with the panel mounting after this call.
  const handleSearchSelect = useCallback((hit: SettingsSearchHit) => {
    setActiveTab(hit.tab as TabKey);
    revealSetting(hit.anchor);
  }, []);

  useEffect(() => () => resetSettingsReveal(), []);

  const handleDeleteAccount = () => {
    if (deletingAccount) return;
    Alert.alert(t("accountDeletion.title"), t("accountDeletion.warning"), [
      { text: t("accountDeletion.cancel"), style: "cancel" },
      { text: t("accountDeletion.confirm"), style: "destructive", onPress: async () => {
        setDeletingAccount(true);
        try {
          await requestAccountErasure();
          Alert.alert(t("accountDeletion.accepted"), t("accountDeletion.receipt"), [
            { text: t("accountDeletion.done"), onPress: () => { void signOut(); } },
          ], { cancelable: false });
        } catch {
          toastError(t("accountDeletion.error"));
          setDeletingAccount(false);
        }
      } },
    ]);
  };

  // Reversible: hides everything and signs out; signing back in restores it.
  const handleDeactivateAccount = () => {
    if (deactivatingAccount || deletingAccount) return;
    const run = async () => {
      setDeactivatingAccount(true);
      try {
        await requestAccountDeactivation();
        Alert.alert(t("accountDeactivation.done"), t("accountDeactivation.receipt"), [
          { text: t("accountDeletion.done"), onPress: () => { void signOut(); } },
        ], { cancelable: false });
      } catch {
        toastError(t("accountDeactivation.error"));
        setDeactivatingAccount(false);
      }
    };
    // Two steps so a stray tap cannot hide the account.
    Alert.alert(t("accountDeactivation.confirmTitle"), t("accountDeactivation.confirmBody"), [
      { text: t("accountDeletion.cancel"), style: "cancel" },
      { text: t("accountDeactivation.button"), onPress: () => {
        Alert.alert(t("accountDeactivation.confirmTitle"), t("accountDeactivation.acknowledge"), [
          { text: t("accountDeletion.cancel"), style: "cancel" },
          { text: t("accountDeactivation.understand"), style: "destructive", onPress: () => { void run(); } },
        ]);
      } },
    ]);
  };

  const activeTabMeta = TABS.find((tab) => tab.key === activeTab) ?? TABS[0];
  const panelContext = useMemo(
    () => ({ title: activeTabMeta.label, icon: activeTabMeta.icon }),
    [activeTabMeta],
  );

  /**
   * Page bento, as web's sticky settings header: themed icon, title and
   * subtitle with log out on the right, then search, then the icon tab row.
   * Web has no back button here (its drawer lives in the top bar); a pushed
   * screen needs one, so it leads the row in the same control material.
   */
  const headerBento = (
    <ScreenHeader title={t("settings.title")} subtitle={t("settings.manageAccount")}
      icon="" canGoBack={canPop}
      rightContent={canToggleMode ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isLight ? t("common.darkMode", "Dark mode") : t("common.lightMode", "Light mode")}
          onPress={toggleMode}
          className="w-11 h-11 items-center justify-center"
        >
          {/* Same ink as the header's back arrow. pageColors.foreground stayed
              white on System Light, so the moon drew white on the light pill. */}
          <Icon name={isLight ? "Moon" : "Sun"} size={20} color={colors.neutrals[100]} />
        </Pressable>
      ) : undefined}
      leftContent={<Image source={themePageIcon(theme, 'settings')} style={{ width: 24, height: 24, marginRight: 2 }} contentFit="contain" />}
      tabs={
        <PageTabs
          iconOnly
          value={activeTab}
          onChange={setActiveTab}
          tabs={TABS.map((tab) => ({
            id: tab.key,
            label: tab.label,
            icon: (ink: string) => <Icon name={tab.icon} size={16} color={ink} />,
          }))}
        />
      }>
        <SettingsSearchBar onSelect={handleSearchSelect} onOpenRequests={() => navigation.navigate(ScreenNames.FeatureRequests)} />
    </ScreenHeader>
  );

  const profilePanel = (
    <SettingsScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 40 }}>
      {isSignedIn ? (
        <SettingsAnchor id="profiles">
          <ProfilesSection />
        </SettingsAnchor>
      ) : null}
      <SettingsSection
        label={t("settings.profileSettings")}
        icon="User"
        className="mt-4"
        anchor="profile-settings"
      >
        <View className={`px-4 py-2 ${rtl ? "flex-row-reverse" : "flex-row"} items-center`}>
          <Avatar
            uri={(() => {
              const raw = (user as any)?.avatarImageUrl;
              const url = raw ? getAvatarUrl(raw) : undefined;
              return url === "default-avatar" ? undefined : url;
            })()}
            size={40}
            name={user?.displayName || user?.username}
          />
          <View className={rtl ? "flex-1 mr-3" : "flex-1 ml-3"}>
            <Text className="text-white text-base leading-5 font-medium" style={rtl ? RTL_ALIGN : undefined}>
              {user?.displayName || user?.username || _copy("copy.e7a8aa2df7e5", { defaultValue: "Anonymous" })}
            </Text>
            <Text className="text-theme-neutrals-500 text-sm leading-5 mt-0.5" style={rtl ? RTL_ALIGN : undefined}>
              @{user?.username || "—"}
            </Text>
          </View>
        </View>
        <Divider />
        <SettingsLinkRow
          icon="Pencil"
          label={t("settings.editProfile")}
          description={t("settings.editProfileDesc")}
          onPress={() => navigation.navigate(ScreenNames.EditProfile)}
        />
        <Divider />
        <SettingsLinkRow
          icon="Link2"
          label={t("settings.socialLinks")}
          description={t("settings.socialLinksDesc")}
          onPress={() => navigation.navigate(ScreenNames.EditProfile)}
        />
        <Divider />
        <GettingStartedRow />
      </SettingsSection>

      {/* Badge Museum: off by default, so this is its home until it is
          switched on for the profile. Saves on its own. */}
      {isSignedIn ? <BadgeMuseumSection /> : null}

      {/* Personal, Creator or Business, right under the Badge Museum as on
          web Settings. Also on Edit profile; both save the same way. */}
      {isSignedIn ? (
        <SettingsSection label={t("accountType.title")} icon="Briefcase" anchor="account-type">
          <View className="px-4 pt-1 pb-1">
            <AccountTypeSection showTitle={false} />
          </View>
        </SettingsSection>
      ) : null}

      {/* GitHub, proven by signing in to it (never typed). Also on Edit profile. */}
      {isSignedIn ? (
        <SettingsSection label={GITHUB_BRAND} icon="Link2" anchor="github-link">
          <View className="px-4 py-3">
            <GithubLinkRow />
          </View>
        </SettingsSection>
      ) : null}

      {/* Between the profile rows and ENS, where web puts it: phone, email and
          Telegram, any of which can open this account. */}
      {isSignedIn ? (
        <SettingsAnchor id="sign-in">
          <SignInMethodsSection />
        </SettingsAnchor>
      ) : null}

      {/* Under the profile rows, not the wallet ones: a .eth name is an alias
          on the profile, and every wallet it involves belongs to somebody
          proving ownership rather than to this account. */}
      {isSignedIn ? (
        <SettingsAnchor id="ens">
          <EnsHandleSection />
        </SettingsAnchor>
      ) : null}

      {/* The @username@dehub.io address Mastodon can follow — another way to
          reach the same profile, so it sits beside the ENS alias. */}
      {isSignedIn ? <FediverseHandleSection /> : null}
      {isSignedIn ? <SignedFollowsSection /> : null}
      {/* The Mastodon apps signed in to this account, each removable. */}
      {isSignedIn ? <ConnectedAppsSection /> : null}

      {/* Permanent encoder credentials — set OBS, a capture app or a console
          up once and never re-key it again. Under the profile rows because it
          is an account-level credential, not a per-broadcast one. */}
      {isSignedIn ? <StreamKeySection /> : null}
      {isSignedIn ? <TwitchMirrorSection /> : null}
      {isSignedIn ? <OwnAiKeysSection /> : null}
      {isSignedIn ? (
        <SettingsSection label={t("liveStudio.settingsLinkTitle")} icon="Radio" anchor="live-studio">
          <SettingsLinkRow
            icon="Radio"
            label={t("liveStudio.open")}
            description={t("liveStudio.settingsLinkBody")}
            onPress={() => navigation.navigate(ScreenNames.LiveStudio)}
          />
        </SettingsSection>
      ) : null}

      <SettingsSection label={t("settings.yourContent")} icon="Film" anchor="your-content">
        <SettingsLinkRow
          icon="Video"
          label={t("settings.yourVideos")}
          onPress={() => navigation.navigate(ScreenNames.YourVideos)}
        />
        <Divider />
        <SettingsLinkRow
          icon="Bookmark"
          label={t("settings.savedPosts")}
          onPress={() => navigation.navigate(ScreenNames.MyLibrary, { initialTab: "saved" })}
        />
        <Divider />
        <SettingsLinkRow
          icon="FileText"
          label={t("settings.drafts")}
          onPress={() => navigation.navigate(ScreenNames.Drafts)}
        />
      </SettingsSection>

      {/* On the tab Settings opens on. At the foot of Support, the last tab in
          the strip, App Review did not find it and rejected the app for
          having no account deletion (Guideline 5.1.1(v)). */}
      <SettingsSection label={t("settings.account")} icon="UserMinus" anchor="delete-account">
        <SettingsLinkRow
          icon="Pause"
          label={t("accountDeactivation.title")}
          description={t(deactivatingAccount ? "accountDeactivation.busy" : "accountDeactivation.short")}
          onPress={handleDeactivateAccount}
        />
        <Divider />
        <SettingsLinkRow
          icon="Trash2"
          destructive
          label={t("accountDeletion.title")}
          description={t(deletingAccount ? "accountDeletion.busy" : "accountDeletion.description")}
          onPress={handleDeleteAccount}
        />
      </SettingsSection>

      {/* The Creator studio's way in, now the Assistant header no longer
          carries a shortcut to it. Last on the tab Settings opens on. */}
      <SettingsSection label={t("commandCentre.creator")} icon="Creator" anchor="creator">
        <SettingsLinkRow
          icon="Creator"
          label={t("creator.studioTitle")}
          description={t("creator.heroSubtitle")}
          onPress={() => navigation.navigate(ScreenNames.Creator)}
        />
      </SettingsSection>

      <Text className="text-center text-theme-neutrals-500 text-xs mt-6">{_copy("copy.1f185710f28a", { defaultValue: "Riftn v" })}{APP_VERSION}
      </Text>
    </SettingsScrollView>
  );

  const supportPanel = (
    <SettingsScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 40 }}>
      <SettingsSection
        label={t("settings.support")}
        icon="LifeBuoy"
        className="mt-4"
        anchor="support"
      >
        {/* Native-only: no web equivalent, so web deliberately omits it. The
            iPhone app has no App Store page to review yet, so it leaves the
            row out; iOS asks for ratings itself through the system prompt. */}
        {!IS_APP_STORE_BUILD && (
          <>
            <SettingsLinkRow
              icon="Star"
              label={t("settings.rateReview")}
              description={t("settings.rateReviewDesc")}
              onPress={() => setReviewModalVisible(true)}
            />
            <Divider />
          </>
        )}
        <SettingsLinkRow
          icon="Bug"
          label={t("settings.reportBug")}
          description={t("settings.reportBugDesc")}
          onPress={() => navigation.navigate(ScreenNames.FeatureRequests, { composeRequest: "bug" })}
        />
        <Divider />
        <SettingsLinkRow
          icon="Mail"
          label={t("settings.contactSupport", { defaultValue: "Contact support" })}
          description={SUPPORT_MAIL}
          external
          onPress={() => { Linking.openURL(`mailto:${SUPPORT_MAIL}`).catch(() => { void Linking.openURL(`${WEBSITE_LINK}/docs/contact`); }); }}
        />
        <Divider />
        <SettingsLinkRow
          icon="FileText"
          label={t("settings.termsOfService")}
          external
          onPress={() => openInApp(TERMS_OF_SERVICE_LINK)}
        />
        <Divider />
        <SettingsLinkRow
          icon="Shield"
          label={t("settings.privacyPolicy")}
          external
          onPress={() => openInApp(PRIVACY_POLICY_LINK)}
        />
        <Divider />
        {/* Also on the Profile tab. Kept here because the deletion recording
            attached to the App Review notes walks this path. */}
        <SettingsLinkRow
          icon="Pause"
          label={t("accountDeactivation.title")}
          description={t(deactivatingAccount ? "accountDeactivation.busy" : "accountDeactivation.short")}
          onPress={handleDeactivateAccount}
        />
        <Divider />
        <SettingsLinkRow
          icon="Trash2"
          destructive
          label={t("accountDeletion.title")}
          description={t(deletingAccount ? "accountDeletion.busy" : "accountDeletion.description")}
          onPress={handleDeleteAccount}
        />
      </SettingsSection>

      <SettingsSection label={t("settings.about")} icon="Info" anchor="about">
        <SettingsInfoRow
          icon="Smartphone"
          label={t("settings.appVersion")}
          right={<Text className="text-theme-neutrals-400 text-xs">v{APP_VERSION}</Text>}
        />
      </SettingsSection>
    </SettingsScrollView>
  );

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      {headerBento}

      <SettingsPanelContext.Provider value={panelContext}>
      {/* Edge-to-edge Android does not resize the window for the keyboard, so
          without this the email, ENS, stream key, delegation and DM fee fields
          open under it. */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={keyboardOffset}
      >
        {activeTab === "profile" && profilePanel}
        {activeTab === "appearance" && <AppearancePanel />}
        {activeTab === "notifications" && (
          <NotificationSettingsScreen embedded navigation={navigation} />
        )}
        {activeTab === "privacy" && (
          <PrivacySettingsScreen embedded navigation={navigation} />
        )}
        {activeTab === "content" && (
          <ContentPanel
            onOpenPrivacy={() => setActiveTab("privacy")}
            defaultPostVisibility={
              ((user as any)?.customs?.defaultPostVisibility ??
                (user as any)?.defaultPostVisibility ??
                "public") as string
            }
          />
        )}
        {activeTab === "messages" && (
          <MessagesPanel onOpenFreeAccessList={() => setFreeDmModalVisible(true)} />
        )}
        {activeTab === "team" && <TeamPanel />}
        {activeTab === "assets" && <AssetsPanel navigation={navigation} />}
        {activeTab === "multipost" && <MultiPostPanel />}
        {activeTab === "support" && supportPanel}
      </KeyboardAvoidingView>
      </SettingsPanelContext.Provider>

      <ReviewModal
        visible={reviewModalVisible}
        onClose={() => setReviewModalVisible(false)}
        userAddress={user?.walletAddress || user?.address}
      />

      <FreeDmAccessSheet
        visible={freeDmModalVisible}
        onClose={() => setFreeDmModalVisible(false)}
      />
    </View>
  );
};

export default AccountSettingsScreen;
