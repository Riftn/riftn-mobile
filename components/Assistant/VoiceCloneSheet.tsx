import DraggableSheet from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useTranslation } from 'react-i18next';
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder';
import { payRiftn, toastTokensShort } from '../../libs/riftn-pay';
import { toastError, toastSuccess } from '../../libs/toast';
import { fetchVoiceCloneStatus, releaseStageVoice, submitVoiceClone, VoiceCloneError, type VoiceCloneStatus } from '../../services/voiceClone.service';
import { tokenSheet } from "../common/StorefrontGate";
import SheetModal from '../ui/SheetModal';
import { DrawerSurface } from '../ui/SheetGlass';
import LoadErrorState from '../ui/LoadErrorState';
import PageContentSkeleton from '../common/PageContentSkeleton';
import KeyboardSpace from '../ui/KeyboardSpace';
import { spanText } from '../../libs/short-span';

type Sample = { uri: string; name: string; mimeType: string };

/**
 * Clone the creator's own voice for voiceovers. Paid once per account through
 * the Stage voice route, same as web, so one purchase covers both.
 */
function VoiceCloneSheetInner({ visible, wallet, onClose, onCloned }: {
  visible: boolean; wallet?: string; onClose: () => void; onCloned: (voiceId: string) => void;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<VoiceCloneStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(0);
  const [name, setName] = useState('');
  const [sample, setSample] = useState<Sample | null>(null);
  const [sampleLabel, setSampleLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const recorder = useVoiceRecorder({
    maxDurationMs: 120_000,
    onRecordingComplete: (take) => { setSample({ uri: take.uri, name: `voice-sample.m4a`, mimeType: take.mimeType }); setSampleLabel(t('editor.voiceClone.recorded')); },
    onCancel: () => {},
  });

  useEffect(() => {
    if (!visible || !wallet) return;
    let active = true;
    setStatus(null);
    setFailed(false);
    void fetchVoiceCloneStatus(wallet).catch(() => null).then(next => { if (active) { setStatus(next); setFailed(!next); } });
    return () => { active = false; };
  }, [visible, wallet, asked]);

  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['audio/*', 'video/*'], copyToCacheDirectory: true, multiple: false });
      if (result.canceled) return;
      const file = result.assets[0];
      if (!file.size || file.size > 50 * 1024 * 1024) { toastError(t('creator.fileTooLarge')); return; }
      setSample({ uri: file.uri, name: file.name, mimeType: file.mimeType || 'audio/mpeg' });
      setSampleLabel(file.name);
    } catch { toastError(t('editor.voiceClone.sampleFailed')); }
  };

  const clone = async () => {
    if (!wallet || !status) return;
    if (status.owned) { onCloned(''); onClose(); return; }
    setBusy(true);
    let txHash: string | null = null;
    try {
      const payment = status.entitled || status.creditedRetry ? null : await payRiftn({
        wallet, purpose: 'voice-clone', item: 'voice', amount: status.priceDhb, ready: status.tokensReady === true,
      });
      txHash = payment?.txHash ?? null;
      const result = await submitVoiceClone(wallet, sample, name.trim() || t('editor.voiceClone.defaultName'), txHash);
      payment?.done();
      if (!status.enabled) await releaseStageVoice(wallet);
      toastSuccess(t('editor.voiceClone.ready', { name: result.name }));
      onCloned(result.voiceId);
      onClose();
    } catch (error) {
      if (toastTokensShort(error)) return;
      const paid = !!txHash || (error instanceof VoiceCloneError && error.paid);
      toastError(paid ? t('editor.voiceClone.paidFailed') : error instanceof Error && error.message ? error.message : t('editor.voiceClone.failed'));
    } finally { setBusy(false); }
  };

  const free = !!status && (status.entitled || status.creditedRetry);
  const ready = !!status && (status.owned || !!sample) && !recorder.isRecording && !busy;
  const pill = 'rounded-xl border border-white/15 px-3 py-3';
  return <SheetModal visible={visible} onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
    <Pressable className="flex-1 justify-end" onPress={busy ? undefined : onClose} accessibilityLabel={t('common.close')}>
      <DraggableSheet onPullClose={onClose} enabled={!busy && !recorder.isRecording}>
        <Pressable className="gap-3 overflow-hidden rounded-t-[20px] p-5 pb-10" onPress={() => {}}>
        <DrawerSurface />
        <Text className="text-lg font-bold text-theme-neutrals-100">{t('editor.voiceClone.title')}</Text>
        <Text className="text-xs text-theme-neutrals-400">{t('editor.voiceClone.description')}</Text>
        {!wallet ? <Text className="text-sm text-theme-neutrals-300">{t('creator.signInToGenerate')}</Text>
          : failed ? <LoadErrorState compact onRetry={() => setAsked(times => times + 1)} />
          : !status ? <PageContentSkeleton section={false} shape="controls" count={3} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
          : <>
            {status.owned
              ? <Text className="text-sm text-theme-neutrals-300">{t('editor.voiceClone.owned', { name: status.voiceName ?? '' })}</Text>
              : <>
                <TextInput value={name} onChangeText={setName} maxLength={40} placeholder={t('editor.voiceClone.defaultName')} placeholderTextColor="rgba(255,255,255,0.4)"
                  className="rounded-[12px] border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-theme-neutrals-100" />
                <Pressable accessibilityRole="button" disabled={busy} className={pill}
                  onPress={() => { void (recorder.isRecording ? recorder.stopRecording() : recorder.startRecording()); }}>
                  <Text className="text-sm text-theme-neutrals-100">{recorder.isRecording ? `${t('editor.voiceClone.stop')} · ${spanText({ second: Math.floor(recorder.elapsedMs / 1000) })}` : t('editor.voiceClone.record')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={busy || recorder.isRecording} className={pill} onPress={() => void pickFile()}>
                  <Text className="text-sm text-theme-neutrals-100">{t('upload.uploadAudio')}</Text>
                </Pressable>
                <Text className="text-[11px] text-theme-neutrals-400">{sample ? t('editor.voiceClone.sample', { name: sampleLabel }) : t('editor.voiceClone.hint')}</Text>
              </>}
            <Pressable accessibilityRole="button" disabled={!ready} onPress={() => void clone()}
              className={`items-center rounded-[10px] bg-white py-3 ${ready ? '' : 'opacity-50'}`}>
              {busy ? <ActivityIndicator color="black" /> : <Text className="text-sm font-semibold text-black">
                {status.owned ? t('editor.voiceClone.useOwned') : free ? t('editor.voiceClone.useFree') : t('editor.voiceClone.pay', { amount: Math.ceil(status.priceDhb).toLocaleString() })}
              </Text>}
            </Pressable>
            <Text className="text-[11px] leading-snug text-theme-neutrals-500">{t('editor.voiceClone.consent')}</Text>
          </>}
        <KeyboardSpace />
      </Pressable>
      </DraggableSheet>
    </Pressable>
    </GestureHandlerRootView>
    </SheetModal>;
}

export const VoiceCloneSheet = tokenSheet(VoiceCloneSheetInner, (p) => ({ visible: p.visible, onClose: p.onClose, path: "/creator" }));
