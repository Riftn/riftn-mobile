/**
 * Where a creation is watched: a wall of dots that moves while the work is on,
 * then becomes the picture, in the same place and at the same size. The makers
 * report no progress, so what it says is how long it has been, and how long it
 * usually takes this person.
 */
import React, { memo, useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../context/ThemeContext';
import { useAmbientMotion } from '../../hooks/useAmbientMotion';
import { isLowEndDevice } from '../../libs/deviceTier';
import { promptPalette } from '../../libs/paintPalette';
import { optionalSkia } from '../../libs/skia';
import { turnStartedAt } from '../../libs/turnId';
import { usualSeconds } from '../../libs/usualTime';
import { MOTION } from '../../theme/motion';
import { PassingLight, WaitingShape } from './GenerationSkeleton';

let dots: typeof import('./DotWall') | null | undefined;
function getDots(): typeof import('./DotWall') | null {
  if (dots === undefined) {
    const made = optionalSkia(() => require('./DotWall') as typeof import('./DotWall'));
    dots = made?.canDrawDots ? made : null;
  }
  return dots;
}

const LOW_END = isLowEndDevice();
/** Where the waves stand for a phone that keeps them still, in milliseconds. */
const STILL_AT = 9000;
const GROUND = { dark: '#0a0b0d', light: '#f6f5f2' };

export type PaintingKind = 'image' | 'video' | 'model3d';
const STAGE = { image: 'creator.paintingPicture', video: 'creator.makingVideo', model3d: 'creator.sculptingModel' } as const;

/** What the wall says, over its foot. */
const Words: React.FC<{ stage: string; meta: string }> = ({ stage, meta }) => {
  const { isLight } = useAppTheme();
  const ink = isLight ? 'hsla(240,8%,7%,1)' : 'hsla(0,0%,100%,1)';
  const under = isLight ? 'hsla(45,18%,96%,' : 'hsla(220,13%,5%,';
  return (
    <>
      <LinearGradient pointerEvents="none" colors={[`${under}0)`, `${under}0.72)`, `${under}0.94)`]} locations={[0, 0.45, 0.8]} style={s.scrim} />
      <View style={s.words}>
        <Text style={[s.stage, { color: ink }]}>{stage}</Text>
        <Text style={[s.meta, { color: ink }]}>{meta}</Text>
      </View>
    </>
  );
};

export interface PaintingProps {
  kind: PaintingKind;
  /** Still being made. */
  waiting: boolean;
  /** What it is made from and by. Not known for a wait that outlived the app. */
  start?: { prompt: string; maker: string };
  /** The turn it belongs to, which knows when it began (libs/turnId). */
  turnId?: string;
  width: number;
  height: number;
  /** A picture the dots can turn into. Anything else shows through once it is ready. */
  picture?: string;
  /** What has been made can be seen now. */
  ready: boolean;
  /** The dots are going. */
  onOver?: () => void;
  /** What has been made. It lies under the dots until they have gone. */
  children?: React.ReactNode;
}

/**
 * One wall from the first dot to the finished thing. It stays mounted when the
 * result comes: a second one in its place would blink on a phone.
 */
export const Painting: React.FC<PaintingProps> = memo(({ kind, waiting, start, turnId, width, height, picture, ready, onOver, children }) => {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const reduced = useReducedMotion();
  const ambient = useAmbientMotion();
  const [wall] = useState(() => (waiting ? {
    palette: promptPalette(start?.prompt ?? turnId ?? ''),
    usual: start ? usualSeconds(start.maker) : null,
    since: turnStartedAt(turnId) ?? Date.now(),
  } : null));
  const [stage, setStage] = useState<'on' | 'leaving' | 'gone'>(waiting ? 'on' : 'gone');
  const clock = useSharedValue(reduced || LOW_END ? STILL_AT : 0);
  const seen = useSharedValue(1);
  const said = useSharedValue(1);
  const wallLook = useAnimatedStyle(() => ({ opacity: seen.value }));
  const wordsLook = useAnimatedStyle(() => ({ opacity: said.value }));

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!waiting) {
      said.value = withTiming(0, { duration: MOTION.backdropIn });
      return;
    }
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [waiting, said]);

  const drawn = stage === 'gone' ? null : getDots();
  const through = !waiting && !!picture && !!drawn && !reduced && !LOW_END;
  const leave = useCallback(() => setStage((at) => (at === 'on' ? 'leaving' : at)), []);
  // Nothing to turn into: it is ready, or a while has passed.
  useEffect(() => {
    if (waiting || through || stage !== 'on') return;
    if (ready) { leave(); return; }
    const late = setTimeout(leave, 8000);
    return () => clearTimeout(late);
  }, [waiting, through, ready, stage, leave]);
  // It fades where it stands and is taken away after, because a drawing goes white when its view is.
  useEffect(() => {
    if (stage !== 'leaving') return;
    onOver?.();
    seen.value = withTiming(0, { duration: MOTION.close }, () => { runOnJS(setStage)('gone'); });
  }, [stage, seen, onOver]);

  if (!wall || stage === 'gone') return <View style={[s.wall, { width, height }]}>{children}</View>;

  const seconds = Math.max(0, Math.floor((now - wall.since) / 1000));
  const spent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const { usual } = wall;
  const time = usual === null ? '' : usual < 55
    ? t('liveStudio.polls.seconds', { count: Math.max(5, Math.round(usual / 5) * 5) })
    : t('liveStudio.polls.minutes', { count: Math.max(1, Math.round(usual / 60)) });
  const hint = usual === null ? '' : seconds > usual * 1.6 + 5 ? t('creator.longerThanUsual') : t('creator.usuallyAbout', { time });
  const ground = isLight ? GROUND.light : GROUND.dark;
  return (
    <View style={[s.wall, { width, height }]}>
      {children}
      <Animated.View needsOffscreenAlphaCompositing pointerEvents="none" style={[StyleSheet.absoluteFill, s.over, wallLook]}>
        {drawn
          ? (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: ground }]}>
              <drawn.DotWall width={width} height={height} palette={wall.palette} ground={ground} light={isLight} clock={clock}
                paused={reduced || !ambient} picture={through ? picture : undefined} onSettled={leave} />
              {LOW_END && !reduced && <PassingLight />}
            </View>
          )
          : <WaitingShape style={StyleSheet.absoluteFill} />}
        <Animated.View accessible={waiting} accessibilityRole="progressbar" accessibilityLabel={t(STAGE[kind])} style={[StyleSheet.absoluteFill, wordsLook]}>
          <Words stage={t(STAGE[kind])} meta={hint ? `${spent} · ${hint}` : spent} />
        </Animated.View>
      </Animated.View>
    </View>
  );
});

const s = StyleSheet.create({
  wall: { borderRadius: 12, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.04)' },
  over: { borderRadius: 12, overflow: 'hidden' },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 104 },
  words: { position: 'absolute', left: 12, right: 12, bottom: 12, gap: 2 },
  stage: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  meta: { fontSize: 13, lineHeight: 18, opacity: 0.86, fontVariant: ['tabular-nums'] },
});
