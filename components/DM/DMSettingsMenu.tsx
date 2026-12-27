import MessageSurface from "../DM/MessageSurface";
import React from 'react';
import { Modal, ScrollView, TouchableOpacity, View, Text, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../context/ThemeContext';

export type DMSettingsMenuProps = {
  visible: boolean;
  onClose: () => void;
  /** Left out where a + button already starts a chat. */
  onNewDM?: () => void;
  /** Messages screen: the one menu also holds tabs, select and refresh. */
  onNewTab?: () => void;
  onEditTabs?: () => void;
  onSelect?: () => void;
  onRefresh?: () => void;
  /** Opens the all-chats bubble colour picker. */
  onBubbleColor?: () => void;
  /** Distance from the safe area top to the menu. */
  offsetTop?: number;
  onOpenDmSettings: () => void;
  dnd: boolean;
  onToggleDnd?: () => void;
  dndDisabled: boolean;
  refreshing: boolean;
  picking: boolean;
  onTextSize: () => void;
};

const DMSettingsMenu: React.FC<DMSettingsMenuProps> = ({
  visible,
  onClose,
  onNewDM,
  onOpenDmSettings,
  dnd,
  onToggleDnd, dndDisabled, refreshing, picking, onTextSize,
  onNewTab,
  onEditTabs,
  onSelect,
  onRefresh,
  onBubbleColor,
  offsetTop = 56,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { skin, isLight } = useAppTheme();
  // Icons match the labels. hsla() on light: System Light turns plain dark
  // greys around, which left these icons near-white on the pale panel.
  const ink = isLight ? 'hsla(240,4%,16%,1)' : '#E5E7EB';
  // Stays mounted so closing fades the menu out instead of dropping it.
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <TouchableOpacity
        activeOpacity={1}
      accessible={false}
        onPress={onClose}
        // A plain scrim, not `dark-surface`: that kept the white labels white
        // inside the pale System Light panel, so the menu read as blank.
        className="flex-1"
        style={Platform.OS === 'android' ? undefined : { backgroundColor: 'rgba(0,0,0,0.4)' }}
      >
        <View
          style={[{ top: insets.top + offsetTop }, Platform.OS === 'android' && skin && { ...skin.card, backgroundColor: skin.page }]}
          className="absolute right-3 w-60 max-h-[75%] rounded-xl overflow-hidden"
        >
          <MessageSurface radius={12} />
          <ScrollView bounces={false}>
            {([
              onNewDM && { key: 'dm', icon: 'chatbox-ellipses-outline', label: t('dm.newDm'), onPress: onNewDM },
              onNewTab && { key: 'tab', icon: 'add', label: t('chatTabs.new', { defaultValue: 'New tab' }), onPress: onNewTab },
              onEditTabs && { key: 'tabs', icon: 'albums-outline', label: t('chatTabs.edit', { defaultValue: 'Edit tabs' }), onPress: onEditTabs },
              onSelect && { key: 'select', icon: 'checkmark-done-outline', label: picking ? t('chatBulk.cancel') : t('chatBulk.select', { defaultValue: 'Select chats' }), onPress: onSelect },
              onRefresh && { key: 'refresh', icon: 'refresh', label: t('dao.refresh'), onPress: onRefresh },
              { key: 'size', icon: 'text-outline', label: t('chatTextSize.title'), onPress: onTextSize },
              onBubbleColor && { key: 'bubble', icon: 'color-palette-outline', label: t('chatBubble.title'), onPress: onBubbleColor },
            ].filter(Boolean) as { key: string; icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }[]).map((row) => (
              <React.Fragment key={row.key}>
                <TouchableOpacity
                  testID={`dm-menu-${row.key}`}
                  className="flex-row items-center px-3 py-3 active:opacity-70"
                  disabled={row.key === 'refresh' && refreshing}
                  accessibilityState={{ disabled: row.key === 'refresh' && refreshing, busy: row.key === 'refresh' && refreshing }}
                  onPress={row.onPress}
                  accessibilityRole="button"
                >
                  <Ionicons name={row.icon} size={18} color={ink} />
                  <Text className="ml-2 flex-1 text-theme-neutrals-100 text-sm">{row.label}</Text>
                </TouchableOpacity>
                <View className="h-[1px] bg-theme-neutrals-700/60" />
              </React.Fragment>
            ))}
            <TouchableOpacity
              className="flex-row items-center px-3 py-3 active:opacity-70"
              onPress={onOpenDmSettings}
              accessibilityRole="button"
            >
              <Ionicons name="options-outline" size={18} color={ink} />
              <Text className="ml-2 flex-1 text-theme-neutrals-100 text-sm">{t('dm.dmSettings')}</Text>
            </TouchableOpacity>
            {onToggleDnd && (
              <>
                <View className="h-[1px] bg-theme-neutrals-700/60" />
                <TouchableOpacity
                  className="flex-row items-center px-3 py-3 active:opacity-70"
                  onPress={onToggleDnd}
                  disabled={dndDisabled}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: dnd, disabled: dndDisabled }}
                  accessibilityLabel={t('settings.doNotDisturb')}
                >
                  <Ionicons name={dnd ? 'moon' : 'moon-outline'} size={18} color={ink} />
                  <Text className="ml-2 flex-1 text-theme-neutrals-100 text-sm">{t('settings.doNotDisturb')}</Text>
                  {dnd && <Ionicons name="checkmark" size={18} color={ink} />}
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </View>
      </TouchableOpacity>
    </Modal>
  );
};

export default DMSettingsMenu;
