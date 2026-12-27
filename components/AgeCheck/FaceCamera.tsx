import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { CameraView } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import Svg, { Circle } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { haptic } from '../../libs/haptics';
import { KeepDarkScope } from '../../libs/jsx/tone';
import type { AgeMove } from '../../services/age-check.service';

const BACKDROP = '#0B0B0C';
/** Time to read the line and hold the pose before each photo. */
const POSE_MS = 3_200;
const TICK_MS = 80;
const R = 48;
const C = 2 * Math.PI * R;
const PART = C / 3 - 5;

/**
 * The camera in a circle with a ring in three parts, one per photo: look
 * straight ahead, then two moves. The part being held fills up, then the photo
 * is taken. Same check as the website, on a timer instead of face tracking.
 */
export default function FaceCamera({ moves, onDone, onNoCamera }: { moves: AgeMove[]; onDone: (uris: string[]) => void; onNoCamera: () => void }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState(0);
  const latest = useRef({ onDone, onNoCamera });
  latest.current = { onDone, onNoCamera };
  const uris = useRef<string[]>([]);

  useEffect(() => {
    if (!ready || step > 2) return;
    let off = false;
    const from = Date.now();
    setHeld(0);
    const timer = setInterval(() => {
      const part = Math.min(1, (Date.now() - from) / POSE_MS);
      setHeld(part);
      if (part < 1) return;
      clearInterval(timer);
      void (async () => {
        try {
          const shot = await camera.current!.takePictureAsync({ quality: 0.8, shutterSound: false });
          const small = await ImageManipulator.manipulateAsync(shot!.uri, [{ resize: { width: 900 } }], { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG });
          if (off) return;
          uris.current.push(small.uri);
          haptic.select();
          setStep(uris.current.length);
          if (uris.current.length === 3) latest.current.onDone(uris.current);
        } catch {
          if (!off) latest.current.onNoCamera();
        }
      })();
    }, TICK_MS);
    return () => { off = true; clearInterval(timer); };
  }, [ready, step]);

  const words: Record<AgeMove, string> = {
    smile: t('ageCheck.moveSmile', 'Smile and show your teeth'),
    open_mouth: t('ageCheck.moveMouth', 'Open your mouth wide'),
    close_eyes: t('ageCheck.moveEyes', 'Close both eyes'),
    look_up: t('ageCheck.moveUp', 'Tip your head back and look up'),
    raise_hand: t('ageCheck.moveHand', 'Hold an open hand next to your face'),
  };
  const line = !ready ? t('ageCheck.cameraStarting', 'Starting your camera')
    : step === 0 ? t('ageCheck.lookStraight', 'Look straight at the camera')
      : step < 3 ? words[moves[step - 1]] : t('ageCheck.checking', 'Checking');

  const S = Math.min(Math.round(width * 0.68), 280);
  // Android's preview ignores rounded clipping: a ring in the backdrop colour masks the corners.
  const B = Math.ceil(S * 0.25);
  return (
    <KeepDarkScope>
      <View style={styles.stage}>
        <View style={{ width: S, height: S }}>
          <View style={[StyleSheet.absoluteFill, styles.lens, { borderRadius: S / 2 }]}>
            <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="front" mode="picture" mirror animateShutter={false} onCameraReady={() => setReady(true)} onMountError={onNoCamera} />
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', left: -B, top: -B, width: S + 2 * B, height: S + 2 * B, borderRadius: (S + 2 * B) / 2, borderWidth: B, borderColor: BACKDROP }} />
          <View pointerEvents="none" style={styles.ring}>
            <Svg viewBox="0 0 100 100" width="100%" height="100%">
              {[0, 1, 2].map(part => {
                const fill = step > part ? 1 : step === part && ready ? held : 0;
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
      </View>
    </KeepDarkScope>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center', gap: 28, paddingVertical: 28, overflow: 'hidden', borderRadius: 16, backgroundColor: BACKDROP },
  lens: { overflow: 'hidden', backgroundColor: '#000' },
  ring: { position: 'absolute', left: -9, top: -9, right: -9, bottom: -9 },
  line: { minHeight: 22, paddingHorizontal: 16, textAlign: 'center', color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});
