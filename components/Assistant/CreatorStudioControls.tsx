import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import Icon, { type IconName } from '../ui/Icon';
import { CREATOR_VIDEO_RULES } from '../../config/creator-video-rules';
import { VIDEO_MODELS } from '../../config/ai-models.constants';
import * as ImagePicker from 'expo-image-picker';
import { toastError } from '../../libs/toast';
import { CinemaDirectionControls } from './CinemaDirectionControls';
import CreatorMediaPreview from './CreatorMediaPreview';
import { MODEL3D_MODELS } from '../../config/model3d-models.constants';
import { CreatorAudioControls } from './CreatorAudioControls';
import { SceneGlass } from '../page/tileGlass';
import { usePickedChip } from '../page/PageKit';
import {
  CREATOR_MODE_KEYS, creatorAspects, creatorModels,
  normalizeCreatorSettings, type CreatorMode, type CreatorStudioSettings,
} from '../../libs/creatorStudio';
import SheetModal from '../ui/SheetModal';
import { DrawerSurface } from '../ui/SheetGlass';
import KeyboardSpace, { useKeyedHeight } from '../ui/KeyboardSpace';
import SheetEmpty from "../ui/SheetEmpty";

interface Props {
  prompt?: string;
  draftScope?: string;
  settings: CreatorStudioSettings;
  onChange: (settings: CreatorStudioSettings) => void;
  onMode: (mode: CreatorMode) => void;
  onPresets: () => void;
  onAttach?: () => void;
  onWorkflow?: (workflow: 'swap' | 'motion') => void;
  onMaboroshi?: () => void;
  onRemake?: () => void;
  disabled: boolean;
}

const MODE_ICONS: Record<CreatorMode, IconName> = { image: 'Image', video: 'Video', audio: 'Music', '3d': 'Package' };

