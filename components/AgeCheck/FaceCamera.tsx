import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { CameraView } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import Svg, { Circle } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { haptic } from '../../libs/haptics';
import { isDarkPhoto } from '../../libs/photo-light';
import { KeepDarkScope } from '../../libs/jsx/tone';
import { KitButton } from '../page/PageKit';
import type { AgeMove } from '../../services/age-check.service';

const BACKDROP = '#0B0B0C';
/** Time to read the move, then to hold it while the ring fills. */
const READ_MS = 1_300;
const POSE_MS = 2_600;
const TICK_MS = 80;
const R = 48;
const C = 2 * Math.PI * R;
const PART = C / 3 - 5;

interface FaceCameraProps {
  /** Asks the server for the two moves. */
  begin: () => Promise<AgeMove[]>;
  onDone: (uris: string[]) => void;
  /** The camera did not start, or stopped. */
  onTrouble: () => void;
}

/**
 * The camera in a circle with a ring in three parts, one per photo: look
 * straight ahead, then two moves. The first photo is taken when the person
 * says so. Then each move has time to be read, and its part of the ring fills
 * while it is held. Same check as the website, without its face tracking.
 */
export default function FaceCamera({ begin, onDone, onTrouble }: FaceCameraProps) {
  const { t } = useTranslation();
  const camera = useRef<CameraView>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [moves, setMoves] = useState<AgeMove[] | null>(null);
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState(0);
  const [taking, setTaking] = useState(false);
  const [dark, setDark] = useState(false);
  /** Goes up when the app comes back to the front: the move it left starts over. */
  const [round, setRound] = useState(0);
  const ready = cameraOn && !!moves;
  const latest = useRef({ begin, onDone, onTrouble });
  latest.current = { begin, onDone, onTrouble };
  const uris = useRef<string[]>([]);
  const gone = useRef(false);

  useEffect(() => {
    gone.current = false;
    // When it fails the parent has already said what is wrong.
    latest.current.begin().then(asked => { if (!gone.current) setMoves(asked); }, () => {});
    const back = AppState.addEventListener('change', state => { if (state === 'active') setRound(n => n + 1); });
    return () => { gone.current = true; back.remove(); };
  }, []);

  const take = async () => {
    const shot = await camera.current!.takePictureAsync({ quality: 0.8, shutterSound: false });
    return (await ImageManipulator.manipulateAsync(shot!.uri, [{ resize: { width: 900 } }], { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG })).uri;
  };
  const keep = (uri: string) => {
    uris.current.push(uri);
    haptic.press();
    setStep(uris.current.length);
    if (uris.current.length === 3) latest.current.onDone(uris.current);
  };

  const takeFirst = async () => {
    if (!ready || taking) return;
    setTaking(true);
    try {
      const uri = await take();
      // Said once. After that it is the server's call.
      const tooDark = !dark && await isDarkPhoto(uri);
      if (gone.current) return;
      if (tooDark) setDark(true);
      else keep(uri);
    } catch {
      if (!gone.current) latest.current.onTrouble();
    } finally {
      if (!gone.current) setTaking(false);
    }
  };

  useEffect(() => {
    if (step < 1 || step > 2) return;
    let off = false;
    const from = Date.now() + READ_MS;
    setHeld(0);
    const timer = setInterval(() => {
      const part = Math.max(0, Math.min(1, (Date.now() - from) / POSE_MS));
      setHeld(part);
      if (part < 1) return;
      clearInterval(timer);
      take().then(uri => { if (!off) keep(uri); }, () => { if (!off) latest.current.onTrouble(); });
    }, TICK_MS);
    return () => { off = true; clearInterval(timer); };
    // One run per move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, round]);

  const words: Record<AgeMove, string> = {
    smile: t('ageCheck.moveSmile', 'Smile and show your teeth'),
    open_mouth: t('ageCheck.moveMouth', 'Open your mouth wide'),
    close_eyes: t('ageCheck.moveEyesHold', 'Close both eyes for two seconds'),
    look_up: t('ageCheck.moveUp', 'Tip your head back and look up'),
    raise_hand: t('ageCheck.moveHand', 'Hold an open hand next to your face'),
  };
  const line = !ready ? t('ageCheck.cameraStarting', 'Starting your camera')
    : step === 0 ? taking ? t('ageCheck.lookStraight', 'Look straight at the camera')
      : dark ? t('ageCheck.tooDark', 'It is too dark. Turn on a light or face a window.') : t('ageCheck.fit', 'Fit your face in the circle, then tap the button')
      : step < 3 ? words[moves![step - 1]] : t('ageCheck.checking', 'Checking');

  return (
    <FaceStage
      step={step}
      held={held}
      line={line}
      action={<KitButton disabled={!ready || taking} label={t('ageCheck.ready', 'I am ready')} onPress={() => void takeFirst()} />}
    >
      <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="front" mode="picture" mirror animateShutter={false} onCameraReady={() => setCameraOn(true)} onMountError={onTrouble} />
    </FaceStage>
  );
}

interface FaceStageProps {
  /** How many of the three photos are taken. */
  step: number;
  /** How far the part being held has filled, 0 to 1. */
  held?: number;
  line: string;
  under?: string;
  busy?: boolean;
  /** Shown before the first photo. Its place is kept after that, so the picture never moves. */
  action?: React.ReactNode;
  children: React.ReactNode;
}

/** The round picture, its ring and its line. Also shown, with the first photo in it, while the server looks. */
export function FaceStage({ step, held = 0, line, under, busy, action, children }: FaceStageProps) {
  const { width } = useWindowDimensions();
  const S = Math.min(Math.round(width * 0.68), 280);
  // Android's preview ignores rounded clipping: a ring in the backdrop colour masks the corners.
  const B = Math.ceil(S * 0.25);
  const hidden = step > 0;
  return (
    <KeepDarkScope>
      <View style={styles.stage}>
        <View style={{ width: S, height: S }}>
          <View style={[StyleSheet.absoluteFill, styles.lens, { borderRadius: S / 2 }]}>{children}</View>
          <View pointerEvents="none" style={{ position: 'absolute', left: -B, top: -B, width: S + 2 * B, height: S + 2 * B, borderRadius: (S + 2 * B) / 2, borderWidth: B, borderColor: BACKDROP }} />
          <View pointerEvents="none" style={styles.ring}>
            <Svg viewBox="0 0 100 100" width="100%" height="100%">
              {[0, 1, 2].map(part => {
                const fill = step > part ? 1 : step === part ? held : 0;
                const turn = `rotate(${-90 + part * 120 + 9} 50 50)`;
                return (
                  <React.Fragment key={part}>
                    <Circle cx={50} cy={50} r={R} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={2.2} strokeLinecap="round" strokeDasharray={`${PART} ${C}`} transform={turn} />
                    {fill > 0 && <Circle cx={50} cy={50} r={R} fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeDasharray={`${PART * fill} ${C}`} transform={turn} />}
                  </React.Fragment>
                );
              })}
            </Svg>
          </View>
        </View>
        <Text accessibilityLiveRegion="polite" style={styles.line}>{line}</Text>
        <View style={styles.under}>
          {busy ? <ActivityIndicator color="rgba(255,255,255,0.9)" /> : null}
          {under ? <Text accessibilityLiveRegion="polite" style={styles.underText}>{under}</Text> : null}
          {action ? (
            <View style={[styles.action, hidden && { opacity: 0 }]} pointerEvents={hidden ? 'none' : 'auto'} accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}>{action}</View>
          ) : null}
        </View>
      </View>
    </KeepDarkScope>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center', gap: 20, paddingTop: 28, paddingBottom: 20, overflow: 'hidden', borderRadius: 16, backgroundColor: BACKDROP },
  lens: { overflow: 'hidden', backgroundColor: '#000' },
  under: { alignSelf: 'stretch', minHeight: 44, justifyContent: 'center', gap: 8, paddingHorizontal: 20 },
  underText: { textAlign: 'center', color: 'rgba(255,255,255,0.72)', fontSize: 14, lineHeight: 19 },
  action: { alignSelf: 'stretch' },
  ring: { position: 'absolute', left: -9, top: -9, right: -9, bottom: -9 },
  line: { minHeight: 44, paddingHorizontal: 16, textAlign: 'center', color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});
