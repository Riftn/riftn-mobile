import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Camera } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { useTranslation } from 'react-i18next';
import { KitButton } from '../page/PageKit';
import Icon from '../ui/Icon';
import { ensureCameraPermission, openAppSettings } from '../../libs/permissions.util';
import { AgeCheckService, type AgeCheckStatus, type AgeFaceAnswer } from '../../services/age-check.service';
import FaceCamera, { FaceStage } from './FaceCamera';

/** Refused just now, refused for good (only the phone's settings can undo that), or in use. */
type Trouble = 'refused' | 'blocked' | 'busy';
type Step =
  | { at: 'loading' } | { at: 'down' } | { at: 'intro'; note?: string }
  | { at: 'camera' } | { at: 'trouble'; trouble: Trouble } | { at: 'checking'; photo: string }
  | { at: 'id'; note?: string } | { at: 'review' };

/** From here on the wait gets a second line, so it doesn't look stuck. */
const SLOW_MS = 9_000;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
/** No answer came back at all, as opposed to the server saying no. */
const unanswered = (error: unknown) => typeof (error as { status?: unknown } | null)?.status !== 'number';
const codeOf = (error: unknown) => (error as { code?: string } | null)?.code;

interface AgeCheckStepsProps {
  /** Where the account stands, when the caller already knows: the first screen is then the right one. */
  initial?: AgeCheckStatus | null;
  onPassed: () => void;
  onClose: () => void;
}

/**
 * Showing you are an adult, inside whatever sheet asks for it: a face check,
 * then a photo ID for anyone it can't pass. Opens where the account left off.
 * Same steps as the website (AgeCheckSteps.tsx).
 */
export default function AgeCheckSteps({ initial, onPassed, onClose }: AgeCheckStepsProps) {
  const { t } = useTranslation();
  const attempt = useRef('');
  const gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);

  /** The screen for where the account stands. Null when it has passed. */
  const stepFor = (s: AgeCheckStatus): Step | null => {
    if (s.status === 'passed') return null;
    if (s.status === 'review') return { at: 'review' };
    if (s.status === 'rejected') {
      const why = {
        under_age: t('ageCheck.whyUnderAge', 'You need to be 18 or older to see mature content.'),
        unreadable: t('ageCheck.whyUnreadable', 'We could not read your ID. Send a sharper photo with all four corners showing.'),
        no_match: t('ageCheck.whyNoMatch', 'Your selfie did not match the photo on the ID. Send both again.'),
        not_accepted: t('ageCheck.whyNotAccepted', 'We can only take a passport, driving licence or national ID card.'),
      }[s.reason ?? 'not_accepted'];
      return { at: 'id', note: why };
    }
    return s.face.open ? { at: 'intro' } : { at: 'id' };
  };

  const [step, setStep] = useState<Step>(() => (initial && stepFor(initial)) || { at: 'loading' });
  const [busy, setBusy] = useState(false);
  const [face, setFace] = useState(initial?.face ?? { open: true, left: 5 });

  const show = (s: AgeCheckStatus) => {
    if (gone.current) return;
    setFace(s.face);
    const next = stepFor(s);
    if (next) setStep(next);
    else onPassed();
  };

  const load = () => {
    setStep({ at: 'loading' });
    AgeCheckService.status().then(show, () => setStep({ at: 'down' }));
  };
  // Once per opening: a new handler from the parent must not restart the check.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!initial || initial.status === 'passed') load(); }, []);

  const toId = (note?: string) => setStep({ at: 'id', note });
  const toFace = async () => {
    setBusy(true);
    const allowed = await ensureCameraPermission().catch(() => null);
    if (gone.current) return;
    setBusy(false);
    setStep(allowed?.granted ? { at: 'camera' } : { at: 'trouble', trouble: allowed?.canAskAgain ? 'refused' : 'blocked' });
  };
  const noAnswer = t('ageCheck.noAnswer', 'The face check is not answering. Try again soon, or use your ID.');

  /** Where things stand now, with a line about the try that just ended. */
  const settle = async (note: string) => {
    const now = await AgeCheckService.status().catch(() => null);
    if (gone.current) return;
    if (!now) return setStep({ at: 'intro', note });
    if (now.status !== 'none' && now.status !== 'rejected') return show(now);
    setFace(now.face);
    setStep(now.face.open ? { at: 'intro', note } : { at: 'id', note });
  };

  const begin = async () => {
    try {
      const { id, moves } = await AgeCheckService.startFace();
      attempt.current = id;
      return moves;
    } catch (error) {
      // Out of tries, or decided on another device: the server knows which.
      await settle(noAnswer);
      throw error;
    }
  };

  /**
   * Sends the photos, and once more if the connection dropped. The same try
   * only ever counts once, so when the first one did arrive, its outcome is
   * read from the account instead.
   */
  const send = async (photos: string[]): Promise<AgeFaceAnswer | null> => {
    const id = attempt.current;
    let dropped = false;
    try {
      return await AgeCheckService.sendFace(id, photos);
    } catch (error) {
      if (!unanswered(error)) throw error;
      dropped = true;
    }
    await wait(1_500);
    try {
      return await AgeCheckService.sendFace(id, photos);
    } catch (error) {
      if (!dropped || codeOf(error) !== 'AGE_CHECK_EXPIRED') throw error;
    }
    for (let i = 0; i < 5 && !gone.current; i++) {
      const now = await AgeCheckService.status().catch(() => null);
      if (now?.status === 'passed') return { result: 'passed' };
      if (now && !now.face.open) return { result: 'id_needed' };
      await wait(4_000);
    }
    return null;
  };

  const check = async (photos: string[]) => {
    setStep({ at: 'checking', photo: photos[0] });
    try {
      const answer = await send(photos);
      if (gone.current) return;
      if (!answer) return await settle(noAnswer);
      if (answer.result === 'passed') return onPassed();
      if (answer.result === 'id_needed') {
        setFace({ open: false, left: 0 });
        return toId(t('ageCheck.needId', 'We could not tell from your face alone. This happens to plenty of adults. A photo ID settles it.'));
      }
      await settle({
        face: t('ageCheck.retryFace', 'We could not see your face well. Find better light and take off glasses, hats or masks.'),
        live: t('ageCheck.retryLive', 'We need to see you live at the camera, on your own.'),
        moves: t('ageCheck.retryMoves', 'We missed one of the moves. Hold each one until the ring fills.'),
      }[answer.hint]);
    } catch (error) {
      await settle(codeOf(error) === 'AGE_CHECK_EXPIRED' ? t('ageCheck.tookLong', 'That took too long, so we stopped. Start again when you are ready.') : noAnswer);
    }
  };

  switch (step.at) {
    case 'loading':
      return (
        <View style={[styles.panel, styles.wait]}>
          <ActivityIndicator color="rgba(255,255,255,0.9)" />
          <Text style={styles.text}>{t('ageCheck.loading', 'One moment')}</Text>
        </View>
      );
    case 'checking':
      return <Checking photo={step.photo} />;
    case 'down':
      return (
        <Panel text={t('ageCheck.down', 'The age check is not available right now. Try again soon.')}>
          <KitButton label={t('ageCheck.tryAgain', 'Try again')} onPress={load} />
        </Panel>
      );
    case 'camera':
      return (
        <View style={styles.panel}>
          <FaceCamera begin={begin} onDone={uris => void check(uris)} onTrouble={() => setStep({ at: 'trouble', trouble: 'busy' })} />
          <KitButton variant="quiet" label={t('ageCheck.useId', 'Use a photo ID instead')} onPress={() => toId()} />
        </View>
      );
    case 'trouble':
      return <CameraHelp trouble={step.trouble} busy={busy} onRetry={() => void toFace()} onId={() => toId()} />;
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
      return <IdStep note={step.note} onSent={show} onFace={face.open ? () => setStep({ at: 'intro' }) : undefined} />;
    case 'intro':
      return (
        <Panel
          title={t('ageCheck.title', 'Quick age check')}
          text={step.note ? undefined : t('ageCheck.intro', 'Look at the camera and make two small moves. A computer guesses your age from your face, which takes about ten seconds.')}
          note={step.note && face.left < 5 ? `${step.note}\n${t('ageCheck.triesLeft', { defaultValue: 'Tries left today: {{left}}', left: face.left })}` : step.note}
          small={t('ageCheck.facePrivacy', 'Your photos are used for this check only and are never saved. We keep just the answer.')}
        >
          <KitButton disabled={busy} label={step.note ? t('ageCheck.tryAgain', 'Try again') : t('ageCheck.start', 'Agree and start')} onPress={() => void toFace()} />
          <KitButton variant="quiet" disabled={busy} label={t('ageCheck.useId', 'Use a photo ID instead')} onPress={() => toId()} />
        </Panel>
      );
  }
}

