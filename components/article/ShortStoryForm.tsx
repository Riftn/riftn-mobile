import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import PrimaryButton from '../ui/PrimaryButton';
import { toastError } from '../../libs/toast';
import type { ArticleLook } from '../../libs/article';
import { STORY_KINDS, STORY_MINUTES, STORY_TELLERS, writeStory, type StoryAsk } from '../../services/shortStory.service';

/**
 * Article > Short story: the idea, the kind, the length and who tells it. The
 * story comes back as the article's own title and text, to edit before posting.
 */
export default function ShortStoryForm({ look, ask, onAsk, onStory, onClose, onFocus, onBlur }: {
  look: ArticleLook;
  ask: StoryAsk;
  onAsk: (ask: StoryAsk) => void;
  onStory: (title: string, text: string) => void;
  onClose: () => void;
  onFocus: () => void;
  onBlur: () => void;
}) {
  const { t } = useTranslation();
  const [writing, setWriting] = useState<[part: number, parts: number] | null>(null);
  const ready = ask.idea.trim().length >= 3;

  const write = async () => {
    if (writing || !ready) return;
    setWriting([1, 1]);
    try {
      const story = await writeStory(ask, (part, parts) => setWriting([part, parts]));
      onStory(story.title, story.text);
      if (!story.whole) toastError(t('shortStory.unfinished'));
    } catch (err: any) {
      toastError(err?.message || t('shortStory.failed'));
      setWriting(null);
    }
  };

  const kinds: Record<StoryAsk['kind'], string> = {
    adventure: t('books.genre_adventure'),
    mystery: t('books.genre_mystery'),
    scifi: t('creator.cinema.genre.3'),
    funny: t('liveStudio.bot.personalities.funny'),
    romance: t('books.genre_romance'),
    bedtime: t('shortStory.bedtime'),
  };
  const tellers: Record<StoryAsk['teller'], string> = { character: t('shortStory.character'), narrator: t('shortStory.narrator') };

  const row = <V extends string | number>(label: string, values: readonly V[], value: V, name: (v: V) => string, pick: (v: V) => void) => (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={[s.label, { color: look.ink }]}>{label}</Text>
      <View style={s.chips}>
        {values.map(v => {
          const on = v === value;
          return (
            <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !!writing }} disabled={!!writing} onPress={() => pick(v)} hitSlop={4}>
              <View style={[s.chip, { borderRadius: look.radius ? 8 : 0, borderColor: on ? look.accent : look.line, backgroundColor: on ? look.accent : 'transparent' }]}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: on ? look.onAccent : look.ink2 }}>{name(v)}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <View style={{ gap: 15 }}>
      <View style={s.head}>
        <Text style={[s.about, { color: look.ink }]}>{t('shortStory.about')}</Text>
        <Pressable onPress={onClose} disabled={!!writing} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('common.close')} style={!!writing && { opacity: 0.4 }}>
          <Icon name="X" size={18} color={look.ink2} />
        </Pressable>
      </View>
      <TextInput
        value={ask.idea}
        onChangeText={idea => onAsk({ ...ask, idea })}
        onFocus={onFocus}
        onBlur={onBlur}
        autoFocus
        multiline
        maxLength={500}
        editable={!writing}
        accessibilityLabel={t('shortStory.about')}
        style={[s.idea, { color: look.ink, borderColor: look.line, backgroundColor: look.wash, borderRadius: look.radius ? 12 : 0 }]}
      />
      {row(t('shortStory.kind'), STORY_KINDS, ask.kind, v => kinds[v], kind => onAsk({ ...ask, kind }))}
      {row(t('shortStory.length'), STORY_MINUTES, ask.minutes, v => t('articles.minRead', { count: v }), minutes => onAsk({ ...ask, minutes }))}
      {row(t('shortStory.toldBy'), STORY_TELLERS, ask.teller, v => tellers[v], teller => onAsk({ ...ask, teller }))}
      <PrimaryButton
        title={!writing ? t('shortStory.write') : writing[1] > 1 ? t('shortStory.writingPart', { part: writing[0], total: writing[1] }) : t('shortStory.writing')}
        onPress={() => void write()}
        disabled={!ready}
        loading={!!writing}
      />
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  about: { flex: 1, fontSize: 21, lineHeight: 28, fontWeight: '700' },
  idea: { minHeight: 96, borderWidth: 1, padding: 12, fontSize: 16, lineHeight: 24, textAlignVertical: 'top' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600', marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 36, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1 },
});
