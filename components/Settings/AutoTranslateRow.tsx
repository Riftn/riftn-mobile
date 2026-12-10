import React, { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsToggleRow } from './SettingsPrimitives';
import { autoTranslateEnabled, subscribeAutoTranslate } from '../../libs/auto-translate-setting';
import { switchAutoTranslate } from '../ui/AutoTranslateOffToast';

/**
 * Auto-translate on or off for this device. On by default. Off leaves posts,
 * comments and chats as written; Translate stays on each one. Same key as
 * web's Settings > Appearance > Auto-translate.
 */
const AutoTranslateRow: React.FC = () => {
  const { t } = useTranslation();
  const on = useSyncExternalStore(subscribeAutoTranslate, autoTranslateEnabled);
  return (
    <SettingsToggleRow
      icon="Languages"
      label={t('autoTranslate.title', { defaultValue: 'Auto-translate' })}
      description={t('autoTranslate.desc', { defaultValue: 'Translate posts, comments and chats into your language by themselves. When off, tap Translate on any one you want.' })}
      value={on}
      onValueChange={(next) => { void switchAutoTranslate(next); }}
    />
  );
};

export default React.memo(AutoTranslateRow);
