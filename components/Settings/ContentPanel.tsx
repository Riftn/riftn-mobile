/**
 * Content panel — mirrors web's `ContentSettings`
 * (dehubweb src/pages/app/SettingsPage.tsx).
 *
 * Web ships this whole tab as `comingSoon` switches with no persistence except
 * the default-post-visibility select, which lives on the Privacy tab there and
 * is already implemented in `PrivacySettingsScreen` here. To avoid two
 * controls writing the same field, this panel shows the visibility as a
 * read-only summary pointing at Privacy, and keeps the filters device-local so
 * the toggles at least remember themselves.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  SettingsSection,
  SettingsToggleRow,
  SettingsLinkRow,
  Divider,
} from './SettingsPrimitives';
import { SettingsScrollView } from './SettingsAnchor';
import { useStoriesEnabled } from '../../hooks/useStoriesEnabled';
import { setTodayBarHidden, useTodayBarHidden } from '../../libs/today-bar';
import { useAppPrefs, setAppPref } from '../../hooks/useAppPrefs';
import { useMatureContent } from '../../hooks/useMatureContent';
import { MATURE_CONTENT_ENABLED } from '../../config/storefront';
import { useKidsMode } from '../../hooks/useKidsMode';
import KidsModePad from './KidsModePad';
import PostingChainSetting from './PostingChainSetting';

const ContentPanel: React.FC<{ onOpenPrivacy: () => void; defaultPostVisibility: string }> = ({
  onOpenPrivacy,
  defaultPostVisibility,
}) => {
  const { t } = useTranslation();
  const { storiesEnabled, canChange, setStoriesEnabled } = useStoriesEnabled();
  const todayHidden = useTodayBarHidden();
  const prefs = useAppPrefs();
  const { showMatureContent, setShowMatureContent, saving: savingMature } = useMatureContent();
  const { isKidsMode, enable: enableKids, disable: disableKids, saving: savingKids } = useKidsMode();
  const [kidsPadOpen, setKidsPadOpen] = React.useState(false);

  return (
    <SettingsScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 40 }}>
      <SettingsSection
        label={t('settings.postSettings')}
        icon="FileText"
        className="mt-4"
        anchor="post-settings"
      >
        <PostingChainSetting />
        <Divider />
        <SettingsLinkRow
          icon="Globe"
          label={t('settings.defaultPostVisibility')}
          value={
            defaultPostVisibility === 'private' ? t('settings.private') : t('settings.public')
          }
          onPress={onOpenPrivacy}
        />
        <Divider />
        <SettingsToggleRow
          icon="Save"
          label={t('settings.autoSaveDrafts')}
          info={t('settings.autoSaveDraftsDesc')}
          value={prefs.autoSaveDrafts}
          onValueChange={(v) => setAppPref('autoSaveDrafts', v)}
        />
      </SettingsSection>

      <SettingsSection label={t('settings.contentFiltering')} icon="Funnel" anchor="content-filtering">
        {/* One real switch replaces three device-local ones that filtered
            nothing. "Filter explicit content" and "Content warnings" were this
            same setting worded twice, and are what this one does when it is
            off. Account-level, so it follows the reader onto web. */}
        {/* Absent from the App Store build: the API never serves a mature post
            to it, so a switch here would promise something it cannot do. */}
        {MATURE_CONTENT_ENABLED && (
        <>
        <SettingsToggleRow
          icon="EyeOff"
          label={t('settings.matureContent', 'Show Mature Content')}
          description={t(
            'settings.matureContentDesc',
            'Include adult and graphic posts in your feeds, and drop the warning on ones you already see. Off by default.',
          )}
          value={showMatureContent}
          onValueChange={setShowMatureContent}
          disabled={savingMature}
        />
        <Divider />
        {/* Only means something once mature posts are let in. */}
        {showMatureContent && (
        <>
        <SettingsToggleRow
          icon="ShieldAlert"
          label={t('settings.matureWarning', 'Warn me before mature posts')}
          description={t(
            'settings.matureWarningDesc',
            'Keep mature posts in your feeds, but cover each one until you tap to see it.',
          )}
          value={prefs.matureWarning}
          onValueChange={(v) => setAppPref('matureWarning', v)}
        />
        <Divider />
        </>
        )}
        </>
        )}
        {/* Kids Mode: the only setting in the app that needs a PIN to undo.
            Beside the mature switch because both answer "what may this account
            be shown", but not the same kind of control — that one widens what
            one reader sees and is theirs to flip back, this narrows the whole
            app to posts published for children and turning it off is the thing
            being protected.

            Present on the App Store build too, unlike the row above: this one
            only ever narrows what the API serves, so there is nothing for it to
            promise that the build cannot do. */}
        <SettingsToggleRow
          icon="Baby"
          label={t('settings.kidsMode', 'Kids Mode')}
          description={t(
            'settings.kidsModeDesc',
            'Shows only posts published for children, everywhere. A PIN turns it back off.',
          )}
          value={isKidsMode}
          // Never a bare toggle: the pad decides, and the switch only moves
          // once the server has agreed. A switch that silently drops a device
          // out of Kids Mode is the failure this feature exists to prevent.
          onValueChange={() => setKidsPadOpen(true)}
          disabled={savingKids}
        />
        <Divider />
        {/* Device-local, and deliberately off by default: a feed that quietly
            drops what you have already seen is the wrong surprise to hand
            someone who never asked for it. Only videos and shorts are ever
            hidden — hooks/useWatchedVideos explains why a watch record on an
            image means something else entirely. */}
        <SettingsToggleRow
          icon="Eye"
          label={t('settings.showStories', 'Show Stories on Home')}
          value={storiesEnabled}
          disabled={!canChange}
          onValueChange={setStoriesEnabled}
        />
        <Divider />
        <SettingsToggleRow
          icon="Eye"
          label={t('settings.todayBar', 'Show What’s on today?')}
          info={t('settings.todayBarDesc', 'Swipe the bar to change its background. Hold it to choose a style or hide it.')}
          value={!todayHidden}
          onValueChange={shown => setTodayBarHidden(!shown)}
        />
        <Divider />
        <SettingsToggleRow
          icon="EyeOff"
          label={t('settings.hideWatched', 'Hide Watched Videos')}
          info={t(
            'settings.hideWatchedDesc',
            'Keep videos you have already played out of your feeds. Off by default.',
          )}
          value={prefs.hideWatched}
          onValueChange={(v) => setAppPref('hideWatched', v)}
        />
        <Divider />
        <SettingsToggleRow
          icon="Images"
          label={t('settings.shortsPhotos', 'Photos with music in Shorts')}
          info={t('settings.shortsPhotosDesc', 'Mix photo posts that have a song into Shorts. Turn off to see only videos.')}
          value={prefs.shortsPhotos}
          onValueChange={(v) => setAppPref('shortsPhotos', v)}
        />
        <Divider />
        <SettingsToggleRow
          icon="Maximize"
          label={t('settings.shortsWhole', 'Show the whole video in Shorts')}
          info={t('settings.shortsWholeDesc', 'On phones, tall videos fill the screen and the sides can get cut off. Turn on to see the full picture with a soft edge around it.')}
          value={prefs.shortsWhole}
          onValueChange={(v) => setAppPref('shortsWhole', v)}
        />
        <Divider />
        {/* Off by default, and deliberately so: skipping a sponsor read is a
            decision about someone else's income, so it is one the viewer makes
            rather than one they find has been made for them. Every skip offers
            an undo for the four seconds the toast is up. */}
        <SettingsToggleRow
          icon="FastForward"
          label={t('settings.skipSegments', 'Skip Sponsors And Intros')}
          info={t(
            'settings.skipSegmentsDesc',
            'Jump past sections other viewers have marked as sponsor reads, intros or outros. Every skip can be undone. Off by default.',
          )}
          value={prefs.skipSegments}
          onValueChange={(v) => setAppPref('skipSegments', v)}
        />
      </SettingsSection>

      <KidsModePad
        visible={kidsPadOpen}
        onClose={() => setKidsPadOpen(false)}
        mode={isKidsMode ? 'disable' : 'enable'}
        onSubmit={(pin) => (isKidsMode ? disableKids(pin) : enableKids(pin))}
        busy={savingKids}
      />
    </SettingsScrollView>
  );
};

export default ContentPanel;
