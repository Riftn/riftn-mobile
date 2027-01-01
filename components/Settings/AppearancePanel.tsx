/**
 * Appearance panel — mirrors web's `AppearanceSettings`
 * (dehubweb src/pages/app/SettingsPage.tsx).
 *
 * Ported: Theme (a sample per theme, as web's picker), Theme Color, Language, Dim Lights (+ strength),
 * Auto-play, Data Saver. Web's seasonal themes and Light are not: Light was
 * tried and pulled (#673), and the seasonal ones are canvas art.
 * Not ported, deliberately:
 *  - Feed layout (comfortable/compact): web's is a desktop-sidebar collapse.
 *  - Shorts toggle: Home's pager addresses its six tabs by index
 *    (`TAB_ORDER` in screens/HomeScreen.tsx), so hiding one is a pager change,
 *    not a settings change.
 */
import ChatBubbleColorSheet from '../DM/ChatBubbleColorSheet';
import { useChatColourMode, useChatColourModeLabels } from '../DM/ChatColourModeSwitch';
import { PUBLIC_CHAT_BUBBLE_ID } from '../../libs/chat-bubble-color';
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Alert, Platform, Image } from 'react-native';
import { useTranslation } from 'react-i18next';
import Slider from '@react-native-community/slider';
import NavIconsSheet from './NavIconsSheet';
import LanguageSelectModal from './LanguageSelectModal';
import ReadLanguagesRows from './ReadLanguagesRows';
import AutoTranslateRow from './AutoTranslateRow';
import TapVibrationRow from './TapVibrationRow';
import FeedPostBgRow from './FeedPostBgRow';
import { SettingsAnchor, SettingsScrollView } from './SettingsAnchor';
import {
  SectionLabel,
  SettingsSection,
  SettingsLinkRow,
  SettingsToggleRow,
  SettingsOptionModal,
  Divider,
} from './SettingsPrimitives';
import {
  FEED_TAB_ORDER,
  feedDefaultsEvents,
  getDefaultFeedTab,
  hasFeedToggles,
  resetFeedToggles,
  setDefaultFeedTab,
  type AppFeedTab,
} from '../../libs/feed-defaults';
import ThemePicker from './ThemePicker';
import SantaDash from '../theme/SantaDash';
import ArrivalLookPicker from './ArrivalLookPicker';
import { ChatTextSizePicker, useChatTextSizeLabels } from '../LiveChat/ChatTextSizeButton';
import ThemeColorPicker, { ScrollerColors } from './ThemeColorPicker';
import { hasThemeColor } from '../../theme/themeColor';
import { useAppPrefs, setAppPref } from '../../hooks/useAppPrefs';
import { useAuthState } from '../../context/AuthContext';
import { isChatDeleteChoice } from '../../libs/chatDeleteChoice';
import { isChatReactionStyle } from '../../libs/chatReactionStyle';
import { POST_LANDING_STYLES, isPostLandingStyle, type PostLandingStyle } from '../../libs/postLandingStyle';
import { isFeedSeparator } from '../../libs/feedSeparator';
import { isShareIconStyle } from '../../libs/shareIconStyle';
import { POSITIVE_REACTION_LIST, asReaction, isPositiveReaction } from '../../libs/reactions';
import { XmasPillDecor } from '../Christmas/XmasDecor';
import { isChristmasDecorSeason } from '../../libs/christmasDecor';
import { setNewYearMotion, useNewYearMotion } from '../../libs/newYearMotion';
import { useNewYear } from '../NewYear/useNewYear';
import { MENU_LAYOUTS, MENU_LAYOUT_PREF_KEY, isMenuLayout, type MenuLayout } from '../../libs/menuLayout';
import { saveAccountPrefs } from '../../libs/feed-interests';
import { useUser } from '../../context/AuthContext';
import { useDataSaver, setDataSaverPref } from '../../hooks/useDataSaver';
import { useShortsEnabled } from '../../hooks/useShortsEnabled';
import { useHighQualityImages, setHighQualityImages } from '../../libs/cdnImage';
import {
  getCreatorPlaybackRateCount,
  clearCreatorPlaybackRates,
} from '../../libs/video-preferences';
import i18nInstance, { SUPPORTED_LANGUAGES } from '../../i18n';
import { useAppTheme } from '../../context/ThemeContext';
import { toastSuccess } from '../../libs/toast';

