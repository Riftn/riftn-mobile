import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../contexts/AuthContext';
import { PillRow } from '../components/PillRow';
import { Rail } from '../components/Rail';
import { PosterCard } from '../components/PosterCard';
import { ChannelCard } from '../components/ChannelCard';
import { AccountCard } from '../components/AccountCard';
import { useRings } from '../services/rings.service';
import { Txt } from '../components/Txt';
import { EmptyState } from '../components/States';
import {
  getFeed,
  isPlayableOnTv,
  creatorName,
  resolveViewCount,
} from '../services/feed.service';
import { searchChannels } from '../services/liveTv.service';
import { preferredFocus } from '../lib/remoteKeys';
import { WORLD_CHANNELS_ENABLED } from '../lib/storefront';
import { searchAccounts } from '../services/user.service';
import { posterUrl } from '../lib/media';
import { openFeedItem, openChannel, openCreator } from '../lib/open';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import { colors, radius, spacing, cardSize, OVERSCAN, STAGE_INSET, s } from '../config/theme';
import type { RootStackParamList } from '../navigation/types';
import { t } from '../lib/i18n';

const MIN_QUERY_LENGTH = 2;

/**
 * Search across videos and channels at once.
 *
 * One box, two result rails, no mode switch. A TV user who types "bbc" cannot
 * be expected to have first decided whether BBC is a Riftn creator or a
 * broadcast channel, and making them pick a tab before searching means they
 * find nothing and conclude the catalogue is empty.
 *
 * The `TextInput` is the only place in the app that summons the system
 * keyboard, and it is worth knowing that on Android TV that keyboard is a
 * full-screen takeover — which is why results render underneath rather than
 * beside the box, and why nothing important shares the row with it.
 */
