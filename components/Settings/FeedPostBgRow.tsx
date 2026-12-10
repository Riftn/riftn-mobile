import React, { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsToggleRow } from './SettingsPrimitives';
import { feedPostBgEnabled, setFeedPostBgEnabled, subscribeFeedPostBg } from '../../libs/feed-post-bg-setting';

/** Show creators' text-post backgrounds on Home, not only on their profile. Off by default. */
const FeedPostBgRow: React.FC = () => {
  const { t } = useTranslation();
  const on = useSyncExternalStore(subscribeFeedPostBg, feedPostBgEnabled);
  return (
    <SettingsToggleRow
      icon="Images"
      label={t('feedPostBg.title', { defaultValue: 'Post backgrounds in feeds' })}
      description={t('feedPostBg.desc', { defaultValue: 'Show the background a creator picked for their text posts on Home and other feeds, not just on their profile.' })}
      value={on}
      onValueChange={setFeedPostBgEnabled}
    />
  );
};

export default React.memo(FeedPostBgRow);
