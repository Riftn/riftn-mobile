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
      <View className="px-5 pt-4 pb-3 border-b border-white/10">
        <Text className="text-white font-bold text-base">{t('hiddenAccounts.title')}</Text>
        <Text className="text-theme-neutrals-400 text-xs mt-1">{t('hiddenAccounts.desc')}</Text>
      </View>
      <View className="px-4 pt-2 pb-6">
        <SettingsLinkRow
          icon="VolumeX"
          label={t('settings.mutedAccounts')}
          description={t('settings.mutedAccountsRowDesc')}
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
