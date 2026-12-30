/**
 * The stream pet, the app side of web's PetSprite: a painting for each stage of
 * the creature it grows into. It bobs when it is happy, sways when it is hungry,
 * breathes with its eyes shut and floating z's when it is asleep, and wobbles
 * while it is still an egg. With `alive` its wings, tail and flames move too. A
 * bump of `chomp` plays one happy hop (a viewer's snack).
 *
 * It looks the same in every theme: the pet is its creator's.
 */
import React, { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import Motion, { useAnimatedStyle, useReducedMotion } from "react-native-reanimated";
import { optionalSkia } from "../../libs/skia";
import { PET_STAGES, type PetColor, type PetLook, type PetMood, type PetStage } from "../../services/stream-pet.service";
import type { PetLegs } from "./PetAlive";
import { petArt } from "./pet-art";
import { petFaces } from "./pet-rigs";

const PetAlive = optionalSkia(() => (require("./PetAlive") as typeof import("./PetAlive")).default);

/** How much of its box each stage fills, so a young pet looks small beside a legend. */
const SCALE: Record<PetStage, number> = { egg: 0.78, baby: 0.7, kid: 0.8, teen: 0.9, grown: 0.97, legend: 1 };
/** Up to this size a pet is a badge: the small picture is enough. */
const BADGE_SIZE = 40;

interface Props {
  look: PetLook;
  color: PetColor;
  stage: PetStage;
  mood: PetMood;
  size?: number;
  chomp?: number;
  /**
   * Fill the box at any stage, so a small young pet is as big as a grown one.
   * For badges by a name, where it has to match the other badges.
   */
  fit?: boolean;
  /** Move its wings, tail and flames. For the few pets that are the thing to look at. */
  alive?: boolean;
  /** Turn it to look left, whichever way it was painted. */
  lookLeft?: boolean;
  /** How its legs are going while it walks. */
  legs?: { readonly value: PetLegs };
  /** Fill its shape with one colour. */
  tint?: string;
}

function useLoop(duration: number, run: boolean) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    if (!run) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: duration / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: duration / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, duration, run]);
  return v;
}

/** The still picture can only flip; the moving one turns itself round. */
function Turning({ legs, children }: { legs?: Props["legs"]; children: ReactNode }) {
  return legs ? <Flipped legs={legs}>{children}</Flipped> : <>{children}</>;
}
function Flipped({ legs, children }: { legs: NonNullable<Props["legs"]>; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: legs.value.turn }] }));
  return <Motion.View style={[StyleSheet.absoluteFill, style]}>{children}</Motion.View>;
}

export default function PetSprite({ look, color, stage, mood, size = 96, chomp = 0, fit = false, alive = false, lookLeft = false, legs, tint }: Props) {
  const still = useReducedMotion();
  const [painted, setPainted] = useState(false);
  const egg = stage === "egg" || mood === "egg";
  const index = egg ? 0 : PET_STAGES.indexOf(stage);
  const asleep = mood === "asleep" && !egg;
  const box = size * (fit ? 1 : SCALE[PET_STAGES[index]]);
  const badge = size <= BADGE_SIZE;
  const moves = alive && !badge && !egg && !still && !!PetAlive;
  // The moving pet breathes by itself; only a hungry one still sways.
  const loops = !still && (egg || mood === "hungry" || !(moves && painted));
  const loop = useLoop(egg ? 2800 : asleep ? 4200 : mood === "hungry" ? 3200 : 2400, loops);
  const dozing = asleep && !badge;
  const z = useLoop(3000, dozing && !still);
  const hop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!chomp) return;
    hop.setValue(0);
    Animated.sequence([
      Animated.timing(hop, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(hop, { toValue: 0, friction: 4, tension: 120, useNativeDriver: true }),
    ]).start();
  }, [chomp, hop]);

  // Each interpolate() is a new animated node that has to be created and wired
  // up natively. Built once per look, not on every render of the row it is in.
  const bodyStyle = useMemo(() => {
    const hopY = hop.interpolate({ inputRange: [0, 1], outputRange: [0, -box * 0.14] });
    let motion: any[];
    if (egg) motion = [{ rotate: loop.interpolate({ inputRange: [0, 0.5, 1], outputRange: ["-4deg", "0deg", "4deg"] }) }];
    else if (asleep) motion = [{ scaleY: loop.interpolate({ inputRange: [0, 1], outputRange: [1, 0.95] }) }, { scaleX: loop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }];
    else if (mood === "hungry") motion = [{ rotate: loop.interpolate({ inputRange: [0, 1], outputRange: ["-3deg", "3deg"] }) }];
    else motion = [{ translateY: loop.interpolate({ inputRange: [0, 1], outputRange: [0, -box * 0.05] }) }];
    return {
      position: "absolute" as const,
      left: (size - box) / 2,
      bottom: 0,
      width: box,
      height: box,
      transform: [{ translateY: box / 2 }, ...motion, { translateY: hopY }, { translateY: -box / 2 }],
    };
  }, [hop, loop, egg, asleep, mood, size, box]);
  const zStyle = useMemo(() => (!dozing ? null : {
    position: "absolute" as const,
    left: size * 0.78,
    top: -size * 0.04,
    color: "#ffffff",
    fontWeight: "700" as const,
    fontSize: Math.max(9, size * 0.15),
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowRadius: 3,
    opacity: z.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.9, 0] }),
    transform: [
      { translateX: z.interpolate({ inputRange: [0, 1], outputRange: [0, size * 0.06] }) },
      { translateY: z.interpolate({ inputRange: [0, 1], outputRange: [size * 0.04, -size * 0.1] }) },
    ],
  }), [dozing, z, size]);

  return (
    <View style={{ width: size, height: size }} pointerEvents="none" testID={`pet-${look}-${PET_STAGES[index]}`}>
      <Animated.View style={bodyStyle}>
        <View style={[StyleSheet.absoluteFill, lookLeft && petFaces(look, index) > 0 ? { transform: [{ scaleX: -1 }] } : null]}>
          <Turning legs={legs}>
            <Image
              source={petArt(look, color, index, badge ? "small" : asleep ? "asleep" : "full")}
              style={[StyleSheet.absoluteFill, { opacity: moves && painted ? 0 : 1 }]}
              contentFit="contain"
              contentPosition="bottom"
              cachePolicy="memory-disk"
              tintColor={tint}
              accessible={false}
            />
          </Turning>
          {moves && PetAlive ? <PetAlive look={look} color={color} stage={index} asleep={asleep} size={box} legs={legs} onPainted={setPainted} /> : null}
        </View>
      </Animated.View>
      {zStyle ? <Animated.Text style={zStyle}>z</Animated.Text> : null}
    </View>
  );
}
