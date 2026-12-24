import React, { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsToggleRow } from './SettingsPrimitives';
import { setTapVibrationEnabled, subscribeTapVibration, tapVibrationEnabled } from '../../libs/haptics';

/**
 * The short buzz on the bottom bar and other taps, on or off for this device.
 * On by default.
 */
const TapVibrationRow: React.FC = () => {
  const { t } = useTranslation();
  const on = useSyncExternalStore(subscribeTapVibration, tapVibrationEnabled);
  return (
    <SettingsToggleRow
      icon="Smartphone"
      label={t('settings.tapVibration')}
      description={t('settings.tapVibrationDesc')}
      value={on}
      onValueChange={setTapVibrationEnabled}
    />
  );
};

export default React.memo(TapVibrationRow);
