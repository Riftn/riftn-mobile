import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { useTranslation } from 'react-i18next';
import { KitButton } from '../page/PageKit';
import Icon from '../ui/Icon';
import { ensureCameraPermission } from '../../libs/permissions.util';
import { AgeCheckService, type AgeCheckStatus, type AgeMove } from '../../services/age-check.service';
import FaceCamera from './FaceCamera';

type Step =
  | { at: 'loading' } | { at: 'down' } | { at: 'intro'; note?: string }
  | { at: 'camera'; id: string; moves: AgeMove[] } | { at: 'checking' }
  | { at: 'id'; note?: string } | { at: 'review' };

/**
 * Showing you are an adult, inside whatever sheet asks for it: a face check,
 * then a photo ID for anyone it can't pass. Opens where the account left off.
 * Same steps as the website (AgeCheckSteps.tsx).
 */
export default function AgeCheckSteps({ onPassed, onClose }: { onPassed: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>({ at: 'loading' });
  const [busy, setBusy] = useState(false);
  const [faceOpen, setFaceOpen] = useState(true);

  const show = useCallback((s: AgeCheckStatus) => {
    setFaceOpen(s.face.open);
    if (s.status === 'passed') return onPassed();
    if (s.status === 'review') return setStep({ at: 'review' });
    if (s.status === 'rejected') {
      const why = {
        under_age: t('ageCheck.whyUnderAge', 'You need to be 18 or older to see mature content.'),
        unreadable: t('ageCheck.whyUnreadable', 'We could not read your ID. Send a sharper photo with all four corners showing.'),
        no_match: t('ageCheck.whyNoMatch', 'Your selfie did not match the photo on the ID. Send both again.'),
        not_accepted: t('ageCheck.whyNotAccepted', 'We can only take a passport, driving licence or national ID card.'),
      }[s.reason ?? 'not_accepted'];
      return setStep({ at: 'id', note: why });
    }
    setStep(s.face.open ? { at: 'intro' } : { at: 'id' });
  }, [onPassed, t]);

  const load = useCallback(() => {
    setStep({ at: 'loading' });
    AgeCheckService.status().then(show, () => setStep({ at: 'down' }));
  }, [show]);
  // Once per opening: a new handler from the parent must not restart the check.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, []);

  const noAnswer = t('ageCheck.noAnswer', 'The face check is not answering. Try again soon, or use your ID.');
  const noCamera = () => setStep({ at: 'id', note: t('ageCheck.noCameraApp', 'We could not use your camera. Allow it in your phone settings, or use a photo ID.') });

  const start = async () => {
    setBusy(true);
    try {
      if (!(await ensureCameraPermission()).granted) return noCamera();
      const { id, moves } = await AgeCheckService.startFace();
      setStep({ at: 'camera', id, moves });
    } catch {
      // Out of tries, or decided on another device: the server knows which.
      await AgeCheckService.status().then(s => (s.status === 'none' && s.face.open ? setStep({ at: 'intro', note: noAnswer }) : show(s)), () => setStep({ at: 'down' }));
    } finally {
      setBusy(false);
    }
  };

  const check = async (id: string, uris: string[]) => {
    setStep({ at: 'checking' });
    try {
      const answer = await AgeCheckService.sendFace(id, uris);
      if (answer.result === 'passed') return onPassed();
      if (answer.result === 'id_needed') {
        setFaceOpen(false);
        return setStep({ at: 'id', note: t('ageCheck.needId', 'We could not tell from your face alone. This happens to plenty of adults. A photo ID settles it.') });
      }
      const note = {
        face: t('ageCheck.retryFace', 'We could not see your face well. Find better light and take off glasses, hats or masks.'),
        live: t('ageCheck.retryLive', 'We need to see you live at the camera, on your own.'),
        moves: t('ageCheck.retryMoves', 'We missed one of the moves. Hold each one until the ring fills.'),
      }[answer.hint];
      const now = await AgeCheckService.status().catch(() => null);
      setFaceOpen(now?.face.open ?? true);
      setStep(now && !now.face.open ? { at: 'id', note } : { at: 'intro', note });
    } catch {
      setStep({ at: 'intro', note: noAnswer });
    }
  };

  switch (step.at) {
    case 'loading':
    case 'checking':
      return (
        <View style={[styles.panel, styles.wait]}>
          <ActivityIndicator color="rgba(255,255,255,0.9)" />
          <Text style={styles.text}>{step.at === 'checking' ? t('ageCheck.checkingLong', 'Checking your photos') : t('ageCheck.loading', 'One moment')}</Text>
        </View>
      );
    case 'down':
      return (
        <Panel text={t('ageCheck.down', 'The age check is not available right now. Try again soon.')}>
          <KitButton label={t('ageCheck.tryAgain', 'Try again')} onPress={load} />
        </Panel>
      );
    case 'camera':
      return <View style={styles.panel}><FaceCamera moves={step.moves} onDone={uris => void check(step.id, uris)} onNoCamera={noCamera} />
        <KitButton variant="quiet" label={t('ageCheck.useId', 'Use a photo ID instead')} onPress={() => setStep({ at: 'id' })} /></View>;
    case 'review':
      return (
        <Panel title={t('ageCheck.reviewTitle', 'We are checking your ID')} text={t('ageCheck.reviewText', 'You will get a notification when it is done. Your photos are deleted right after.')}>
          <KitButton label={t('ageCheck.ok', 'OK')} onPress={onClose} />
          <KitButton variant="quiet" disabled={busy} label={t('ageCheck.withdraw', 'Take back my ID')} onPress={() => {
            setBusy(true);
            void AgeCheckService.withdrawId().then(show, () => setStep({ at: 'down' })).finally(() => setBusy(false));
          }} />
        </Panel>
      );
    case 'id':
      return <IdStep note={step.note} onSent={show} onFace={faceOpen ? () => setStep({ at: 'intro' }) : undefined} />;
    case 'intro':
      return (
        <Panel
          title={t('ageCheck.title', 'Quick age check')}
          text={t('ageCheck.intro', 'Look at the camera and make two small moves. A computer guesses your age from your face, which takes about ten seconds.')}
          note={step.note}
          small={t('ageCheck.facePrivacy', 'Your photos are used for this check only and are never saved. We keep just the answer.')}
        >
          <KitButton disabled={busy} label={step.note ? t('ageCheck.tryAgain', 'Try again') : t('ageCheck.start', 'Agree and start')} onPress={() => void start()} />
          <KitButton variant="quiet" disabled={busy} label={t('ageCheck.useId', 'Use a photo ID instead')} onPress={() => setStep({ at: 'id' })} />
        </Panel>
      );
  }
}

function Panel({ title, text, note, small, children }: { title?: string; text?: string; note?: string; small?: string; children: React.ReactNode }) {
  return (
    <View style={styles.panel}>
      {note ? <View style={styles.note}><Text accessibilityLiveRegion="polite" style={styles.noteText}>{note}</Text></View> : null}
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {text ? <Text style={styles.text}>{text}</Text> : null}
      <View style={styles.buttons}>{children}</View>
      {small ? <Text style={styles.small}>{small}</Text> : null}
    </View>
  );
}

function IdStep({ note, onSent, onFace }: { note?: string; onSent: (s: AgeCheckStatus) => void; onFace?: () => void }) {
  const { t } = useTranslation();
  const [front, setFront] = useState<string | null>(null);
  const [selfie, setSelfie] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(note);

  const take = async (which: 'front' | 'selfie') => {
    if (!(await ensureCameraPermission()).granted) return setProblem(t('ageCheck.cameraNeeded', 'Allow the camera in your phone settings to take the photos.'));
    const shot = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'], quality: 0.9,
      cameraType: which === 'front' ? ImagePicker.CameraType.back : ImagePicker.CameraType.front,
    }).catch(() => null);
    if (!shot || shot.canceled) return;
    const small = await ImageManipulator.manipulateAsync(shot.assets[0].uri, [{ resize: { width: which === 'front' ? 2000 : 1200 } }], { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG });
    setProblem(undefined);
    (which === 'front' ? setFront : setSelfie)(small.uri);
  };

  const send = async () => {
    if (!front || !selfie) return;
    setSending(true);
    try {
      onSent(await AgeCheckService.sendId(front, selfie));
    } catch {
      setProblem(t('ageCheck.idFailed', 'Your ID did not send. Check your connection and try again.'));
      setSending(false);
    }
  };

  const tile = (which: 'front' | 'selfie', label: string, uri: string | null) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={sending} onPress={() => void take(which)} style={({ pressed }) => [styles.tileWrap, pressed && { opacity: 0.85 }]}>
      <View style={styles.tile}>
        {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <><Icon name="Camera" size={20} color="rgba(255,255,255,0.9)" /><Text style={styles.tileText}>{label}</Text></>}
      </View>
    </Pressable>
  );

  return (
    <Panel
      title={t('ageCheck.idTitle', 'Show a photo ID')}
      text={t('ageCheck.idText', 'A passport, driving licence or national ID card. You can cover everything except your photo, date of birth and the expiry date.')}
      note={problem}
      small={t('ageCheck.idPrivacy', 'Both photos are locked away, seen only by senior staff, and deleted once they decide.')}
    >
      <View style={styles.tiles}>
        {tile('front', t('ageCheck.idFront', 'Photo of your ID'), front)}
        {tile('selfie', t('ageCheck.idSelfie', 'Selfie taken now'), selfie)}
      </View>
      <KitButton disabled={!front || !selfie || sending} label={sending ? t('ageCheck.sending', 'Sending') : t('ageCheck.idSend', 'Agree and send')} onPress={() => void send()} />
      {onFace ? <KitButton variant="quiet" disabled={sending} label={t('ageCheck.useFace', 'Use the face check instead')} onPress={onFace} /> : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 24, gap: 10 },
  wait: { alignItems: 'center', justifyContent: 'center', minHeight: 180, gap: 14 },
  note: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', backgroundColor: 'rgba(255,255,255,0.06)' },
  noteText: { color: 'rgba(255,255,255,0.92)', fontSize: 14, lineHeight: 19, textAlign: 'center' },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '600', textAlign: 'center' },
  text: { color: 'rgba(255,255,255,0.72)', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  small: { color: 'rgba(255,255,255,0.72)', fontSize: 13, lineHeight: 18, textAlign: 'center' },
  buttons: { gap: 8, paddingTop: 8 },
  tiles: { flexDirection: 'row', gap: 12, paddingBottom: 8 },
  tileWrap: { flex: 1 },
  tile: { aspectRatio: 4 / 3, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, overflow: 'hidden', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', backgroundColor: 'rgba(255,255,255,0.06)' },
  tileText: { color: 'rgba(255,255,255,0.92)', fontSize: 13, fontWeight: '500', textAlign: 'center' },
});
