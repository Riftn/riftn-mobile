import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, useWindowDimensions } from 'react-native';
import Animated, {
  useSharedValue, useAnimatedStyle, useReducedMotion,
  withTiming, withSequence, cancelAnimation, Easing,
  type SharedValue,
} from 'react-native-reanimated';
import {
  LIVE_REACTION_EMOJI, REACTION_LANE_WIDTH, COMBO_GAP_MS,
  fountainDuration, fountainPose, fountainSize,
  type FountainLane, type LiveReactionType, type ReactionParticle,
} from '../../libs/live-reaction-flow';
import { useReactionParticles, type ReactionFlow } from '../../hooks/useReactions';
import { LiveHeartGlyph } from './LiveHeartGlyph';

export type ReactionType = LiveReactionType;
export type FloatingReaction = ReactionParticle;

/** One emoji on its way up. Driven by fountainPose, the same curve web draws. */
const FloatingBubble = memo(({ item, lane }: { item: FloatingReaction; lane: FountainLane }) => {
  const progress = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  const seed = Number(item.id);
  const own = !!item.own;
  const size = fountainSize(seed, own, !!item.big);
  // The heart draws its glow past its own outline, so its box is roomier.
  const box = Math.round(size * (item.type === 'HEART' ? 1.6 : 1.3));
  useEffect(() => {
    progress.value = withTiming(1, { duration: fountainDuration(seed, own), easing: Easing.linear });
    return () => cancelAnimation(progress);
  }, [progress, seed, own]);
  const style = useAnimatedStyle(() => {
    const pose = fountainPose(seed, own, progress.value, lane);
    // Reduced motion still floats: the climb is the point of a reaction.
    // It only drops the tilt and the swell.
    if (reducedMotion) return { opacity: pose.opacity, transform: [{ translateX: pose.x }, { translateY: pose.y }] };
    return {
      opacity: pose.opacity,
      transform: [
        { translateX: pose.x },
        { translateY: pose.y },
        { rotate: `${pose.rotate}deg` },
        { scale: pose.scale },
      ],
    };
  });
  // Drawn once into its own texture on Android, so the climb only moves and
  // fades that texture: without it every frame of a fading emoji with a
  // shadow was redrawn through an offscreen layer, which is where the climb
  // stuttered on mid-range phones with a video playing under it.
  return <>
    <Animated.View renderToHardwareTextureAndroid
      style={[{
        position: 'absolute', left: lane.fromX - box / 2, top: lane.fromY - box / 2,
        width: box, height: box, alignItems: 'center', justifyContent: 'center',
        zIndex: own ? 2 : 1,
      }, style]}>
      {item.type === 'HEART' ? <LiveHeartGlyph size={size} /> : (
        <Text allowFontScaling={false} style={{ fontSize: size, lineHeight: size * 1.2, textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } }}>
          {LIVE_REACTION_EMOJI[item.type]}
        </Text>
      )}
    </Animated.View>
    {item.value ? <ValueTag value={item.value} seed={seed} size={size} lane={lane} progress={progress} /> : null}
  </>;
});

/**
 * "+14" riding a badge holder's own reaction: what their tap adds to the
 * likes. Same path as the reaction, just above it and upright, and gone as it
 * reaches the counter. Plain bold white with the counter's text shadow.
 */
const ValueTag = memo(({ value, seed, size, lane, progress }: {
  value: number; seed: number; size: number; lane: FountainLane; progress: SharedValue<number>;
}) => {
  const reducedMotion = useReducedMotion();
  const style = useAnimatedStyle(() => {
    const pose = fountainPose(seed, true, progress.value, lane);
    if (reducedMotion) return { opacity: pose.opacity, transform: [{ translateX: pose.x }, { translateY: pose.y }] };
    return {
      opacity: pose.opacity,
      transform: [
        { translateX: pose.x },
        { translateY: pose.y },
        { scale: 0.72 + 0.28 * Math.min(1, pose.scale) },
      ],
    };
  });
  return <Animated.View style={[{
    position: 'absolute', left: lane.fromX - 40, top: lane.fromY - size * 0.95 - 10,
    width: 80, height: 20, alignItems: 'center', justifyContent: 'center', zIndex: 3,
  }, style]}>
    <Text allowFontScaling={false} style={{
      color: 'hsla(0, 0%, 100%, 1)', fontSize: 15, lineHeight: 19, fontWeight: '800', fontVariant: ['tabular-nums'],
      textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 },
    }}>
      +{value}
    </Text>
  </Animated.View>;
});

