import React from 'react';
import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import GlassModal from '../ui/GlassModal';
import { Divider, SettingsLinkRow } from './SettingsPrimitives';

export type HiddenAccountsList = 'muted' | 'blocked' | 'notInterested';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Opens one list; the sheet closes first so two sheets never stack. */
  onPick: (list: HiddenAccountsList) => void;
  blockedDescription: string;
};

/**
 * Settings > Privacy > Muted, blocked and not interested: one entry for the
 * three lists of people you have hidden or see less of. Matches web's
 * HiddenAccountsSetting.
 */
const HiddenAccountsModal: React.FC<Props> = ({ visible, onClose, onPick, blockedDescription }) => {
  const { t } = useTranslation();
  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent maxHeight="75%" blurIntensity={30}>
      <View className="px-5 pt-4">
        <Text accessibilityRole="header" className="text-white font-bold text-lg">{t('hiddenAccounts.title')}</Text>
      </View>
      <View className="px-1 pt-1 pb-6">
        <SettingsLinkRow
          icon="VolumeX"
          label={t('hidePerson.list')}
          onPress={() => onPick('muted')}
        />
        <Divider />
        <SettingsLinkRow
          icon="Ban"
          label={t('settings.blockedAccounts')}
          description={blockedDescription}
          onPress={() => onPick('blocked')}
        />
        <Divider />
        <SettingsLinkRow
          icon="EyeOff"
          label={t('hiddenAccounts.notInterested')}
          description={t('hiddenAccounts.notInterestedHint')}
          onPress={() => onPick('notInterested')}
        />
      </View>
    </GlassModal>
  );
};

export default HiddenAccountsModal;
