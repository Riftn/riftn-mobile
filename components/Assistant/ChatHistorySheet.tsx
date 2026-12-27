import { useTranslation as _useCopy } from 'react-i18next';
import LoadErrorState from '../ui/LoadErrorState';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSheetClosed } from '../../hooks/useSheetClosed';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  View,
  Text,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  useWindowDimensions,
  Modal,
} from 'react-native';
import SmartImage from '../common/SmartImage';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  runOnJS,
  Easing,
} from 'react-native-reanimated';
import DraggableSheet, { SheetScrollView } from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '../ui/Icon';
import {
  fetchAssistantMedia,
  type AssistantMediaItem,
  type ConversationEntry,
} from '../../hooks/useAIConversation';
import { SHEET_GLASS_FILL } from "../../theme/sheetGlass";
import { SheetGlassFill } from "../ui/SheetGlass";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import EmptyArt from '../ui/EmptyArt';
import PageContentSkeleton from '../common/PageContentSkeleton';
import { useOnOpen } from '../../hooks/useOnOpen';

const MEDIA_COLUMNS = 3;

interface ChatHistorySheetProps {
  visible: boolean;
  onClose: () => void;
  conversations: ConversationEntry[];
  loading?: boolean;
  /** The account's own list could not be read. */
  failed?: boolean;
  onRetry?: () => unknown;
  onSelect: (entry: ConversationEntry) => void;
  onDelete: (entry: ConversationEntry) => void;
  onClearAll: () => void;
  activeConversationId?: string | null;
  /** Wallet whose generated media the Media tab lists. */
  walletAddress?: string | null;
  /** Opens a generated image full-screen, same as tapping one in a thread. */
  onMediaPress?: (url: string, allUrls: string[]) => void;
}

