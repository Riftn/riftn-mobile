import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, FlatList, type ListRenderItemInfo } from 'react-native';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import GlassModal from '../ui/GlassModal';
import { SheetScrollView } from '../ui/DraggableSheet';
import PersonAvatar from '../common/PersonAvatar';
import { getMuteList, unmuteUser, type MuteListItem } from '../../services/mute.service';
import { getAvatarUrl } from '../../libs/misc';
import { toastSuccess, toastError } from '../../libs';
import { personName } from "../../libs/person-name";
import { PAGE_LEAD } from '../../libs/pageLead';

export type MutedAccountsModalProps = {
  visible: boolean;
  onClose: () => void;
};

const ITEMS_PER_PAGE = 20;

/**
 * Settings > Privacy > Muted Accounts: everyone you muted from a profile,
 * post or story menu, each with Unmute. Mutes are private, so there is no
 * confirm step: unmuting only brings their posts back into your feeds.
 */
const MutedAccountsModal: React.FC<MutedAccountsModalProps> = ({ visible, onClose }) => {
  const { t } = useTranslation();
  const [items, setItems] = useState<MuteListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const fetchMuted = useCallback(async (pageNum: number, append = false) => {
    if (pageNum === 1) setLoading(true);
    else setLoadingMore(true);
    try {
      const res = await getMuteList(pageNum, ITEMS_PER_PAGE);
      const newItems = res?.items || [];
      setItems(prev => (append ? [...prev, ...newItems] : newItems));
      setHasMore(pageNum < (res?.pages || 1));
      setPage(pageNum);
      if (pageNum === 1) setLoadError(false);
    } catch (e) {
      console.error('[MutedAccountsModal] fetch error', e);
      if (pageNum === 1) setLoadError(true);
      else toastError(t('settings.failedLoadMuted'));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [t]);

  useEffect(() => {
    if (visible) {
      fetchMuted(1);
    } else {
      setItems([]);
      setPage(1);
      setHasMore(false);
      setLoadError(false);
    }
  }, [visible, fetchMuted]);

  const handleLoadMore = useCallback(() => {
    if (!hasMore || loadingMore) return;
    fetchMuted(page + 1, true);
  }, [hasMore, loadingMore, page, fetchMuted]);

  const handleUnmute = useCallback(async (item: MuteListItem) => {
    setBusy(item.address);
    try {
      await unmuteUser(item.address);
      setItems(prev => prev.filter(i => i.address !== item.address));
      toastSuccess(t('settings.unmutedUser', { name: personName(item) }));
    } catch (e) {
      console.error('[MutedAccountsModal] unmute error', e);
      toastError(t('settings.failedUnmute'));
    } finally {
      setBusy(null);
    }
  }, [t]);

  const renderItem = useCallback(({ item }: ListRenderItemInfo<MuteListItem>) => {
    const avatar = getAvatarUrl(item.avatarImageUrl || '');
    const label = personName(item);
    return (
      <View className="px-4 py-3 border-b border-theme-neutrals-800 flex-row items-center">
        <PersonAvatar
          person={item}
          onLeave={onClose}
          uri={avatar && avatar !== 'default-avatar' ? avatar : undefined}
          size={36}
          className="mr-3"
          name={label}
        />
        <View className="flex-1 min-w-0 mr-3">
          <Text className="text-white text-sm font-medium" numberOfLines={1}>{label}</Text>
          {item.username && (
            <Text className="text-theme-neutrals-400 text-[11px] mt-0.5" numberOfLines={1}>@{item.username}</Text>
          )}
        </View>
        <TouchableOpacity
          onPress={() => handleUnmute(item)}
          disabled={busy === item.address}
          activeOpacity={0.8}
          hitSlop={{ top: 8, bottom: 8 }}
          accessibilityRole="button"
          className="bg-theme-neutrals-800 border border-theme-neutrals-700 px-3 py-1.5 rounded-xl"
        >
          {busy === item.address
            ? <ActivityIndicator size="small" color="#F4F4F5" />
            : <Text className="text-white/80 text-xs font-semibold">{t('settings.unmute')}</Text>}
        </TouchableOpacity>
      </View>
    );
  }, [handleUnmute, busy, t]);

  const keyExtractor = useCallback((item: MuteListItem) => item.muteId || item.address, []);

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent maxHeight="75%" blurIntensity={30}>
      <View className="px-5 pt-4 pb-3 border-b border-white/10">
        <Text className="text-white font-bold text-base">{t('settings.mutedAccounts')}</Text>
        <Text className="text-theme-neutrals-400 text-xs mt-1">
          {t('settings.mutedAccountsModalDesc')}
        </Text>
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
              <Text className="text-theme-neutrals-400 text-sm mt-2 text-center">{t('settings.failedLoadMuted')}</Text>
              <TouchableOpacity
                onPress={() => fetchMuted(1)}
                accessibilityRole="button"
                className="mt-3 px-5 py-2 rounded-xl bg-theme-neutrals-800"
              >
                <Text className="text-theme-neutrals-100 text-sm font-medium">{t('common.tryAgain')}</Text>
              </TouchableOpacity>
            </View>
          ) : items.length === 0 ? (
            <View className="px-4 py-8 items-center justify-center">
              <Icon name="CircleCheck" size={32} color="#4b5563" />
              <Text className="text-theme-neutrals-400 text-sm mt-2">{t('settings.noMutedUsers')}</Text>
            </View>
          ) : (
            <FlatList
              renderScrollComponent={(props) => <SheetScrollView {...props} />}
              data={items}
              renderItem={renderItem}
              keyExtractor={keyExtractor}
              onEndReached={handleLoadMore}
              onEndReachedThreshold={PAGE_LEAD}
              ListFooterComponent={
                loadingMore ? (
                  <View className="py-3 items-center">
                    <ActivityIndicator size="small" color="#F4F4F5" />
                  </View>
                ) : null
              }
            />
          )}
        </View>
        <Text className="text-theme-neutrals-500 text-xs mt-3">{t('settings.mutedAlertsLink')}</Text>

        <View className="mt-4 flex-row justify-end">
          <TouchableOpacity onPress={onClose} className="px-4 h-11 rounded-xl bg-theme-neutrals-700 items-center justify-center active:opacity-80">
            <Text className="text-theme-neutrals-100">{t('common.close')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </GlassModal>
  );
};

export default MutedAccountsModal;
