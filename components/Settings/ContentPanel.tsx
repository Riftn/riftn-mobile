/**
 * Content panel — mirrors web's `ContentSettings`
 * (dehubweb src/pages/app/SettingsPage.tsx).
 *
 * The default post visibility is set in `PrivacySettingsScreen`. To avoid two
 * controls writing the same field, this panel shows it as a read-only summary
 * pointing there.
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
import { useAgeCheckStatus } from '../../hooks/useAgeCheckStatus';
import { useMatureContent } from '../../hooks/useMatureContent';
import { MATURE_CONTENT_ENABLED } from '../../config/storefront';
import { useKidsMode } from '../../hooks/useKidsMode';
import KidsModePad from './KidsModePad';
import MatureAgeSheet from './MatureAgeSheet';
import PostingChainSetting from './PostingChainSetting';

const ContentPanel: React.FC<{ onOpenPrivacy: () => void; defaultPostVisibility: string }> = ({
  onOpenPrivacy,
  defaultPostVisibility,
}) => {
  const { t } = useTranslation();
  const { storiesEnabled, canChange, setStoriesEnabled } = useStoriesEnabled();
  const todayHidden = useTodayBarHidden();
  const prefs = useAppPrefs();
  const { showMatureContent, turnOffMatureContent } = useMatureContent();
  const { data: ageCheck } = useAgeCheckStatus(MATURE_CONTENT_ENABLED && !showMatureContent);
  const [ageOpen, setAgeOpen] = React.useState(false);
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
          label={t('settings.matureContent', 'Show mature content')}
          description={!showMatureContent && ageCheck?.status === 'review' ? t('ageCheck.waiting', 'We are checking your ID. You will get a notification when it is done.') : t(
            'settings.matureContentDesc',
            'Include adult and graphic posts in your feeds, and drop the warning on ones you already see. Off by default.',
          )}
          value={showMatureContent}
          // The switch moves once the date of birth is confirmed, not on the tap that asks for it.
          onValueChange={(on) => { if (on) setAgeOpen(true); else void turnOffMatureContent(); }}
        />
        <MatureAgeSheet visible={ageOpen} onClose={() => setAgeOpen(false)} />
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
          label={t('settings.showStories', 'Show stories on Home')}
          value={storiesEnabled}
          disabled={!canChange}
          onValueChange={setStoriesEnabled}
        />
        <Divider />
        <SettingsToggleRow
          icon="Eye"
          label={t('settings.todayBar', 'Show What’s on today?')}
          value={!todayHidden}
          onValueChange={shown => setTodayBarHidden(!shown)}
        />
        <Divider />
        <SettingsToggleRow
          icon="EyeOff"
          label={t('settings.hideWatched', 'Hide watched videos')}
          value={prefs.hideWatched}
          onValueChange={(v) => setAppPref('hideWatched', v)}
        />
        <Divider />
        <SettingsToggleRow
          icon="EyeOff"
          label={t('settings.hidePolitics', 'Hide politics and war')}
          value={prefs.hidePolitics}
          onValueChange={(v) => setAppPref('hidePolitics', v)}
        />
        <Divider />
        <SettingsToggleRow
          icon="Images"
          label={t('settings.shortsPhotos', 'Photos with music in Shorts')}
          value={prefs.shortsPhotos}
          onValueChange={(v) => setAppPref('shortsPhotos', v)}
        />
        <Divider />
        <SettingsToggleRow
          icon="Maximize"
          label={t('settings.shortsWhole', 'Show the whole video in Shorts')}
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
          label={t('settings.skipSegments', 'Skip sponsors and intros')}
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
