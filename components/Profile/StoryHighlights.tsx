import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useUser } from '../../context/AuthContext';
import { useAppTheme } from '../../context/ThemeContext';
import { useKidsModeLock } from '../../hooks/useKidsModeLock';
import { MATURE_CONTENT_ENABLED } from '../../config/storefront';
import { getStoryArchive, momentStill } from '../../services/stories.service';
import { getHighlights, openHighlight, type StoryHighlight } from '../../services/story-highlights.service';
import { openStoryViewer } from '../../store/stories.store';
import { toastError } from '../../libs/toast';
import { useKitColors } from '../page/PageKit';
import HighlightEditor from './HighlightEditor';

const SIZE = 64;

/**
 * Story highlights: named circles on a profile, each holding stories picked
 * from the owner's archive. Visitors see the ones they may open; the owner
 * also gets a circle to add one and a pencil to change them.
 */
export default function StoryHighlights({ address: profileAddress }: { address?: string | null }) {
  const { t } = useTranslation();
  const user = useUser();
  const me = (user?.walletAddress || user?.address || '').toLowerCase();
  const address = (profileAddress ?? '').toLowerCase();
  const own = !!me && me === address;
  const kidsMode = useKidsModeLock();
  const canSeeMature = MATURE_CONTENT_ENABLED && !!user?.showMatureContent && !kidsMode;
  const { isLight } = useAppTheme();
  const kit = useKitColors();
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<StoryHighlight | 'new' | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['story-highlights', address, me || 'guest', canSeeMature],
    queryFn: () => getHighlights(address, !!me),
    enabled: !!address,
    staleTime: 60_000,
    retry: false,
  });
  // Nothing to add from until there is a story in the archive.
  const archive = useQuery({
    queryKey: ['story-highlights-archive', address],
    queryFn: () => getStoryArchive(undefined, 1),
    enabled: own && data?.highlights?.length === 0,
    staleTime: 60_000,
    retry: false,
  });
  // The App Store build shows no mature stories at all.
  const highlights = (data?.highlights ?? []).filter(one => own || canSeeMature || !one.cover?.isMature);
  const canAdd = own && !!data && (highlights.length > 0 || !!archive.data?.items?.length);
  if (!highlights.length && !canAdd) return null;

  const play = async (highlight: StoryHighlight) => {
    if (opening) return;
    setOpening(highlight.id);
    try {
      const { author, items: all } = await openHighlight(highlight.id, !!me);
      const items = all.filter(item => !item.isMature || canSeeMature);
      if (!items.length) throw new Error();
      openStoryViewer([{ author, own, following: false, seen: true, latestAt: items[items.length - 1].createdAt, items }], 0, true);
    } catch {
      toastError(t('stories.highlightOpenFailed', { defaultValue: "Couldn't open it. Try again." }));
    } finally {
      setOpening(null);
    }
  };

  const ink = isLight ? 'hsla(240,8%,4%,1)' : '#fff';
  const ring = isLight ? 'hsla(240,8%,7%,1)' : kit.activeBg;
  const line = isLight ? 'hsla(240,8%,4%,0.2)' : 'hsla(0,0%,100%,0.25)';
  const outline = { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 1, borderColor: line, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View className="mt-3">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 4 }}>
        {highlights.map(highlight => {
          const still = momentStill(highlight.cover);
          return (
            <Circle key={highlight.id} label={highlight.title} ink={ink}
              aria={editing ? t('stories.highlightEditNamed', { title: highlight.title, defaultValue: 'Edit {{title}}' }) : highlight.title}
              onPress={() => editing ? setSheet(highlight) : void play(highlight)}>
              <View style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, padding: 2, backgroundColor: ring }}>
                <View style={{ flex: 1, borderRadius: SIZE / 2, borderWidth: 2, borderColor: isLight ? 'hsla(0,0%,100%,1)' : '#0a0a0d', overflow: 'hidden', backgroundColor: 'hsla(240,5%,16%,1)', alignItems: 'center', justifyContent: 'center' }}>
                  {still
                    ? <Image source={{ uri: still }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                    : <Ionicons name="film-outline" size={20} color="hsla(0,0%,100%,1)" />}
                  {(editing || opening === highlight.id) && (
                    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'hsla(0,0%,0%,0.5)' }}>
                      {editing ? <Ionicons name="pencil" size={18} color="hsla(0,0%,100%,1)" /> : <ActivityIndicator color="hsla(0,0%,100%,1)" />}
                    </View>
                  )}
                </View>
              </View>
            </Circle>
          );
        })}
        {canAdd && (
          <Circle label={t('stories.highlightNew', { defaultValue: 'New' })} aria={t('stories.highlightNewTitle', { defaultValue: 'New highlight' })} ink={ink} onPress={() => setSheet('new')}>
            <View style={outline}><Ionicons name="add" size={24} color={ink} /></View>
          </Circle>
        )}
        {own && highlights.length > 0 && (
          <Circle label={editing ? t('common.done', { defaultValue: 'Done' }) : t('common.edit', { defaultValue: 'Edit' })} selected={editing} ink={ink} onPress={() => setEditing(!editing)}>
            <View style={outline}><Ionicons name={editing ? 'checkmark' : 'pencil'} size={18} color={ink} /></View>
          </Circle>
        )}
      </ScrollView>
      {sheet && (
        <HighlightEditor address={address} highlight={sheet === 'new' ? null : sheet} canSeeMature={canSeeMature}
          onClose={() => { setSheet(null); setEditing(false); }} />
      )}
    </View>
  );
}

function Circle({ label, aria, ink, selected, onPress, children }: {
  label: string;
  aria?: string;
  ink: string;
  selected?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={aria ?? label} accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
      style={({ pressed }) => ({ width: SIZE, alignItems: 'center', gap: 6, opacity: pressed ? 0.85 : 1 })}>
      {children}
      <Text numberOfLines={1} style={{ width: SIZE, textAlign: 'center', color: ink, fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}