const HistoryItem = memo<{
  item: ConversationEntry;
  isActive: boolean;
  // Both take the row's item so the same two functions serve every row and
  // memo can skip rows that did not change.
  onSelect: (item: ConversationEntry) => void;
  onDelete: (item: ConversationEntry) => void;
}>(({ item, isActive, onSelect, onDelete }) => {
  const { t } = useTranslation();
  const isPostChat = !!item.postId;
  return (
    <TouchableOpacity accessibilityState={{ selected: isActive }}
      style={[s.item, isActive && s.itemActive]}
      onPress={() => onSelect(item)}
      activeOpacity={0.7}
    >
      <View style={s.itemLeft}>
        <Icon
          name={isPostChat ? 'FileText' : 'MessageCircle'}
          size={16}
          color={isActive ? '#F9FBFF' : '#6F7174'}
        />
        <View style={s.itemTextWrap}>
          <Text
            numberOfLines={1}
            style={[s.itemTitle, isActive && s.itemTitleActive]}
          >
            {item.title}
          </Text>
          {isPostChat && (
            <Text style={s.itemBadge}>{t('assistant.postChat')}</Text>
          )}
        </View>
      </View>
      <TouchableOpacity
        onPress={() => onDelete(item)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={s.deleteBtn}
      >
        <Icon name="Trash2" size={14} color="#6F7174" />
      </TouchableOpacity>
    </TouchableOpacity>
  );
});

const mediaKeyExtractor = (item: AssistantMediaItem) => item.id;

const MediaTile = memo<{
  item: AssistantMediaItem;
  size: number;
  onPress: (item: AssistantMediaItem) => void;
}>(({ item, size, onPress }) => (
  <TouchableOpacity
    style={[s.mediaTile, { width: size, height: size }]}
    activeOpacity={0.8}
    disabled={item.type !== 'image'}
    onPress={() => onPress(item)}
  >
    {item.type === 'image' ? (
      <SmartImage source={{ uri: item.url }} recyclingKey={item.url} style={s.mediaImage} />
    ) : (
      <View style={[s.mediaImage, s.mediaPlaceholder]}>
        <Icon
          name={item.type === 'video' ? 'Video' : 'Music'}
          size={20}
          color="#6F7174"
        />
      </View>
    )}
  </TouchableOpacity>
));

const ChatHistorySheetComponent: React.FC<ChatHistorySheetProps> = ({
  visible,
  onClose,
  conversations,
  loading,
  failed,
  onRetry,
  onSelect,
  onDelete,
  onClearAll,
  activeConversationId,
  walletAddress,
  onMediaPress,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const sheetHeight = screenHeight * 0.7;
  const mediaTile = (screenWidth - 32 - (MEDIA_COLUMNS - 1) * 6) / MEDIA_COLUMNS;
  const [activeTab, setActiveTab] = useState<'chats' | 'media'>('chats');
  const [media, setMedia] = useState<AssistantMediaItem[]>([]);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [mediaTries, setMediaTries] = useState(0);

  // Fetched on open, as web does — the list is small and this keeps a media
  // item generated seconds ago from being missing.
  useEffect(() => {
    if (!visible || !walletAddress) return;
    let cancelled = false;
    setMediaLoading(true);
    setMediaFailed(false);
    fetchAssistantMedia(walletAddress)
      .then((items) => {
        if (!cancelled) setMedia(items);
      })
      .catch(() => { if (!cancelled) setMediaFailed(true); })
      .finally(() => {
        if (!cancelled) setMediaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, walletAddress, mediaTries]);

  useOnOpen(visible, () => setActiveTab('chats'));
  const translateY = useSharedValue(sheetHeight);
  const backdropOpacity = useSharedValue(0);
  const backdrop = useSheetBackdrop();
  const [isFullyClosed, setIsFullyClosed] = useSheetClosed(visible);

  React.useEffect(() => {
    if (visible) {
      setIsFullyClosed(false);
      translateY.value = withTiming(0, {
        duration: 250,
        easing: Easing.out(Easing.cubic),
      });
      backdropOpacity.value = withTiming(1, { duration: 200 });
    } else {
      translateY.value = withTiming(
        sheetHeight,
        { duration: 220, easing: Easing.in(Easing.cubic) },
        () => runOnJS(setIsFullyClosed)(true),
      );
      backdropOpacity.value = withTiming(0, { duration: 180 });
    }
  }, [visible]);

  const closeSheet = useCallback(() => {
    translateY.value = withTiming(
      sheetHeight,
      { duration: 220, easing: Easing.in(Easing.cubic) },
      () => runOnJS(onClose)(),
    );
    backdropOpacity.value = withTiming(0, { duration: 180 });
  }, [onClose, sheetHeight]);


  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const handleSelect = useCallback(
    (entry: ConversationEntry) => {
      closeSheet();
      setTimeout(() => onSelect(entry), 250);
    },
    [onSelect, closeSheet],
  );

  // The screen hands this sheet new handler functions on each of its renders.
  // Rows get fixed ones that read the latest, so an unrelated screen render
  // does not rebuild every row.
  const handleSelectRef = useRef(handleSelect);
  handleSelectRef.current = handleSelect;
  const onDeleteRef = useRef(onDelete);
  onDeleteRef.current = onDelete;
  const selectRow = useCallback((entry: ConversationEntry) => handleSelectRef.current(entry), []);
  const deleteRow = useCallback((entry: ConversationEntry) => Alert.alert(t('chatTabs.deleteTitle', { name: entry.title }), undefined, [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.delete'), style: 'destructive', onPress: () => onDeleteRef.current(entry) },
  ]), [t]);
  const askClearAll = () => Alert.alert(t('assistant.clearHistoryTitle'), undefined, [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('assistant.clearAll'), style: 'destructive', onPress: onClearAll },
  ]);

  const renderItem = useCallback(
    ({ item }: { item: ConversationEntry }) => (
      <HistoryItem
        item={item}
        isActive={activeConversationId === item.id}
        onSelect={selectRow}
        onDelete={deleteRow}
      />
    ),
    [selectRow, deleteRow, activeConversationId],
  );

  const mediaImageUrls = useMemo(
    () => media.filter((m) => m.type === 'image').map((m) => m.url),
    [media],
  );
  const onMediaPressRef = useRef(onMediaPress);
  onMediaPressRef.current = onMediaPress;
  const mediaImageUrlsRef = useRef(mediaImageUrls);
  mediaImageUrlsRef.current = mediaImageUrls;
  const pressMedia = useCallback((item: AssistantMediaItem) => {
    onMediaPressRef.current?.(item.url, mediaImageUrlsRef.current);
  }, []);
  const renderMedia = useCallback(
    ({ item }: { item: AssistantMediaItem }) => (
      <MediaTile item={item} size={mediaTile} onPress={pressMedia} />
    ),
    [mediaTile, pressMedia],
  );

  const keyExtractor = useCallback((item: ConversationEntry) => item.id, []);

  if (isFullyClosed && !visible) return null;

  return (
    <Modal
      visible={!isFullyClosed}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={closeSheet}
    >
      <GestureHandlerRootView style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
          <SheetBackdrop backdrop={backdrop} />
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={closeSheet}
          />
        </Animated.View>

        <DraggableSheet
          offset={translateY}
          onPullClose={closeSheet}
          enabled={visible}
          headerHeight={92}
          style={[s.sheet, { maxHeight: sheetHeight, paddingBottom: insets.bottom }]}
        >
          <SheetGlassFill backdropBlurred={backdrop.blurred} style={[StyleSheet.absoluteFill, s.overlay]} />

          <Animated.View>
            <View style={s.handleWrap}>
              <View style={s.handle} />
            </View>
            <View style={s.header}>
              <Text style={s.headerTitle}>{t('assistant.chatHistory')}</Text>
              {conversations.length > 0 && (
                <TouchableOpacity onPress={askClearAll} activeOpacity={0.7} accessibilityRole="button">
                  <Text style={s.clearText}>{t('assistant.clearAll')}</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={s.tabs}>
              <TouchableOpacity accessibilityState={{ selected: activeTab === 'chats' }}
                style={[s.tab, activeTab === 'chats' && s.tabActive]}
                onPress={() => setActiveTab('chats')}
                activeOpacity={0.7}
              >
                <Text style={[s.tabText, activeTab === 'chats' && s.tabTextActive]}>{t('assistant.chats')}</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityState={{ selected: activeTab === 'media' }}
                style={[s.tab, activeTab === 'media' && s.tabActive]}
                onPress={() => setActiveTab('media')}
                activeOpacity={0.7}
              >
                <Text style={[s.tabText, activeTab === 'media' && s.tabTextActive]}>{_copy("copy.d357175cfe89", { defaultValue: "Media" })}{media.length > 0 ? ` (${media.length})` : ''}
                </Text>
              </TouchableOpacity>
            </View>
          </Animated.View>

          {activeTab === 'media' ? (
            media.length === 0 && mediaLoading ? (
              <PageContentSkeleton section shape="tiles" count={6} columns={MEDIA_COLUMNS} style={{ paddingVertical: 12 }} />
            ) : media.length === 0 && mediaFailed ? (
              <LoadErrorState compact onRetry={() => setMediaTries((n) => n + 1)} />
            ) : media.length === 0 ? (
              <View style={s.empty}>
                <EmptyArt icon="images" />
                <Text style={s.emptyText}>
                  {_copy("copy.76f613ec06cb", { defaultValue: "Nothing generated yet" })}
                </Text>
              </View>
            ) : (
              <FlatList
                renderScrollComponent={(props) => <SheetScrollView {...props} />}
                key="media"
                data={media}
                numColumns={MEDIA_COLUMNS}
                keyExtractor={mediaKeyExtractor}
                contentContainerStyle={s.mediaList}
                columnWrapperStyle={s.mediaRow}
                showsVerticalScrollIndicator={false}
                renderItem={renderMedia}
              />
            )
          ) : conversations.length === 0 && loading ? (
            <PageContentSkeleton section count={5} style={{ paddingVertical: 12 }} />
          ) : conversations.length === 0 && failed && onRetry ? (
            <LoadErrorState compact onRetry={onRetry} />
          ) : conversations.length === 0 ? (
            <View style={s.empty}>
              <EmptyArt icon="assistant" />
              <Text style={s.emptyText}>{t('assistant.noConversations')}</Text>
            </View>
          ) : (
            <FlatList
              renderScrollComponent={(props) => <SheetScrollView {...props} />}
              key="chats"
              data={conversations}
              renderItem={renderItem}
              keyExtractor={keyExtractor}
              contentContainerStyle={s.list}
              showsVerticalScrollIndicator={false}
            />
          )}
        </DraggableSheet>
      </GestureHandlerRootView>
    </Modal>
  );
};

const s = StyleSheet.create({
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  overlay: {
    backgroundColor: SHEET_GLASS_FILL,
    borderTopWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  handleWrap: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerTitle: {
    color: '#F9FBFF',
    fontSize: 16,
    fontWeight: '700',
  },
  clearText: {
    color: '#F4F4F5',
    fontSize: 13,
    fontWeight: '500',
  },
  tabs: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  tabActive: { backgroundColor: 'rgba(255,255,255,0.14)' },
  tabText: { color: '#6F7174', fontSize: 13, fontWeight: '500' },
  tabTextActive: { color: '#F9FBFF' },
  mediaList: { paddingHorizontal: 16, paddingBottom: 16 },
  mediaRow: { gap: 6, marginBottom: 6 },
  mediaTile: { borderRadius: 10, overflow: 'hidden' },
  mediaImage: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  mediaPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 4,
  },
  itemActive: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  itemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  itemTextWrap: {
    flex: 1,
  },
  itemTitle: {
    color: '#A6A9AC',
    fontSize: 14,
  },
  itemTitleActive: {
    color: '#F9FBFF',
  },
  itemBadge: {
    color: '#A6A9AC',
    fontSize: 11,
    marginTop: 2,
  },
  deleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    gap: 12,
  },
  emptyText: {
    color: '#A6A9AC',
    fontSize: 14,
  },
});

export default memo(ChatHistorySheetComponent);