const AppearancePanel: React.FC = () => {
  const { t } = useTranslation();
  const newYear = useNewYear();
  const fireworks = useNewYearMotion();
  const prefs = useAppPrefs();
  const { isSignedIn } = useAuthState();
  const { colors, pageColors, theme, themeChoice } = useAppTheme();
  const { pref: dataSaverPref } = useDataSaver();
  const highQuality = useHighQualityImages();
  const { shortsEnabled, setShortsEnabled, saving: savingShorts } = useShortsEnabled();
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const [currentLang, setCurrentLang] = useState(i18nInstance.language);

  // Re-read on mount rather than subscribing: the players write this while the
  // settings screen is nowhere on the stack, so there is nothing to miss.
  const [channelSpeedCount, setChannelSpeedCount] = useState(() => getCreatorPlaybackRateCount());

  const resetChannelSpeeds = () => {
    if (channelSpeedCount === 0) return;
    Alert.alert(
      t('settings.channelSpeed', 'Playback speed per channel'),
      t(
        'settings.channelSpeedResetConfirm',
        'Every channel goes back to your normal speed. Your normal speed is not changed.',
      ),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('settings.reset', 'Reset'),
          style: 'destructive',
          onPress: () => {
            clearCreatorPlaybackRates();
            setChannelSpeedCount(0);
          },
        },
      ],
    );
  };

  // Default feed + saved toggles (libs/feed-defaults), shared with web.
  const [defaultFeed, setDefaultFeed] = useState<AppFeedTab>(() => getDefaultFeedTab());
  const [feedModalVisible, setFeedModalVisible] = useState(false);
  const [landingModalVisible, setLandingModalVisible] = useState(false);
  const [separatorModalVisible, setSeparatorModalVisible] = useState(false);
  const [shareIconModalVisible, setShareIconModalVisible] = useState(false);
  const [doubleTapModalVisible, setDoubleTapModalVisible] = useState(false);
  const [navIconsVisible, setNavIconsVisible] = useState(false);
  const [navColourModalVisible, setNavColourModalVisible] = useState(false);
  const [navCentreModalVisible, setNavCentreModalVisible] = useState(false);
  const [deleteChoiceVisible, setDeleteChoiceVisible] = useState(false);
  const [reactionStyleVisible, setReactionStyleVisible] = useState(false);
  const [chatTextModalVisible, setChatTextModalVisible] = useState(false);
  const [menuLayoutModalVisible, setMenuLayoutModalVisible] = useState(false);
  const user = useUser() as any;
  // The label tables below are looked up many times a render (once per option
  // of each picker), and this panel renders on every tick of the sliders.
  // Translate each table once per language instead of once per lookup.
  const menuLayoutLabels = useMemo<Record<MenuLayout, string>>(() => ({
    tabs: t('settings.menuLayoutTabs', 'Tabs'),
    sections: t('settings.menuLayoutSections', 'Sections'),
    folders: t('settings.menuLayoutFolders'),
  }), [t]);
  const menuLayoutLabel = (layout: MenuLayout) => menuLayoutLabels[layout];
  const chatTextLabels = useChatTextSizeLabels();
  const chatColour = useChatColourMode();
  const chatColourLabels = useChatColourModeLabels();
  const [chatColoursVisible, setChatColoursVisible] = useState(false);
  const deleteChoiceOptions = [
    { value: 'ask', label: t('settings.chatDeleteAsk', 'Ask every time') },
    { value: 'me', label: t('settings.chatDeleteMe', 'Delete for me') },
    { value: 'everyone', label: t('settings.chatDeleteEveryone', 'Delete for everyone'), description: t('settings.chatDeleteEveryoneDesc', 'When you can. Someone else’s message in a group still goes for you only') },
  ];
  const reactionStyleOptions = [
    { value: 'fly', label: t('settings.chatReactionFly', 'Fly in') },
    { value: 'pop', label: t('settings.chatReactionPop', 'Pop') },
    { value: 'burst', label: t('settings.chatReactionBurst', 'Burst') },
    { value: 'off', label: t('settings.chatReactionOff', 'Off') },
  ];
  const shareIconOptions = [
    { value: 'classic', label: t('settings.shareIconClassic', 'Classic') },
    { value: 'distribute', label: t('settings.shareIconDistribute', 'Distribute') },
  ];
  const doubleTapOptions = POSITIVE_REACTION_LIST.filter((r) => r.key !== 'like').map((r) => ({ value: r.key, label: r.label }));
  // The bottom bar's colour and middle button: personal choices, theme and + by default.
  const navColourOptions = [
    { value: 'theme', label: t('settings.navBarTheme', 'Theme') },
    { value: 'gold', label: t('settings.navBarGold', 'Gold') },
    { value: 'badge', label: t('settings.navBarBadge', 'My badge colour') },
  ];
  const barAlwaysFives = theme === 'scroller' || theme === 'immersive';
  const navCentre = prefs.navCentre === 'theme' ? (themeChoice === 'colourful' ? 'riftn' : 'plus') : prefs.navCentre;
  const navCentreOptions = [
    { value: 'riftn', label: t('nav.groups.riftn'), description: t('settings.navCentre') },
    { value: 'plus', label: t('settings.navCentrePlus', 'Plus') },
    { value: 'camera', label: t('settings.navCentreCamera', 'Camera') },
  ];
  const separatorOptions = [
    { value: 'bento', label: t('settings.feedSeparatorBento', 'Bento cards') },
    { value: 'line', label: t('settings.feedSeparatorLine', 'Thin line') },
  ];
  const landingLabels = useMemo<Record<PostLandingStyle, string>>(() => ({
    ghost: t('settings.postLandingGhost', 'Ghost slot'),
    morph: t('settings.postLandingMorph', 'Morph'),
    pill: t('settings.postLandingPill', 'Pill to card'),
    drop: t('settings.postLandingDrop', 'Drop in'),
  }), [t]);
  const landingLabel = (style: PostLandingStyle) => landingLabels[style];
  const [savedToggles, setSavedToggles] = useState(() => hasFeedToggles());
  useEffect(() => feedDefaultsEvents.subscribe(() => {
    setSavedToggles(hasFeedToggles());
    setDefaultFeed(getDefaultFeedTab());
  }), []);
  const feedLabels = useMemo<Record<AppFeedTab, string>>(() => ({
    all: t('feed.home', 'Home'),
    short: t('feed.shorts', 'Shorts'),
    'feed-images': t('feed.images', 'Images'),
    video: t('feed.videos', 'Videos'),
    'feed-audio': t('feed.music', 'Music'),
    live: t('feed.live', 'Live'),
  }), [t]);
  const feedLabel = (tab: AppFeedTab) => feedLabels[tab];

  const languageName =
    SUPPORTED_LANGUAGES.find((l) => l.code === currentLang)?.nativeName ?? 'English';

  return (
    <SettingsScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 40 }}>
      {/* Same key and values as web (`dehub.theme`), so each theme means the
          same thing on both. A sample per theme, as web draws it, rather than
          a list of names to guess from. */}
      <SettingsAnchor id="theme">
        <View className="mt-4">
          <SectionLabel label={t('settings.theme')} />
          <ThemePicker appearance />
          {themeChoice === 'winter' && <SantaDash />}
        </View>
      </SettingsAnchor>

      {/* Web's Theme Color, for the themes whose backdrop takes a colour. */}
      {hasThemeColor(prefs.theme) ? (
        <SettingsAnchor id="theme-color">
          {/* Scroller Light shares Scroller's colours, not the canvas picker. */}
          {prefs.theme === 'scroller' || prefs.theme === 'scroller-light' ? <ScrollerColors /> : <ThemeColorPicker theme={prefs.theme} />}
        </SettingsAnchor>
      ) : null}

      {/* What plays after logging in: Rift, Trace, Picture frame or Orbit, as on web. */}
      <SettingsAnchor id="arrival-look">
        <View className="mt-6">
          <SectionLabel label={t('settings.arrivalLook.title', 'Loading screen')} />
          <ArrivalLookPicker />
        </View>
      </SettingsAnchor>

      <SettingsSection label={t('settings.appearance')} icon="Monitor" anchor="dim-lights">
        <SettingsToggleRow
          icon="Lamp"
          label={t('settings.dimLights')}
          value={prefs.dimLights}
          onValueChange={(v) => setAppPref('dimLights', v)}
        />
        {prefs.dimLights ? (
          <>
            <Divider />
            <View className="px-4 py-3 flex-row items-center">
              <Text className="text-sm mr-3" style={{ color: colors.foreground }}>
                {t('settings.dimStrength')}
              </Text>
              <Slider
                style={{ flex: 1 }}
                minimumValue={0}
                maximumValue={100}
                step={1}
                value={prefs.dimStrength}
                onValueChange={(v) => setAppPref('dimStrength', Math.round(v))}
                minimumTrackTintColor={pageColors.foreground}
                maximumTrackTintColor={pageColors.neutrals[300]}
                thumbTintColor={pageColors.foreground}
              />
              <Text className="text-sm w-10 text-right" style={{ color: colors.foreground }}>
                {prefs.dimStrength}%
              </Text>
            </View>
          </>
        ) : null}
      </SettingsSection>

      <SettingsSection label={t('settings.language')} icon="Globe" anchor="language">
        <SettingsLinkRow
          icon="Globe"
          label={t('settings.language')}
          value={languageName}
          onPress={() => {
            setCurrentLang(i18nInstance.language);
            setLanguageModalVisible(true);
          }}
        />
        <SettingsAnchor id="auto-translate">
          <AutoTranslateRow />
        </SettingsAnchor>
        <SettingsAnchor id="read-languages">
          <ReadLanguagesRows />
        </SettingsAnchor>
      </SettingsSection>

      {/* Web's Layout rows: which feed a launch opens on, and a way back
          from the filter toggles that stay on as defaults. */}
      <SettingsSection label={t('settings.layout', 'Layout')} icon="LayoutGrid" anchor="default-feed">
        {/* How the menu drawer groups its pages (libs/menuLayout). */}
        <SettingsAnchor id="menu-layout">
          <SettingsLinkRow
            icon="LayoutGrid"
            label={t('settings.menuLayout', 'Menu layout')}
            value={menuLayoutLabel(prefs.menuLayout)}
            onPress={() => setMenuLayoutModalVisible(true)}
          />
        </SettingsAnchor>
        <Divider />
        <SettingsAnchor id="tap-vibration">
          <TapVibrationRow />
        </SettingsAnchor>
        <Divider />
        <SettingsLinkRow
          icon="House"
          label={t('settings.defaultFeed', 'Default feed')}
          value={feedLabel(defaultFeed)}
          onPress={() => setFeedModalVisible(true)}
        />
        <Divider />
        <SettingsAnchor id="feed-toggles">
          <SettingsLinkRow
            icon="Filter"
            label={t('settings.feedToggles', 'Reset feed filters')}
            value={savedToggles ? t('settings.reset', 'Reset') : undefined}
            disabled={!savedToggles}
            onPress={() => {
              resetFeedToggles();
              toastSuccess(t('settings.feedTogglesCleared', 'Feed toggles reset'));
            }}
          />
        </SettingsAnchor>
        <Divider />
        {/* Bento cards or a thin line between feed posts (libs/feedSeparator). */}
        <SettingsAnchor id="feed-separator">
          <SettingsLinkRow
            icon="Minus"
            label={`${t('settings.feedSeparatorBento', 'Bento cards')} / ${t('settings.feedSeparatorLine', 'Thin line')}`}
            description={`${t('nav.home', 'Home')} · ${t('settings.messages', 'Messages')}`}
            value={separatorOptions.find((o) => o.value === prefs.feedSeparator)?.label}
            onPress={() => setSeparatorModalVisible(true)}
          />
        </SettingsAnchor>
        <Divider />
        {/* Creators' text-post backdrops on Home too (libs/feed-post-bg-setting). */}
        <SettingsAnchor id="feed-post-backgrounds">
          <FeedPostBgRow />
        </SettingsAnchor>
        <Divider />
        {/* What a double tap on a post sends; holding still opens the picker. */}
        <SettingsAnchor id="double-tap-reaction">
          <SettingsLinkRow
            icon="Heart"
            label={t('settings.doubleTapReaction')}
            value={doubleTapOptions.find((o) => o.value === prefs.doubleTapReaction)?.label}
            onPress={() => setDoubleTapModalVisible(true)}
          />
        </SettingsAnchor>
        <Divider />
        {/* Christmas snow, lights and icons; off by default, gone after 30 December (libs/christmasDecor). */}
        {isChristmasDecorSeason(new Date()) ? (
          <>
            <SettingsAnchor id="christmas-decor">
              <View pointerEvents="none" style={{ height: 8, marginTop: 18, marginBottom: 16, opacity: prefs.christmasDecor ? 1 : 0.4 }}>
                <XmasPillDecor radius={0} ink={pageColors.foreground} />
              </View>
              <SettingsToggleRow
                icon="Gift"
                label={t('settings.christmasDecor')}
                value={prefs.christmasDecor}
                onValueChange={(v) => setAppPref('christmasDecor', v)}
              />
            </SettingsAnchor>
            <Divider />
          </>
        ) : null}
        {/* The way back from the fireworks button on Home, on phones that ask for less motion. */}
        {newYear && fireworks.device ? (
          <>
            <SettingsToggleRow
              icon="Rocket"
              label={t('newYearMotion.setting')}
              value={!fireworks.still}
              onValueChange={setNewYearMotion}
            />
            <Divider />
          </>
        ) : null}
        {/* Post Share button glyph (libs/shareIconStyle). */}
        <SettingsAnchor id="share-icon">
          <SettingsLinkRow
            icon="Share2"
            label={t('settings.shareIcon', 'Share icon')}
            value={shareIconOptions.find((o) => o.value === prefs.shareIconStyle)?.label}
            onPress={() => setShareIconModalVisible(true)}
          />
        </SettingsAnchor>
        <Divider />
        <SettingsAnchor id="bottom-bar-colour">
          <SettingsLinkRow
            icon="Palette"
            label={t('settings.navBarColour', 'Bottom bar colour')}
            value={navColourOptions.find((o) => o.value === prefs.navBarColour)?.label}
            onPress={() => setNavColourModalVisible(true)}
          />
        </SettingsAnchor>
        <Divider />
        <SettingsAnchor id="bottom-bar-icons">
          <SettingsLinkRow icon="Grip" label={t('settings.navIcons', 'Bottom bar icons')} onPress={() => setNavIconsVisible(true)} />
        </SettingsAnchor>
        <Divider />
        {/* Scroller and Immersive always move by five, so there it shows on and locked. */}
        <SettingsAnchor id="bottom-bar-fives">
          <SettingsToggleRow
            icon="ArrowLeftRight"
            label={t('settings.navFives', 'Bottom bar moves five buttons per swipe')}
            value={prefs.navFives || barAlwaysFives}
            disabled={barAlwaysFives}
            onValueChange={(v) => setAppPref('navFives', v)}
          />
        </SettingsAnchor>
        <Divider />
        {Platform.OS !== 'android' && (
          <>
            <SettingsAnchor id="bottom-bar-shrink">
              <SettingsToggleRow
                icon="House"
                label={t('settings.navShrink', 'Shrink bottom bar on scroll')}
                value={prefs.navShrink}
                onValueChange={(v) => setAppPref('navShrink', v)}
              />
            </SettingsAnchor>
            <Divider />
          </>
        )}
        <SettingsAnchor id="bottom-bar-middle">
          <SettingsLinkRow
            icon={navCentre === 'riftn' ? (
              <Image source={require('../../assets/web-icons/dehub-mark.png')} resizeMode="contain"
                style={{ width: 16, height: 20, tintColor: colors.foreground }} />
            ) : navCentre === 'camera' ? 'Camera' : 'Plus'}
            label={t('settings.navCentre', 'Middle button')}
            value={navCentreOptions.find((o) => o.value === navCentre)?.label}
            onPress={() => setNavCentreModalVisible(true)}
          />
        </SettingsAnchor>
        {isSignedIn && <>
          <Divider />
          <SettingsAnchor id="home-swipe-create">
            <SettingsToggleRow icon="Camera"
              label={theme === 'scroller' ? t('settings.swipeLive', 'Swipe right on Home for Go Live') : t('settings.swipeCamera', 'Swipe right on Home for Camera')}
              value={prefs.homeSwipeCreate}
              onValueChange={(v) => setAppPref('homeSwipeCreate', v)} />
          </SettingsAnchor>
        </>}
        <Divider />
        {/* How a post you just sent lands at the top of Home (libs/postLanding). */}
        <SettingsAnchor id="post-landing">
          <SettingsLinkRow
            icon="WandSparkles"
            label={t('settings.postLanding', 'After you post')}
            value={landingLabel(prefs.postLanding)}
            onPress={() => setLandingModalVisible(true)}
          />
        </SettingsAnchor>
        <Divider />
        {/* Chat text size, also the Aa button in chats (libs/chatTextSize). */}
        <SettingsAnchor id="chat-text-size">
          <SettingsLinkRow
            icon="MessageCircle"
            label={t('settings.chatTextSize', 'Chat text size')}
            value={chatTextLabels[prefs.chatTextSize]}
            onPress={() => setChatTextModalVisible(true)}
          />
        </SettingsAnchor>
        <Divider />
        {/* People's colours in Public Chat and your own (the sheet the chat's menu opens too). */}
        <SettingsAnchor id="chat-people-colours">
          <SettingsLinkRow
            icon="Palette"
            label={t('chatBubble.publicTitle')}
            value={chatColourLabels[chatColour]}
            onPress={() => setChatColoursVisible(true)}
          />
        </SettingsAnchor>
        <Divider />
        {/* Your own lines in Public Chat on a bubble, like private chats. */}
        <SettingsAnchor id="chat-own-bubble">
          <SettingsToggleRow
            icon="MessageSquare"
            label={t('settings.chatOwnBubble', 'Bubbles for my messages in Public Chat')}
            value={prefs.chatOwnBubble}
            onValueChange={(v) => setAppPref('chatOwnBubble', v)}
          />
        </SettingsAnchor>
        <Divider />
        {/* Messages tabs as filled pills, round unread counts (web's same switch). */}
        <SettingsAnchor id="messages-pills">
          <SettingsToggleRow
            icon="MessageCircle"
            label={t('settings.messagesPills', 'Pill tabs in Messages')}
            value={prefs.messagesPills}
            onValueChange={(v) => setAppPref('messagesPills', v)}
          />
        </SettingsAnchor>
        <Divider />
        {/* Saved answer to "Delete message?" (libs/chatDeleteChoice), also the
            "Remember my choice" tick in the delete sheet. */}
        <SettingsAnchor id="chat-delete-choice">
          <SettingsLinkRow
            icon="Trash2"
            label={t('settings.chatDeleteChoice', 'When you delete a message')}
            value={deleteChoiceOptions.find((o) => o.value === prefs.chatDeleteChoice)?.label}
            onPress={() => setDeleteChoiceVisible(true)}
          />
        </SettingsAnchor>
        <Divider />
        {/* How a reaction moves when it lands in a chat (components/ChatReactions). Same choice as web. */}
        <SettingsAnchor id="chat-reaction-style">
          <SettingsLinkRow
            icon="SmilePlus"
            label={t('settings.chatReactionStyle', 'Reactions in chat')}
            value={reactionStyleOptions.find((o) => o.value === prefs.chatReactionStyle)?.label}
            onPress={() => setReactionStyleVisible(true)}
          />
        </SettingsAnchor>
      </SettingsSection>

      <SettingsSection label={t('settings.media')} icon="Play" anchor="media">
        <SettingsToggleRow
          icon="Play"
          label={t('settings.autoPlay')}
          value={prefs.autoplay}
          onValueChange={(v) => setAppPref('autoplay', v)}
        />
        <Divider />
        <SettingsToggleRow
          icon="Gauge"
          label={t('settings.dataSaver')}
          value={dataSaverPref === 'on'}
          onValueChange={(v) => setDataSaverPref(v ? 'on' : 'auto')}
        />
        <Divider />
        {/* Feed thumbnails, grid tiles and avatars are normally fetched at the
            size they render at. Fullscreen and zoomable views always use the
            original regardless of this switch — this is for anyone who would
            rather spend the bytes than accept a resize anywhere at all. */}
        <SettingsToggleRow
          icon="Image"
          label={t('settings.highQualityImages')}
          value={highQuality}
          onValueChange={setHighQualityImages}
        />
        <Divider />
        {/* Account-level and shared with web: off hides the Shorts tab and the
            Shorts carousels on Home. */}
        <SettingsAnchor id="shorts">
          <SettingsToggleRow
            icon="Shorts"
            label={t('settings.shortsEnabled', 'Show Shorts')}
            value={shortsEnabled}
            onValueChange={(v) => void setShortsEnabled(v)}
            disabled={savingShorts}
          />
        </SettingsAnchor>
        <Divider />
        <SettingsToggleRow
          icon="Hand"
          label={t('settings.leftHanded')}
          value={prefs.leftHanded}
          onValueChange={(v) => setAppPref('leftHanded', v)}
        />
        <Divider />
        {/* Changing speed on a video pins that speed to its creator (see
            libs/video-preferences.ts), which is what makes 1.5× on one channel
            and 1× on another stick. That is invisible once set, so the count
            and a way back live here. */}
        <SettingsLinkRow
          icon="Gauge"
          label={t('settings.channelSpeed', 'Playback speed per channel')}
          description={
            channelSpeedCount === 0
              ? t(
                  'settings.channelSpeedNone',
                  'Change the speed while watching someone and it stays that way for their videos.',
                )
              : t('settings.channelSpeedCount', {
                  defaultValue: 'Channels with their own speed: {{count}}',
                  count: channelSpeedCount,
                })
          }
          value={channelSpeedCount === 0 ? undefined : t('settings.reset', 'Reset')}
          disabled={channelSpeedCount === 0}
          onPress={resetChannelSpeeds}
        />
      </SettingsSection>

      {chatColoursVisible ? <ChatBubbleColorSheet chatId={PUBLIC_CHAT_BUBBLE_ID} visible onClose={() => setChatColoursVisible(false)} /> : null}
      <NavIconsSheet visible={navIconsVisible} onClose={() => setNavIconsVisible(false)} />
      <ChatTextSizePicker visible={chatTextModalVisible} onClose={() => setChatTextModalVisible(false)} />

      <SettingsOptionModal
        visible={deleteChoiceVisible}
        onClose={() => setDeleteChoiceVisible(false)}
        title={t('settings.chatDeleteChoice', 'When you delete a message')}
        value={prefs.chatDeleteChoice}
        options={deleteChoiceOptions}
        onSelect={(value) => {
          if (isChatDeleteChoice(value)) setAppPref('chatDeleteChoice', value);
        }}
      />

      <SettingsOptionModal
        visible={reactionStyleVisible}
        onClose={() => setReactionStyleVisible(false)}
        title={t('settings.chatReactionStyle', 'Reactions in chat')}
        value={prefs.chatReactionStyle}
        options={reactionStyleOptions}
        onSelect={(value) => {
          if (isChatReactionStyle(value)) setAppPref('chatReactionStyle', value);
        }}
      />

      <SettingsOptionModal
        visible={separatorModalVisible}
        onClose={() => setSeparatorModalVisible(false)}
        title={`${t('settings.feedSeparatorBento', 'Bento cards')} / ${t('settings.feedSeparatorLine', 'Thin line')}`}
        value={prefs.feedSeparator}
        options={separatorOptions}
        onSelect={(value) => {
          if (isFeedSeparator(value)) setAppPref('feedSeparator', value);
        }}
      />

      <SettingsOptionModal
        visible={shareIconModalVisible}
        onClose={() => setShareIconModalVisible(false)}
        title={t('settings.shareIcon', 'Share icon')}
        value={prefs.shareIconStyle}
        options={shareIconOptions}
        onSelect={(value) => {
          if (isShareIconStyle(value)) setAppPref('shareIconStyle', value);
        }}
      />

      <SettingsOptionModal
        visible={doubleTapModalVisible}
        onClose={() => setDoubleTapModalVisible(false)}
        title={t('settings.doubleTapReaction')}
        value={prefs.doubleTapReaction}
        options={doubleTapOptions}
        onSelect={(value) => {
          const reaction = asReaction(value);
          if (reaction && isPositiveReaction(reaction)) setAppPref('doubleTapReaction', reaction);
        }}
      />

      <SettingsOptionModal
        visible={navColourModalVisible}
        onClose={() => setNavColourModalVisible(false)}
        title={t('settings.navBarColour', 'Bottom bar colour')}
        value={prefs.navBarColour}
        options={navColourOptions}
        onSelect={(value) => {
          if (value === 'theme' || value === 'gold' || value === 'badge') setAppPref('navBarColour', value);
        }}
      />

      <SettingsOptionModal
        visible={navCentreModalVisible}
        onClose={() => setNavCentreModalVisible(false)}
        title={t('settings.navCentre', 'Middle button')}
        value={navCentre}
        options={navCentreOptions}
        onSelect={(value) => {
          if (value === 'riftn' || value === 'plus' || value === 'camera') setAppPref('navCentre', value);
        }}
      />

      <SettingsOptionModal
        visible={landingModalVisible}
        onClose={() => setLandingModalVisible(false)}
        title={t('settings.postLanding', 'After you post')}
        value={prefs.postLanding}
        options={POST_LANDING_STYLES.map((style) => ({
          value: style,
          label: landingLabel(style),
        }))}
        onSelect={(value) => {
          if (isPostLandingStyle(value)) setAppPref('postLanding', value);
        }}
        maxHeight="70%"
      />

      <SettingsOptionModal
        visible={menuLayoutModalVisible}
        onClose={() => setMenuLayoutModalVisible(false)}
        title={t('settings.menuLayout', 'Menu layout')}
        value={prefs.menuLayout}
        options={MENU_LAYOUTS.map((layout) => ({
          value: layout,
          label: menuLayoutLabel(layout),
        }))}
        onSelect={(value) => {
          if (!isMenuLayout(value)) return;
          setAppPref('menuLayout', value);
          // The phone browser reads the same account key (web lib/menu-layout).
          const wallet = ((user?.walletAddress || user?.address || '') as string).toLowerCase();
          if (wallet) saveAccountPrefs(wallet, { [MENU_LAYOUT_PREF_KEY]: value }).catch(() => { /* the device copy stands */ });
        }}
        maxHeight="70%"
      />

      <SettingsOptionModal
        visible={feedModalVisible}
        onClose={() => setFeedModalVisible(false)}
        title={t('settings.defaultFeed', 'Default feed')}
        value={defaultFeed}
        options={FEED_TAB_ORDER.map((tab) => ({ value: tab, label: feedLabel(tab) }))}
        onSelect={(value) => {
          setDefaultFeed(value as AppFeedTab);
          setDefaultFeedTab(value as AppFeedTab);
        }}
        maxHeight="70%"
      />

      <LanguageSelectModal
        visible={languageModalVisible}
        onClose={() => {
          setLanguageModalVisible(false);
          setCurrentLang(i18nInstance.language);
        }}
      />
    </SettingsScrollView>
  );
};

export default AppearancePanel;
