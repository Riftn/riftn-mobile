import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, FlatList, type ListRenderItemInfo } from 'react-native';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import GlassModal from '../ui/GlassModal';
import { SheetScrollView } from '../ui/DraggableSheet';
import Avatar from '../common/Avatar';
import ConfirmBlockModal from '../common/ConfirmBlockModal';
import { getBlockList, unblockUser, type BlockListItem } from '../../services/block.service';
import { getAvatarUrl } from '../../libs/misc';
import { truncateAddress } from '../../libs/strings.util';
import { toastSuccess, toastError } from '../../libs';

export type BlockedAccountsModalProps = {
  visible: boolean;
  onClose: () => void;
};

const ITEMS_PER_PAGE = 20;

const BlockedAccountsModal: React.FC<BlockedAccountsModalProps> = ({ visible, onClose }) => {
  const { t } = useTranslation();
  const [items, setItems] = useState<BlockListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // First page failed. Without it the list reads "No blocked users", which
  // is exactly the wrong thing to tell someone who has blocked people.
  const [loadError, setLoadError] = useState(false);

  // Unblock confirmation. The confirm is a second native Modal; on iOS it is
  // refused if presented while the list sheet is still up, so the list hides
  // first and the confirm is presented once that dismissal has finished.
  const [unblockTarget, setUnblockTarget] = useState<BlockListItem | null>(null);
  const [listHidden, setListHidden] = useState(false);
  const [unblockLoading, setUnblockLoading] = useState(false);

  const fetchBlocked = useCallback(async (pageNum: number, append = false) => {
    if (pageNum === 1) setLoading(true);
    else setLoadingMore(true);
    try {
      const res = await getBlockList(pageNum, ITEMS_PER_PAGE);
      const newItems = res?.items || [];
      if (append) {
        setItems(prev => [...prev, ...newItems]);
      } else {
        setItems(newItems);
      }
      setHasMore(pageNum < (res?.pages || 1));
      setPage(pageNum);
      if (pageNum === 1) setLoadError(false);
    } catch (e) {
      console.error('[BlockedAccountsModal] fetch error', e);
      if (pageNum === 1) setLoadError(true);
      else toastError(t('settings.failedLoadBlocked'));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [t]);

  // Fetch on open
  useEffect(() => {
    if (visible) {
      fetchBlocked(1);
    } else {
      setItems([]);
      setPage(1);
      setHasMore(false);
      setLoadError(false);
    }
  }, [visible, fetchBlocked]);

  const handleLoadMore = useCallback(() => {
    if (!hasMore || loadingMore) return;
    fetchBlocked(page + 1, true);
  }, [hasMore, loadingMore, page, fetchBlocked]);

  const handleUnblockPress = useCallback((item: BlockListItem) => {
    setListHidden(true);
    setTimeout(() => setUnblockTarget(item), 250);
  }, []);

  // Drop the confirm, then bring the list back once it has dismissed.
  const closeConfirm = useCallback(() => {
    setUnblockTarget(null);
    setTimeout(() => setListHidden(false), 250);
  }, []);

  const handleConfirmUnblock = useCallback(async () => {
    if (!unblockTarget) return;
    setUnblockLoading(true);
    try {
      await unblockUser(unblockTarget.address);
      // Remove from local list
      setItems(prev => prev.filter(i => i.address !== unblockTarget.address));
      toastSuccess(t('settings.unblockedUser', { name: unblockTarget.displayName || unblockTarget.username || truncateAddress(unblockTarget.address, 4, 4) }));
    } catch (e) {
      console.error('[BlockedAccountsModal] unblock error', e);
      toastError(t('settings.failedUnblock'));
    } finally {
      setUnblockLoading(false);
      closeConfirm();
    }
  }, [unblockTarget, t, closeConfirm]);

  const renderItem = useCallback(({ item }: ListRenderItemInfo<BlockListItem>) => {
    const avatar = getAvatarUrl(item.avatarImageUrl || '');
    const label = item.displayName || item.username || truncateAddress(item.address, 5, 5);

    return (
      <View className="px-4 py-3 border-b border-theme-neutrals-800 flex-row items-center">
        <Avatar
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
          onPress={() => handleUnblockPress(item)}
          activeOpacity={0.8}
          hitSlop={{ top: 8, bottom: 8 }}
          className="bg-theme-neutrals-800 border border-theme-neutrals-700 px-3 py-1.5 rounded-xl"
        >
          <Text className="text-white/80 text-xs font-semibold">{t('settings.unblock')}</Text>
        </TouchableOpacity>
      </View>
    );
  }, [handleUnblockPress, t]);

  const keyExtractor = useCallback((item: BlockListItem) => item.blockId || item.address, []);

  return (
    <>
      <GlassModal visible={visible && !listHidden} onClose={onClose} presentation="bottom" dragFromContent maxHeight="75%" blurIntensity={30}>
        <View className="px-5 pt-4 pb-3 border-b border-white/10">
          <Text className="text-white font-bold text-base">{t('settings.blockedAccounts')}</Text>
          <Text className="text-theme-neutrals-400 text-xs mt-1">
            {t('settings.blockedAccountsModalDesc')}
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
                <Text className="text-theme-neutrals-400 text-sm mt-2 text-center">{t('settings.failedLoadBlocked')}</Text>
                <TouchableOpacity
                  onPress={() => fetchBlocked(1)}
                  accessibilityRole="button"
                  className="mt-3 px-5 py-2 rounded-xl bg-theme-neutrals-800"
                >
                  <Text className="text-theme-neutrals-100 text-sm font-medium">{t('common.tryAgain')}</Text>
                </TouchableOpacity>
              </View>
            ) : items.length === 0 ? (
              <View className="px-4 py-8 items-center justify-center">
                <Icon name="CircleCheck" size={32} color="#4b5563" />
                <Text className="text-theme-neutrals-400 text-sm mt-2">{t('settings.noBlockedUsers')}</Text>
              </View>
            ) : (
              <FlatList
                renderScrollComponent={(props) => <SheetScrollView {...props} />}
                data={items}
                renderItem={renderItem}
                keyExtractor={keyExtractor}
                onEndReached={handleLoadMore}
                onEndReachedThreshold={0.5}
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

          <View className="mt-4 flex-row justify-end">
            <TouchableOpacity onPress={onClose} className="px-4 h-11 rounded-xl bg-theme-neutrals-700 items-center justify-center active:opacity-80">
              <Text className="text-theme-neutrals-100">{t('common.close')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </GlassModal>

      <ConfirmBlockModal
        visible={!!unblockTarget}
        mode="unblock"
        targetLabel={unblockTarget?.displayName || unblockTarget?.username || (unblockTarget ? truncateAddress(unblockTarget.address, 4, 4) : '')}
        onConfirm={handleConfirmUnblock}
        onCancel={closeConfirm}
        loading={unblockLoading}
      />
    </>
  );
};

export default BlockedAccountsModal;
