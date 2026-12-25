import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, FlatList, type ListRenderItemInfo } from 'react-native';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import GlassModal from '../ui/GlassModal';
import { SheetScrollView } from '../ui/DraggableSheet';
import PersonAvatar from '../common/PersonAvatar';
import { getNotInterestedAccounts, removeNotInterestedAccount, type NotInterestedAccount } from '../../services/user.service';
import { getAvatarUrl } from '../../libs/misc';
import { toastError } from '../../libs';
import { personName } from '../../libs/person-name';

type Props = { visible: boolean; onClose: () => void };

/**
 * Settings > Privacy > Muted, blocked and not interested > Not interested:
 * the people whose posts you see fewer of. "Show again" brings them back.
 * Nobody is told either way.
 */
const NotInterestedAccountsModal: React.FC<Props> = ({ visible, onClose }) => {
  const { t } = useTranslation();
  const [items, setItems] = useState<NotInterestedAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await getNotInterestedAccounts());
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) void load();
    else { setItems([]); setLoadError(false); }
  }, [visible, load]);

  const showAgain = useCallback(async (item: NotInterestedAccount) => {
    setBusy(item.address);
    try {
      await removeNotInterestedAccount(item.address);
      setItems(prev => prev.filter(i => i.address !== item.address));
    } catch {
      toastError(t('common.tryAgain'));
    } finally {
      setBusy(null);
    }
  }, [t]);

  const renderItem = useCallback(({ item }: ListRenderItemInfo<NotInterestedAccount>) => {
    const avatar = getAvatarUrl(item.avatarImageUrl || '');
    const label = personName(item);
    return (
      <View className="px-4 py-3 border-b border-theme-neutrals-800 flex-row items-center">
        <PersonAvatar person={item} onLeave={onClose} uri={avatar && avatar !== 'default-avatar' ? avatar : undefined} size={36} className="mr-3" name={label} />
        <View className="flex-1 min-w-0 mr-3">
          <Text className="text-white text-sm font-medium" numberOfLines={1}>{label}</Text>
          {item.username && (
            <Text className="text-theme-neutrals-400 text-[11px] mt-0.5" numberOfLines={1}>@{item.username}</Text>
          )}
        </View>
        <TouchableOpacity
          onPress={() => showAgain(item)}
          disabled={busy === item.address}
          activeOpacity={0.8}
          hitSlop={{ top: 8, bottom: 8 }}
          accessibilityRole="button"
          className="bg-theme-neutrals-800 border border-theme-neutrals-700 px-3 py-1.5 rounded-xl"
        >
          {busy === item.address
            ? <ActivityIndicator size="small" color="#F4F4F5" />
            : <Text className="text-white/80 text-xs font-semibold">{t('hiddenAccounts.showAgain')}</Text>}
        </TouchableOpacity>
      </View>
    );
  }, [showAgain, busy, t]);

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent maxHeight="75%" blurIntensity={30}>
      <View className="px-5 pt-4 pb-3 border-b border-white/10">
        <Text className="text-white font-bold text-base">{t('hiddenAccounts.notInterested')}</Text>
        <Text className="text-theme-neutrals-400 text-xs mt-1">{t('hiddenAccounts.notInterestedHint')}</Text>
      </View>
      <View className="p-4 pb-6">
        <View className="bg-theme-neutrals-900 rounded-xl border border-theme-neutrals-800 overflow-hidden" style={{ maxHeight: 400 }}>
          {loading ? (
            <View className="px-4 py-8 items-center justify-center">
              <ActivityIndicator size="small" color="#F4F4F5" />
            </View>
          ) : loadError && items.length === 0 ? (
            <View className="px-4 py-8 items-center justify-center">
              <Icon name="WifiOff" size={32} color="#4b5563" />
              <TouchableOpacity onPress={() => load()} accessibilityRole="button" className="mt-3 px-5 py-2 rounded-xl bg-theme-neutrals-800">
                <Text className="text-theme-neutrals-100 text-sm font-medium">{t('common.tryAgain')}</Text>
              </TouchableOpacity>
            </View>
          ) : items.length === 0 ? (
            <View className="px-4 py-8 items-center justify-center">
              <Icon name="CircleCheck" size={32} color="#4b5563" />
              <Text className="text-theme-neutrals-400 text-sm mt-2">{t('hiddenAccounts.notInterestedEmpty')}</Text>
            </View>
          ) : (
            <FlatList
              renderScrollComponent={(props) => <SheetScrollView {...props} />}
              data={items}
              renderItem={renderItem}
              keyExtractor={(item) => item.address}
            />
          )}
        </View>
        <View className="mt-4 flex-row justify-end">
          <TouchableOpacity onPress={onClose} className="px-4 h-11 rounded-xl bg-theme-neutrals-700 items-center justify-center active:opacity-80">
            <Text className="text-theme-neutrals-100">{t('common.close')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </GlassModal>
  );
};

export default NotInterestedAccountsModal;