export function SearchScreen() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { user, isSignedIn } = useAuth();
  // Keep only searches that led to a selection, in memory for this screen.
  const [history, setHistory] = useState<string[]>([]);
  const owner = isSignedIn ? user?.address : undefined;
  useEffect(() => { setHistory([]); }, [owner]);
  const [raw, setRaw] = useState('');
  const [inputFocused, setInputFocused] = useState(false);
  // Pressing Search in the menu leaves focus on the menu row, so the menu
  // stayed open over the box. Move focus into the box on arrival, which also
  // closes the menu and brings up the keyboard.
  const inputRef = useRef<TextInput>(null);
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, []);
  const query = useDebouncedValue(raw.trim());
  const enabled = query.length >= MIN_QUERY_LENGTH;

  const remember = () => {
    if (owner && enabled && raw.trim() === query) {
      setHistory((old) => [query, ...old.filter((term) => term !== query)].slice(0, 5));
    }
  };

  const videos = useQuery({
    queryKey: ['search', 'videos', query],
    queryFn: () => getFeed({ postType: 'video', search: query, limit: 20 }),
    enabled,
  });

  const channels = useQuery({
    queryKey: ['search', 'channels', query],
    queryFn: () => searchChannels(query, 24),
    enabled: enabled && WORLD_CHANNELS_ENABLED,
  });

  const accounts = useQuery({
    queryKey: ['search', 'accounts', query],
    queryFn: () => searchAccounts(query, 12),
    enabled,
  });

  const videoItems = (videos.data?.result ?? []).filter(isPlayableOnTv);
  const channelItems = channels.data ?? [];
  const accountItems = accounts.data ?? [];
  const ringFor = useRings(accountItems.map((a) => a.address));
  const settled =
    enabled && !videos.isFetching && !channels.isFetching && !accounts.isFetching;
  const nothingFound =
    settled && !videoItems.length && !channelItems.length && !accountItems.length;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Txt variant="title">{t('Search')}</Txt>
        <View style={[styles.field, inputFocused && styles.fieldFocused]}>
          <Ionicons
            name="search"
            size={s(21)}
            color={inputFocused ? colors.foreground : colors.mutedForeground}
          />
          <TextInput
            ref={inputRef}
            value={raw}
            onChangeText={setRaw}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            placeholder={WORLD_CHANNELS_ENABLED ? t('Creators, videos, channels') : t('Creators and videos')}
            placeholderTextColor={colors.dimForeground}
            style={styles.input}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            // The one element on the screen that should hold focus on arrival —
            // the user pressed Search, so they intend to type.
            {...preferredFocus(true)}
          />
        </View>
      </View>

      {!enabled && !!owner && history.length > 0 && (
        <View style={{ paddingLeft: STAGE_INSET }}>
          <Txt variant="rail">{t('Recent searches')}</Txt>
          <PillRow
            inset={false}
            activeId=""
            pills={[...history.map((label, i) => ({ id: String(i), label })), { id: 'clear', label: t('Clear') }]}
            onSelect={(id) => {
              if (id === 'clear') setHistory([]);
              else setRaw(history[Number(id)] ?? raw);
              inputRef.current?.focus();
            }}
          />
        </View>
      )}

      {!enabled && (!owner || !history.length) && (
        <EmptyState
          icon="search-outline"
          title={t('What are you looking for?')}
          detail={WORLD_CHANNELS_ENABLED
            ? t('Type at least two characters to search Riftn videos and live TV channels.')
            : t('Type at least two characters to search Riftn creators and videos.')}
        />
      )}

      {nothingFound && (
        <EmptyState
          icon="search-outline"
          title={`Nothing for “${query}”`}
          detail={t('Try a creator name, a video title, or a broadcaster.')}
        />
      )}

      {enabled && (
        <View style={styles.results}>
          {/* Creators lead. Somebody typing a name is almost always looking for
              a person, and burying them under that person's videos means
              scrolling past the answer to reach it. */}
          <Rail
            title={t('Creators')}
            data={accountItems}
            itemWidth={cardSize.square.width}
            itemHeight={cardSize.square.height}
            keyExtractor={(a, i) => String(a.address ?? a.username ?? i)}
            renderItem={(account, index, api) => (
              <AccountCard
                account={account}
                ring={ringFor(account.address)}
                onPress={() => {
                  remember();
                  openCreator(navigation, {
                    handle: account.username,
                    address: account.address,
                    name: account.displayName || account.username,
                  });
                }}
                onFocus={() => api.focusIndex(index)}
              />
            )}
          />

          <Rail
            title={t('Videos')}
            subtitle={videoItems.length ? t('{n} results', { n: videoItems.length }) : undefined}
            data={videoItems}
            itemWidth={cardSize.wide.width}
            itemHeight={cardSize.wide.height}
            keyExtractor={(item, i) => String(item.tokenId ?? i)}
            renderItem={(item, index, api) => (
              <PosterCard
                title={item.name || t('Untitled')}
                translate
                imageUrl={posterUrl(item, cardSize.wide.width)}
                durationSeconds={item.videoDuration}
                subtitle={creatorName(item)}
                views={resolveViewCount(item)}
                onPress={() => { remember(); openFeedItem(navigation, item, videoItems); }}
                onFocus={() => api.focusIndex(index)}
              />
            )}
          />

          <Rail
            title={t('Live TV channels')}
            subtitle={channelItems.length ? t('{n} results', { n: channelItems.length }) : undefined}
            data={channelItems}
            itemWidth={cardSize.square.width}
            itemHeight={cardSize.square.height}
            keyExtractor={(c) => c.id}
            renderItem={(channel, index, api) => (
              <ChannelCard
                channel={channel}
                onPress={() => { remember(); openChannel(navigation, channel, channelItems); }}
                onFocus={() => api.focusIndex(index)}
              />
            )}
          />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    // Transparent: BrowseScreen paints the theme behind every section.
    backgroundColor: 'transparent',
  },
  content: {
    paddingBottom: OVERSCAN.y + spacing.xxl,
    minHeight: '100%',
  },
  header: {
    paddingTop: OVERSCAN.y,
    paddingHorizontal: STAGE_INSET,
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    height: s(56),
    maxWidth: s(700),
    borderRadius: radius.field,
    borderWidth: s(2),
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  fieldFocused: {
    borderColor: colors.borderFocused,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  input: {
    flex: 1,
    color: colors.foreground,
    fontSize: s(19),
    fontFamily: 'Manrope_400Regular',
    // Android vertically centres poorly in a fixed-height row without this.
    paddingVertical: 0,
  },
  results: {
    gap: spacing.md,
  },
});
