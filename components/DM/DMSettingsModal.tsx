import React from 'react';
import { Text, View, TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import CustomSwitch from '../ui/CustomSwitch';
import SwitchLine from '../ui/SwitchLine';
import GlassModal from '../ui/GlassModal';
import { ButtonLoader } from '../DeHubLoader';
import { KitButton } from '../page/PageKit';
import { useDmPreferences } from '../../hooks/useDmPreferences';
import { DIGITAL_PURCHASES_ENABLED } from '../../config/storefront';

export type DMSettingsModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const Row: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <SwitchLine className="flex-row items-center justify-between py-3" style={{ gap: 12 }}>
    <Text className="flex-1 text-theme-neutrals-100 text-[15px] font-medium">{title}</Text>
    {children}
  </SwitchLine>
);

const DMSettingsModal: React.FC<DMSettingsModalProps> = ({ open, onOpenChange }) => {
  const { t } = useTranslation();
  const dm = useDmPreferences('components/DM/DMSettingsModal.tsx:fee', open);
  const close = () => onOpenChange(false);

  return (
    <GlassModal surface="theme" visible={open} onClose={close} presentation="center">
      <View className="p-5" style={{ gap: 8 }}>
        <Text className="text-theme-neutrals-100 text-lg font-bold">{t('dm.preferences')}</Text>
        <View>
          <Row title={t('dm.enableDms')}>
            <CustomSwitch accessibilityLabel={t('dm.enableDms')} value={dm.dmsEnabled} onValueChange={dm.setDmsEnabled} />
          </Row>
          <View className="h-[1px] bg-theme-neutrals-700/60" />
          <Row title={t('dm.newPeople')}>
            <CustomSwitch accessibilityLabel={t('dm.newPeople')} value={dm.allowNew} onValueChange={dm.setAllowNew} disabled={!dm.dmsEnabled} />
          </Row>
          {/* Charging per message is a paid feature the App Store build leaves out. */}
          {DIGITAL_PURCHASES_ENABLED && <View className="border-t border-theme-neutrals-700/60 py-3" style={{ gap: 8 }}>
            <Text className="text-theme-neutrals-100 text-[15px] font-medium">{t('dm.messagePrice')}</Text>
            <View className="flex-row items-center" style={{ gap: 8 }}>
              <TextInput
                value={dm.fee}
                onChangeText={dm.onChangeFee}
                onBlur={() => void dm.saveFee()}
                onSubmitEditing={() => void dm.saveFee()}
                returnKeyType="done"
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor="#A6A9AC"
                accessibilityLabel={t('dm.messagePrice')}
                className="flex-1 text-theme-neutrals-100 border border-white/10 bg-white/5 rounded-[12px] px-3 h-11"
              />
              <KitButton label={t('common.save')} disabled={!dm.canSaveFee} onPress={() => void dm.saveFee()} icon={dm.feeSaving ? <ButtonLoader /> : undefined} />
            </View>
          </View>}
        </View>
        <KitButton variant="quiet" label={t('common.close')} onPress={close} />
      </View>
    </GlassModal>
  );
};

export default DMSettingsModal;