/**
 * How many of the viewer's own taps are in the current run. Taps closer than
 * COMBO_GAP_MS count as one run; it ends when they stop.
 */
function useCombo(reactions: FloatingReaction[]): { n: number; on: boolean } {
  const [combo, setCombo] = useState({ n: 0, on: false });
  const last = useRef({ id: 0, at: 0, n: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let newest = 0;
    let fresh = 0;
    for (const item of reactions) {
      if (!item.own) continue;
      const id = Number(item.id);
      if (id > last.current.id) fresh += 1;
      if (id > newest) newest = id;
    }
    if (!fresh) return;
    const now = Date.now();
    const n = (now - last.current.at <= COMBO_GAP_MS ? last.current.n : 0) + fresh;
    last.current = { id: newest, at: now, n };
    setCombo({ n, on: n >= 2 });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      last.current.n = 0;
      setCombo((c) => ({ n: c.n, on: false }));
    }, COMBO_GAP_MS);
  }, [reactions]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return combo;
}

/** "x5" by the foot of the fountain while the viewer keeps tapping. */
const ComboCount = memo(({ n, on, lane }: { n: number; on: boolean; lane: FountainLane }) => {
  const shown = useSharedValue(0);
  const beat = useSharedValue(1);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    shown.value = withTiming(on ? 1 : 0, { duration: on ? 160 : 200, easing: on ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic) });
  }, [on, shown]);
  useEffect(() => {
    if (reducedMotion || n < 2) return;
    beat.value = withSequence(withTiming(1.14, { duration: 0 }), withTiming(1, { duration: 160, easing: Easing.out(Easing.cubic) }));
  }, [n, beat, reducedMotion]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: reducedMotion ? 0 : (1 - shown.value) * 8 }, { scale: beat.value }],
  }));
  // Inside the lane, just above where the fountain starts.
  const top = Math.min(lane.h - 32, lane.fromY - 62);
  return <Animated.View style={[{
    position: 'absolute', top, left: lane.fromX - 30, width: 60, alignItems: 'center', zIndex: 3,
  }, style]}>
    <View style={{
      height: 26, paddingHorizontal: 9, borderRadius: 8, justifyContent: 'center',
      backgroundColor: 'hsla(240, 8%, 6%, 0.62)', borderWidth: 1, borderColor: 'hsla(0, 0%, 100%, 0.15)',
    }}>
      <Text allowFontScaling={false} style={{ color: 'hsla(0, 0%, 100%, 1)', fontSize: 13, lineHeight: 17, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
        x{n}
      </Text>
    </View>
  </Animated.View>;
});

const ReactionOverlay = ({ flow, bottom = 100, maxHeight, clip = true, counterFor }: {
  /** From useReactions. This overlay is the only thing that redraws as it moves. */
  flow: ReactionFlow;
  bottom?: number;
  /** Cap for the lane; defaults to about half the screen. */
  maxHeight?: number;
  /** False lets the emoji spill past the lane instead of being cut at its edge. */
  clip?: boolean;
  /** Set by a full-screen viewer: the drift may sway past the lane there. */
  counterFor?: string;
}) => {
  const reactions = useReactionParticles(flow);
  const combo = useCombo(reactions);
  const { height } = useWindowDimensions();
  const laneHeight = clip ? Math.min(maxHeight ?? 400, Math.round(height * 0.5)) : (maxHeight ?? Math.round(height * 0.5));
  // The fountain starts at the foot of the lane, over the like button, and
  // drifts up the side; the like counter ticks on its own.
  const lane: FountainLane = useMemo(
    () => ({ w: REACTION_LANE_WIDTH, h: laneHeight, fromX: REACTION_LANE_WIDTH - 30, fromY: laneHeight - 4 }),
    [laneHeight],
  );
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      // A full-screen viewer lets the drift sway past the lane's edge.
      style={{ position: 'absolute', right: 4, bottom, width: REACTION_LANE_WIDTH, height: laneHeight, overflow: clip && !counterFor ? 'hidden' : 'visible' }}>
      {reactions.map(item => <FloatingBubble key={item.id} item={item} lane={lane} />)}
      {combo.n >= 2 ? <ComboCount n={combo.n} on={combo.on} lane={lane} /> : null}
    </View>
  );
};

export default memo(ReactionOverlay);
