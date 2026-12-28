/**
 * Lets the pet on a live wander, the app side of web's use-pet-walk.ts: out into
 * the picture and back, further and higher the more it has grown (see petStep).
 * It stays at home while it is held, talked to or asleep, and for anyone who
 * asked for less motion. All on the UI thread.
 */
import { useCallback, useEffect } from "react";
import { useFrameCallback, useReducedMotion, useSharedValue, type SharedValue } from "react-native-reanimated";
import type { PetLook } from "../../services/stream-pet.service";
import { petStep } from "./pet-rigs";

/** Longest side of the pet on a live, by stage. */
const LIVE_SIZE = [56, 64, 78, 94, 110, 128];
/** The space those sizes are for; a smaller one gets a smaller pet. */
const FULL_AREA = 380;
const EDGE = 8;
/** Seconds to walk back when it is called home. */
const HOME_IN = 0.45;

export const petLiveSize = (stage: number, scale = 1) => Math.round(LIVE_SIZE[stage] * scale);
export const petLiveScale = (width: number, height: number) => Math.max(0.6, Math.min(1, Math.min(width, height) / FULL_AREA));

export interface PetPose {
  /** Points from home. */
  x: number;
  y: number;
  /** 1 looking left, -1 looking right, in between while it turns round. */
  turn: number;
  tilt: number;
  /** Strides taken, and how much its legs are at it. */
  stride: number;
  going: number;
}

const REST: PetPose = { x: 0, y: 0, turn: 1, tilt: 0, stride: 0, going: 0 };

/** Space round the pet's home. */
export interface PetRoom {
  left: number;
  right: number;
  up: number;
}

interface Options {
  look: PetLook;
  stage: number;
  asleep: boolean;
  hold: boolean;
  /** A worklet: asked each time it sets out. */
  room: () => PetRoom;
}

export interface PetWalk {
  pose: SharedValue<PetPose>;
  /** Worklet: a hand picks it up. Says where it stood, from home; that spot then counts as home. */
  grab: () => { x: number; y: number };
  /** Worklet: the hand lets go. */
  release: () => void;
}

export function usePetWalk({ look, stage, asleep, hold, room }: Options): PetWalk {
  const still = useReducedMotion();
  const pose = useSharedValue(REST);
  /** Seconds into its walk, and how much of the way home it has been called. */
  const clock = useSharedValue(0);
  const home = useSharedValue(0);
  const held = useSharedValue(hold);
  const grabbed = useSharedValue(false);
  const space = useSharedValue({ side: 0, up: 0, mirror: false });
  const walks = !asleep && !still;

  useEffect(() => {
    held.value = hold;
  }, [held, hold]);
  useEffect(() => {
    clock.value = 0;
    if (!walks) pose.value = REST;
  }, [clock, pose, look, stage, walks]);

  useFrameCallback(({ timeSincePreviousFrame }) => {
    const dt = Math.min(0.1, (timeSincePreviousFrame ?? 16) / 1000);
    const stay = held.value || grabbed.value;
    home.value = Math.max(0, Math.min(1, home.value + (stay ? dt : -dt) / HOME_IN));
    if (home.value === 1) clock.value = 0;
    else if (!stay) {
      if (clock.value === 0) {
        const { left, right, up } = room();
        space.value = { side: Math.max(left, right) - EDGE, up: Math.max(0, up - EDGE), mirror: right > left };
      }
      clock.value += dt;
    }
    const step = petStep(look, stage, clock.value, space.value.side);
    const away = 1 - home.value * home.value * (3 - 2 * home.value);
    const side = space.value.mirror ? -1 : 1;
    pose.value = {
      x: step.x * side * away,
      y: Math.max(step.y, -space.value.up) * away,
      turn: (-step.dir * side - 1) * away + 1,
      tilt: step.tilt * side * away,
      stride: step.stride,
      going: step.going * away,
    };
  }, walks);

  const grab = useCallback(() => {
    "worklet";
    const { x, y } = pose.value;
    pose.value = REST;
    clock.value = 0;
    home.value = 1;
    grabbed.value = true;
    return { x, y };
  }, [clock, grabbed, home, pose]);
  const release = useCallback(() => {
    "worklet";
    grabbed.value = false;
  }, [grabbed]);

  return { pose, grab, release };
}