/** The photo just taken stays in the circle while the server looks, so nothing jumps. */
function Checking({ photo }: { photo: string }) {
  const { t } = useTranslation();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(setSlow, SLOW_MS, true);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={styles.panel}>
      <FaceStage step={3} line={t('ageCheck.checkingLong', 'Checking your photos')} under={slow ? t('ageCheck.checkingSlow', 'Still going. This can take up to a minute.') : undefined} busy>
        <Image source={{ uri: photo }} style={[StyleSheet.absoluteFill, { transform: [{ scaleX: -1 }] }]} resizeMode="cover" />
      </FaceStage>
      {/* The button under the camera was here: without its room the picture would drop. */}
      <View style={{ height: 44 }} />
    </View>
  );
}

/** What to do about the camera, before anyone is asked for their ID. */
function CameraHelp({ trouble, busy, onRetry, onId }: { trouble: Trouble; busy: boolean; onRetry: () => void; onId: () => void }) {
  const { t } = useTranslation();
  const retry = useRef(onRetry);
  retry.current = onRetry;
  const blocked = trouble === 'blocked';
  // Back from the phone's settings with the camera on: carry on without another tap.
  useEffect(() => {
    if (!blocked) return;
    let off = false;
    const back = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      Camera.getCameraPermissionsAsync().then(p => { if (p.granted && !off) retry.current(); }, () => {});
    });
    return () => { off = true; back.remove(); };
  }, [blocked]);
  return (
    <Panel
      title={trouble !== 'busy' ? t('ageCheck.blockedTitle', 'Turn on your camera') : t('ageCheck.busyTitle', 'Your camera is busy')}
      text={blocked ? t('ageCheck.blockedTextApp', 'Allow the camera for Riftn in your phone settings, then come back here.') : trouble === 'refused' ? t('ageCheck.refusedText', 'The check needs it to see your face. Tap below and allow it.') : t('ageCheck.busyTextApp', 'Another app may be using it. Close that, then try again.')}
    >
      <KitButton
        disabled={busy}
        label={blocked ? t('ageCheck.openSettings', 'Open settings') : t('ageCheck.tryAgain', 'Try again')}
        onPress={() => { if (blocked) void openAppSettings(); else onRetry(); }}
      />
      <KitButton variant="quiet" label={t('ageCheck.useId', 'Use a photo ID instead')} onPress={onId} />
    </Panel>
  );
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
  panel: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24, gap: 10 },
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
