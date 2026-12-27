import React, { useEffect } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import ScreenHeader from '../components/ScreenHeader';
import Icon from '../components/ui/Icon';
import { KitButton, PageSection } from "../components/page/PageKit";
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import { useUser } from '../context/AuthContext';
import { ScreenNames } from '../navigation/ScreenNames';
import type { AppStackParamList } from '../navigation/types';
import { CREATOR_LESSONS, gradeLearningAnswer, learningExerciseDraft, learningProgress, lessonKey } from '../libs/creatorLearning';
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

export default function CreatorLearningScreen() {
  const { t } = useTranslation(), user = useUser();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.CreatorLearning>>();
  const [selection, setSelection] = useSurfaceDraft<string>('creator.learning.lesson.v1', 'brief', 'learning');
  const [saved, setSaved] = useSurfaceDraft<string[]>('creator.learning.progress.v1', [], 'learning');
  const [answers, setAnswers] = useSurfaceDraft<Record<string, number>>('creator.learning.answers.v1', {}, 'learning');
  const [checked, setChecked] = useSurfaceDraft<Record<string, boolean>>('creator.learning.checked.v1', {}, 'learning');
  useEffect(() => { if (route.params?.lesson && CREATOR_LESSONS.some(item => item.id === route.params!.lesson)) setSelection(route.params.lesson); }, [route.params?.lesson, setSelection]);
  const lesson = CREATOR_LESSONS.find(item => item.id === selection) ?? CREATOR_LESSONS[0], progress = learningProgress(saved);
  const passed = progress.includes(lesson.id), answer = answers?.[lesson.id];
  return <View className="flex-1 bg-theme-neutrals-900">
    <ScreenHeader title={t('creator.learn.title')} />
    <ScrollView contentContainerStyle={{ paddingTop: 4, paddingBottom: TAB_BAR_CONTENT_INSET + 24 }}>
      <PageSection rows>
        <Text className="text-xs text-theme-neutrals-400">{t('creator.learn.progress', { completed: progress.length, total: CREATOR_LESSONS.length })}</Text>
        <View className="mt-1">{CREATOR_LESSONS.map((item, index) => {
          const selected = item.id === lesson.id;
          return <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => setSelection(item.id)} className={`min-h-[44px] flex-row items-center gap-3 py-2 ${index > 0 ? 'border-t border-theme-neutrals-700' : ''}`}>
            <Text className={`flex-1 text-sm ${selected ? 'font-medium text-theme-neutrals-100' : 'text-theme-neutrals-400 font-medium'}`}>{index + 1}. {t(lessonKey(item.id, 'title'))}</Text>
            {progress.includes(item.id) ? <Icon name="Check" size={16} color="#FFFFFF" /> : null}
          </Pressable>;
        })}</View>
      </PageSection>
      <PageSection title={t(lessonKey(lesson.id, 'title'))}>
        {[1, 2, 3].map(index => <Text key={index} className={`${index < 3 ? 'mb-4 ' : ''}leading-6 text-theme-neutrals-300`}>{t(lessonKey(lesson.id, `body${index}`))}</Text>)}
      </PageSection>
      <PageSection title={t(lessonKey(lesson.id, 'question'))}>
        {[0, 1, 2].map(index => { const picked = answer === index; return <Pressable key={index} accessibilityRole="radio" accessibilityState={{ checked: picked }} onPress={() => { setAnswers({ ...answers, [lesson.id]: index }); setChecked({ ...checked, [lesson.id]: false }); }} className={`min-h-[44px] flex-row items-center gap-3 py-2 ${index > 0 ? 'border-t border-theme-neutrals-700' : ''}`}>
          <Icon name={picked ? 'CircleCheck' : 'Circle'} size={18} color={picked ? '#FFFFFF' : '#A1A1AA'} />
          <Text className="flex-1 text-sm text-theme-neutrals-100">{t(lessonKey(lesson.id, `answer${index}`))}</Text>
        </Pressable>; })}
        <View className="mt-4"><KitButton label={t('creator.learn.check')} disabled={!Number.isInteger(answer)} onPress={() => { const correct = gradeLearningAnswer(lesson.id, answer); setSaved(correct ? learningProgress([...progress, lesson.id]) : progress.filter(id => id !== lesson.id)); setChecked({ ...checked, [lesson.id]: true }); }} /></View>
        {checked?.[lesson.id] && <Text accessibilityLiveRegion="polite" className="mt-3 text-sm text-theme-neutrals-200">{t(passed ? 'creator.learn.correct' : 'creator.learn.retry')}</Text>}
      </PageSection>
      <PageSection title={t('creator.learn.exerciseTitle')}>
        <Text className="text-sm text-theme-neutrals-300">{t('creator.learn.exerciseHint')}</Text>
        <Text className="my-3 text-sm text-theme-neutrals-200">{t(lessonKey(lesson.id, 'exercise'))}</Text>
        <KitButton variant="quiet" label={t('creator.learn.openExercise')} onPress={() => {
          const draft = learningExerciseDraft(lesson.id, key => t(key), user?.address ?? null);
          if (draft) navigation.navigate(ScreenNames.CreatorStudio, { mode: draft.kind === 'video' ? 'video' : 'image', editorDraft: draft, marketingHandoff: undefined, initialPrompt: undefined, workflow: undefined, clip: undefined, effect: undefined });
        }} />
      </PageSection>
    </ScrollView>
  </View>;
}
