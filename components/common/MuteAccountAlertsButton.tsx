import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { StoredProfile } from '../../libs/profiles';
import { toastSuccess } from '../../libs/toast';
import { setAccountMuted, useAccountMuted } from '../../services/push/device-accounts';
import Icon from '../ui/Icon';
import { personName, personHandle } from "../../libs/person-name";

/**
 * Bell beside an account in the switcher: every signed-in account sends its
 * alerts to this phone, and this keeps one of them quiet here.
 */
export default function MuteAccountAlertsButton({ profile, disabled }: {
  profile: StoredProfile;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const muted = useAccountMuted(profile.address);
  const name = personHandle(profile, personName(profile));

  const toggle = () => {
    setAccountMuted(profile.address, !muted);
    toastSuccess(
      muted
        ? t('settings.accountAlertsOn', { name, defaultValue: 'Alerts for {{name}} are on' })
        : t('settings.accountAlertsOff', { name, defaultValue: 'Alerts for {{name}} are off on this phone' }),
    );
  };

  return (
    <TouchableOpacity
      accessibilityRole="switch"
      accessibilityState={{ checked: !muted, disabled: !!disabled }}
      accessibilityLabel={muted
        ? t('settings.unmuteAccountAlerts', { name, defaultValue: 'Turn on alerts for {{name}}' })
        : t('settings.muteAccountAlerts', { name, defaultValue: 'Mute alerts for {{name}}' })}
      disabled={disabled}
      onPress={toggle}
      activeOpacity={0.85}
      style={styles.button}
      testID={`mute-account-${profile.username || profile.address}`}
    >
      <Icon name={muted ? 'BellOff' : 'Bell'} size={17} color={muted ? '#71717A' : '#A1A1AA'} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
