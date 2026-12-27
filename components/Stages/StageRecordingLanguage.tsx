import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Dropdown from '../ui/Dropdown';
import { STAGE_RECORDING_LANGUAGES, requestStageRecordingDub, useStageRecordingLanguage } from '../../libs/stage-recording-language';
import { getStagePlaybackState, playStageRecording, resumeStageRecording, type StagePlayable } from '../../libs/stage-playback';

function StageRecordingLanguage({ space }: { space: StagePlayable }) {
  const { t } = useTranslation();
  const selected = useStageRecordingLanguage(space.id);
  const options = useMemo(
    () => [{ value: 'original', label: t('dub.original') }, ...STAGE_RECORDING_LANGUAGES.map(([value, label]) => ({ value, label: `${t('dub.menuLabel')} · ${label}` }))],
    [t],
  );
  return <View style={{ flex: 1, minWidth: 0 }}>
    <Dropdown value={selected.language} searchable compact placeholder={t('dub.audio')}
      options={options}
      onChange={(language) => {
        requestStageRecordingDub(space.id, language);
        if (getStagePlaybackState().spaceId !== space.id) playStageRecording(space);
        else if (!getStagePlaybackState().loading) resumeStageRecording();
      }} />
    {selected.language !== 'original' && <Text className="text-xs text-theme-neutrals-400 mt-1" accessibilityRole="text">
      {t(selected.status === 'ready' ? 'dub.dubbed' : selected.status === 'failed' ? 'dub.noVoice' : 'dub.preparing')}
    </Text>}
  </View>;
}

// Its parents re-render about twice a second while a recording plays (the
// progress bar); the language picker has nothing to redraw then.
export default React.memo(StageRecordingLanguage);