export default function CreatorStudioControls({ settings, onChange, onMode, onPresets, onAttach, onWorkflow, onMaboroshi, onRemake, disabled, prompt = '', draftScope }: Props) {
  const { t } = useTranslation();
  // Rarely used settings (batch, seed, negative prompt, end frame, camera
  // direction) wait behind one More chip so the composer stays short.
  const [more, setMore] = useState(false);
  const keyed = useKeyedHeight(useWindowDimensions().height * 0.7, 'maxHeight');
  const [picker, setPicker] = useState<'model' | 'aspect' | 'resolution' | 'texture' | null>(null);
  const [modelSearch, setModelSearch] = useSurfaceDraft("components/Assistant/CreatorStudioControls.tsx:modelSearch", '');
  useEffect(() => { setModelSearch.initialize(''); }, [picker, settings.mode, setModelSearch]);
  const [durationDraft, setDurationDraft] = useSurfaceDraft("components/Assistant/CreatorStudioControls.tsx:durationDraft", String(settings.durationSeconds), `${settings.mode}:${settings.model}`);
  const editingDuration = useRef(false);
  useEffect(() => {
    if (!editingDuration.current) setDurationDraft.initialize(String(settings.durationSeconds));
  }, [settings.durationSeconds, settings.model, settings.mode, setDurationDraft]);
  const commitDuration = () => {
    editingDuration.current = false;
    const durationSeconds = durationDraft.trim() && Number.isFinite(Number(durationDraft))
      ? Number(durationDraft) : settings.durationSeconds;
    const next = normalizeCreatorSettings({ ...settings, durationSeconds });
    setDurationDraft(String(next.durationSeconds));
    onChange(next);
  };
  const models = [
    ...(settings.mode === 'video' && onRemake ? [{ id: 'remake', name: t('creator.toolRemake'), description: t('creator.toolMaboroshiDesc') }] : []),
    ...(settings.mode === 'video' && onMaboroshi ? [{ id: 'maboroshi', name: t('creator.toolMaboroshi'), description: t('creator.toolMaboroshiDesc') }] : []),
    ...creatorModels(settings.mode),
  ];
  const selected = models.find((model) => model.id === settings.model);
  const advanced = settings.mode === 'video' ? VIDEO_MODELS[settings.model] : undefined;
  const pickEndFrame = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (result.canceled) return;
      const asset = result.assets[0];
      if ((asset.fileSize ?? 0) > 20 * 1024 * 1024) { toastError(t('stages.fileTooLarge', { max: 20 })); return; }
      onChange({ ...settings, endFrame: { uri: asset.uri, label: asset.fileName ?? 'End frame', kind: 'image' } });
    } catch { toastError(t('aiChat.couldNotReadImage')); }
  };
  const options: { id: string; name: string; description?: string }[] = picker === 'model' ? models
    : picker === 'aspect' ? creatorAspects(settings).map((id) => ({ id, name: id }))
    : picker === 'resolution' ? (CREATOR_VIDEO_RULES[settings.model]?.resolutions ?? ['720p']).map((id) => ({ id, name: id }))
    : ['none', 'standard', ...(MODEL3D_MODELS[settings.model]?.hdMultiplier ? ['HD'] : [])].map((id) => ({ id, name: t(`creator.studioTexture.${id}`) }));
  const choose = (id: string) => {
    if (disabled) return;
    if (picker === 'model' && id === 'remake') { setPicker(null); onRemake?.(); return; }
    if (picker === 'model' && id === 'maboroshi') { setPicker(null); onMaboroshi?.(); return; }
    if (picker === 'model' && onWorkflow && (id === 'kling-o3-edit' || id === 'kling-3-motion')) {
      setPicker(null); onWorkflow(id === 'kling-o3-edit' ? 'swap' : 'motion'); return;
    }
    const next = { ...settings };
    if (picker === 'model') next.model = id;
    if (picker === 'aspect') next.aspect = id;
    if (picker === 'resolution') next.resolution = id;
    if (picker === 'texture') next.textureQuality = id as CreatorStudioSettings['textureQuality'];
    onChange(normalizeCreatorSettings(next));
    setPicker(null);
  };
  const current = picker === 'model' ? settings.model : picker === 'aspect' ? settings.aspect : picker === 'resolution' ? settings.resolution ?? '720p' : settings.textureQuality;
  const query = modelSearch.trim().toLocaleLowerCase();
  const visibleOptions = picker === 'model' && query
    ? options.filter(option => `${option.name} ${option.description ?? ''} ${option.id}`.toLocaleLowerCase().includes(query))
    : options;
  const picked = usePickedChip();
  const chip = (label: string, action: () => void, active = false, fullLabel = label) => (
    <Pressable key={label} onPress={action} disabled={disabled} accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }} accessibilityLabel={fullLabel}>
      <View className={`h-8 justify-center rounded-lg border px-3 ${active ? 'border-theme-neutrals-100 bg-theme-neutrals-700' : 'border-theme-neutrals-700 bg-theme-neutrals-800'}`} style={active && picked?.box}>
        {active ? null : <SceneGlass radius={8} />}
        <Text className="max-w-[160px] text-[13px] font-semibold text-theme-neutrals-100" style={active && picked?.word} numberOfLines={1}>{label}</Text>
      </View>
    </Pressable>
  );
  return (
    <View>
      {/* Studio layout: the medium switch fills one row, every setting sits in
          one sideways-scrolling row of equal chips under it, so nothing is ever
          pushed off screen or cut short. */}
      <View className="flex-row rounded-xl border border-theme-neutrals-700 bg-theme-neutrals-800 p-0.5">
        <SceneGlass />
        {(Object.keys(CREATOR_MODE_KEYS) as CreatorMode[]).map((mode) => (
          <Pressable key={mode} onPress={() => onMode(mode)} disabled={disabled} accessibilityRole="button"
            accessibilityState={{ disabled, selected: mode === settings.mode }} accessibilityLabel={t(CREATOR_MODE_KEYS[mode])}
            className={`h-9 flex-1 flex-row items-center justify-center gap-1.5 rounded-lg ${mode === settings.mode ? 'bg-theme-neutrals-700' : ''}`} style={mode === settings.mode && picked?.box}>
            <Icon name={MODE_ICONS[mode]} size={15} color={mode === settings.mode ? picked?.word.color ?? '#FAFAFA' : '#A1A1AA'} />
            <Text numberOfLines={1} className={`text-[13px] font-bold ${mode === settings.mode ? 'text-theme-neutrals-100' : 'text-theme-neutrals-400'}`} style={mode === settings.mode && picked?.word}>{t(CREATOR_MODE_KEYS[mode])}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" className="mt-2"
        contentContainerStyle={{ alignItems: 'center', gap: 6 }}>
        {onAttach && (
          <Pressable onPress={onAttach} disabled={disabled} accessibilityRole="button"
            accessibilityState={{ disabled }} accessibilityLabel={t('dm.attachImage')}
            className="h-8 w-9 items-center justify-center rounded-lg border border-theme-neutrals-700 bg-theme-neutrals-800">
            <SceneGlass radius={8} />
            <Icon name="Paperclip" size={15} color={disabled ? '#3F3F46' : '#A1A1AA'} />
          </Pressable>
        )}
        {!(settings.mode === 'audio' && settings.audioSettings) && chip(selected?.name ?? settings.model, () => setPicker('model'), false, selected?.name ?? settings.model)}
        {(settings.mode === 'image' || (settings.mode === 'video' && settings.model !== 'pixverse-effects' && (!VIDEO_MODELS[settings.model]?.requiresVideoInput || VIDEO_MODELS[settings.model]?.referenceMode === 'extend'))) && chip(settings.aspect, () => setPicker('aspect'))}
        {settings.mode === 'video' && settings.model !== 'pixverse-effects' && !VIDEO_MODELS[settings.model]?.requiresVideoInput && (
          <View className="h-8 flex-row items-center rounded-[12px] border border-white/10 bg-white/5 px-2">
            <SceneGlass radius={8} />
            <TextInput
              value={durationDraft}
              onFocus={() => { editingDuration.current = true; }}
              onChangeText={(value) => {
                const draft = value.replace(/\D/g, '');
                setDurationDraft(draft);
                if (draft && Number.isFinite(Number(draft))) {
                  onChange(normalizeCreatorSettings({ ...settings, durationSeconds: Number(draft) }));
                }
              }}
              onBlur={commitDuration}
              onSubmitEditing={commitDuration}
              keyboardType="number-pad"
              returnKeyType="done"
              selectTextOnFocus
              editable={!disabled}
              accessibilityLabel={t('filters.duration')}
              className="w-6 py-0 text-center text-[13px] font-semibold text-theme-neutrals-100"
            />
            <Text className="text-xs text-theme-neutrals-400">s</Text>
          </View>
        )}
        {settings.mode === 'video' && VIDEO_MODELS[settings.model]?.requiresVideoInput && <Text className="self-center text-xs text-theme-neutrals-400">{t(VIDEO_MODELS[settings.model]?.referenceMode === 'extend' ? 'creator.extensionSeconds' : 'creator.referenceClipSeconds', { seconds: settings.durationSeconds })}</Text>}
        {settings.mode === 'video' && CREATOR_VIDEO_RULES[settings.model]?.supportsResolution && chip(settings.resolution, () => setPicker('resolution'))}
        {settings.mode === '3d' && chip(t(`creator.studioTexture.${settings.textureQuality}`), () => setPicker('texture'))}
        {(settings.mode === 'image' || settings.mode === 'video') && chip(t('creator.presets'), onPresets)}
        {settings.mode !== 'audio' && chip(t('creator.moreSettings', { defaultValue: 'More' }), () => setMore(value => !value), more)}
      </ScrollView>
      {settings.mode === 'video' && VIDEO_MODELS[settings.model]?.referenceMode === 'extend' && <Text className="mt-2 text-xs text-theme-neutrals-400">{t('creator.extensionHelp')}</Text>}
      {more && settings.mode === 'image' && <View className="mt-2 flex-row items-center gap-2">
        <Text className="text-xs text-theme-neutrals-400">{t('creator.batchCount', { defaultValue: 'Images' })}</Text>
        {[1, 2, 3, 4].map(count => chip(String(count), () => onChange({ ...settings, imageBatch: count }), (settings.imageBatch ?? 1) === count))}
      </View>}
      {more && (advanced?.supportsSeed || advanced?.supportsNegativePrompt || advanced?.supportsEndFrame) && <View className="mt-2 gap-2">
        {advanced.supportsEndFrame && <View className="flex-row flex-wrap items-center gap-2">
          {chip(t('creator.endFrame', { defaultValue: 'End frame' }), () => void pickEndFrame(), !!settings.endFrame)}
          {!!settings.endFrame && <><CreatorMediaPreview kind="image" url={settings.endFrame.uri} width={40} height={40} />{chip(t('common.delete'), () => onChange({ ...settings, endFrame: undefined }))}<Text className="max-w-[120px] text-xs text-theme-neutrals-400" numberOfLines={1}>{settings.endFrame.label}</Text></>}
          <Text className="text-xs text-theme-neutrals-400">{t('creator.endFrameHelp', { defaultValue: 'Add a start image with the attachment button.' })}</Text>
        </View>}
        {advanced.supportsSeed && <TextInput value={settings.seed ?? ''} onChangeText={seed => onChange({ ...settings, seed })}
          keyboardType="number-pad" editable={!disabled} placeholder={t('creator.seed', { defaultValue: 'Seed (optional, 0–2147483647)' })}
          accessibilityLabel={t('creator.seed', { defaultValue: 'Seed (optional, 0–2147483647)' })} placeholderTextColor="#71717A"
          className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-theme-neutrals-100" />}
        {advanced.supportsNegativePrompt && <TextInput value={settings.negativePrompt ?? ''} onChangeText={negativePrompt => onChange({ ...settings, negativePrompt })}
          editable={!disabled} multiline maxLength={4000} placeholder={t('creator.negativePrompt', { defaultValue: 'Negative prompt (optional)' })}
          accessibilityLabel={t('creator.negativePrompt', { defaultValue: 'Negative prompt (optional)' })} placeholderTextColor="#71717A"
          className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-theme-neutrals-100" />}
      </View>}
      {(more || settings.mode === 'audio') && <CinemaDirectionControls value={settings.cinemaDirection ?? {}} onChange={cinemaDirection => onChange({ ...settings, cinemaDirection })} mode={settings.mode} disabled={disabled} />}
      {settings.mode === 'audio' && <CreatorAudioControls value={settings.audioSettings} text={prompt} disabled={disabled} scopeKey={draftScope} onChange={audioSettings => onChange({ ...settings, audioSettings })} />}
      <SheetModal visible={picker !== null} onRequestClose={() => setPicker(null)}>
        <View className="flex-1 justify-end">
          <Pressable className="flex-1" onPress={() => setPicker(null)} accessibilityLabel={t('common.close')} />
          {/* The header and search stay fixed; only the option list scrolls.
              shrink lets the list give up height inside the capped sheet
              instead of pushing past it. */}
          <Animated.View className="overflow-hidden rounded-t-[20px] px-4 pb-8 pt-4" style={keyed}>
            <DrawerSurface />
            <View className="mb-3 flex-row items-center justify-between">
              <Text accessibilityRole="header" className="text-lg font-bold text-theme-neutrals-100">
                {picker === 'model' ? t('creatorFlow.model') : picker === 'aspect' ? t('creatorFlow.aspectRatio') : picker === 'resolution' ? t('creatorFlow.resolution') : ''}
              </Text>
              <Pressable onPress={() => setPicker(null)} className="p-2" accessibilityRole="button">
                <Text className="text-theme-neutrals-100">{t('common.close')}</Text>
              </Pressable>
            </View>
            {picker === 'model' && <TextInput
              value={modelSearch} onChangeText={setModelSearch}
              placeholder={t('common.search')} accessibilityLabel={t('common.search')}
              placeholderTextColor="#71717A" autoCorrect={false}
              className="mb-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-theme-neutrals-100"
            />}
            <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 4 }}>
              {!visibleOptions.length && <SheetEmpty icon="search" text={t('common.noResults')} />}
              {visibleOptions.map((option) => (
                <Pressable key={option.id} onPress={() => choose(option.id)} className="min-h-12 flex-row items-center gap-3 border-b border-white/10 py-3" accessibilityRole="radio" accessibilityState={{ checked: option.id === current }}>
                  <View className="flex-1">
                    <Text className="font-semibold text-theme-neutrals-100">{option.name}</Text>
                    {!!option.description && <Text className="mt-1 text-xs text-theme-neutrals-400">{option.description}</Text>}
                  </View>
                  {option.id === current ? <Icon name="Check" size={18} color="#FFFFFF" /> : null}
                </Pressable>
              ))}
            </ScrollView>
            <KeyboardSpace />
          </Animated.View>
        </View>
      </SheetModal>
    </View>
  );
}
