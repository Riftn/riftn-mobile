/**
 * The stream pet on a live, wandering about the picture, with whatever is
 * happening to it, the app side of web's PetOnAir: cookies fall in for a gift,
 * hearts rise for a treat, and it turns to light and comes back as its next stage
 * in a ring of confetti in its own colours. One clock per moment drives all of
 * it, on the native thread.
 */
import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import Motion, { useAnimatedStyle, useReducedMotion, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Defs, Ellipse, Path, RadialGradient, Stop } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { feederName, petPalette, PET_STAGES, type PetStage, type StreamPet } from "../../services/stream-pet.service";
import { petArt } from "./pet-art";
import { petOnAir, type PetMoment } from "./pet-moments";
import { petFloats } from "./pet-rigs";
import PetSprite from "./PetSprite";
import PetEvolution from "./PetEvolution";
import { petLiveSize, type PetPose } from "./use-pet-walk";

const COOKIES = [-20, 14, -6, 22, -14, 4];
const HEARTS = [-14, 10, -2];
const CONFETTI = Array.from({ length: 14 }, (_, i) => (i / 14) * Math.PI * 2);
const LINE_WIDTH = 260;

type Clock = Animated.Value;

/** Part of the moment's clock as its own 0 to 1, from `at` ms for `ms`. */
const span = (clock: Clock, total: number, at: number, ms: number, easing?: (v: number) => number) =>
  clock.interpolate({ inputRange: [at / total, Math.min(1, (at + ms) / total)], outputRange: [0, 1], extrapolate: "clamp", easing });

function Meal({ clock, ms }: { clock: Clock; ms: number }) {
  return (
    <>
      {COOKIES.map((x, i) => {
        const p = span(clock, ms, i * 360, 720, Easing.in(Easing.quad));
        return (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              left: "50%",
              top: "52%",
              marginLeft: -6.5,
              opacity: p.interpolate({ inputRange: [0, 0.2, 0.85, 1], outputRange: [0, 1, 1, 0] }),
              transform: [
                { translateX: p.interpolate({ inputRange: [0, 0.85, 1], outputRange: [x, x * 0.12, 0] }) },
                { translateY: p.interpolate({ inputRange: [0, 0.85, 1], outputRange: [-54, 2, 6] }) },
                { rotate: p.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "230deg"] }) },
                { scale: p.interpolate({ inputRange: [0, 0.85, 1], outputRange: [0.8, 1, 0.2] }) },
              ],
            }}
          >
            <Svg width={13} height={13} viewBox="0 0 16 16">
              <Circle cx="8" cy="8" r="7" fill="#e0a45c" stroke="#b97a35" strokeWidth="1.4" />
              <Circle cx="5.6" cy="6" r="1.3" fill="#5b3418" />
              <Circle cx="10.4" cy="7.2" r="1.3" fill="#5b3418" />
              <Circle cx="7.2" cy="10.8" r="1.3" fill="#5b3418" />
            </Svg>
          </Animated.View>
        );
      })}
    </>
  );
}

function Treat({ clock, ms }: { clock: Clock; ms: number }) {
  return (
    <>
      {HEARTS.map((x, i) => {
        const p = span(clock, ms, i * 280, 1500, Easing.out(Easing.quad));
        return (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              left: "50%",
              top: "14%",
              marginLeft: -7,
              opacity: p.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 0] }),
              transform: [
                { translateX: p.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, x, x * 1.5] }) },
                { translateY: p.interpolate({ inputRange: [0, 0.3, 1], outputRange: [16, 0, -26] }) },
                { scale: p.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1, 0.9] }) },
              ],
            }}
          >
            <Svg width={14} height={14} viewBox="0 0 16 16">
              <Path d="M8 14 C2 9.6 1.4 6.4 2.6 4.4 C4 2.2 7 2.6 8 5 C9 2.6 12 2.2 13.4 4.4 C14.6 6.4 14 9.6 8 14 Z" fill="#ff7aa8" />
            </Svg>
          </Animated.View>
        );
      })}
    </>
  );
}

function Confetti({ clock, ms, colors, reach: base }: { clock: Clock; ms: number; colors: string[]; reach: number }) {
  const p = span(clock, ms, 1550, 1900, Easing.out(Easing.quad));
  return (
    <>
      {CONFETTI.map((a, i) => {
        const reach = base * (1 + (i % 3) * 0.2);
        const x = Math.cos(a) * reach;
        const y = Math.sin(a) * reach;
        return (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              left: "50%",
              top: "52%",
              marginLeft: -3,
              marginTop: -4,
              width: 6,
              height: 8,
              borderRadius: 2,
              backgroundColor: colors[i % colors.length],
              opacity: p.interpolate({ inputRange: [0, 0.12, 0.6, 1], outputRange: [0, 1, 1, 0] }),
              transform: [
                { translateX: p.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, x, x] }) },
                { translateY: p.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, y, y + 20] }) },
                { rotate: p.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${190 + i * 59}deg`] }) },
                { scale: p.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.3, 1, 0.8] }) },
              ],
            }}
          />
        );
      })}
    </>
  );
}

/** A soft round light or shadow, `fade` at its middle. */
function Soft({ id, width, height, color, fade }: { id: string; width: number; height: number; color: string; fade: number }) {
  return (
    <Svg width={width} height={height}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor={color} stopOpacity={fade} />
          <Stop offset="45%" stopColor={color} stopOpacity={fade * 0.35} />
          <Stop offset="100%" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={width / 2} cy={height / 2} rx={width / 2} ry={height / 2} fill={`url(#${id})`} />
    </Svg>
  );
}

/** The old stage turns to light, the light takes the new shape, and the new stage steps out of it. */
function Growing({ clock, ms, pet, from, to, box, scale }: { clock: Clock; ms: number; pet: StreamPet; from: PetStage; to: PetStage; box: number; scale: number }) {
  const sprite = (stage: PetStage, size: number, tint?: string) => (
    <PetSprite look={pet.look} color={pet.color} stage={stage} mood={stage === "egg" ? "egg" : "happy"} size={size} fit lookLeft tint={tint} />
  );
  const layer = (stage: PetStage, style: any, light: any) => {
    const size = petLiveSize(PET_STAGES.indexOf(stage), scale);
    return (
      <Animated.View style={[{ position: "absolute", bottom: 0, left: (box - size) / 2, width: size, height: size }, style(size)]}>
        {sprite(stage, size)}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: light }]}>{sprite(stage, size, "#ffffff")}</Animated.View>
      </Animated.View>
    );
  };
  const old = span(clock, ms, 0, 1500);
  const next = span(clock, ms, 1350, 1900);
  const glow = span(clock, ms, 400, 2600);
  const around = (size: number, motion: any[]) => [{ translateY: size * 0.42 }, ...motion, { translateY: -size * 0.42 }];
  return (
    <>
      <Animated.View
        style={{
          position: "absolute",
          left: -box * 0.6,
          top: -box * 0.6,
          opacity: glow.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 0] }),
          transform: [{ scale: glow.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.3, 0.85, 1.15] }) }],
        }}
      >
        <Soft id="pet-glow" width={box * 2.2} height={box * 2.2} color="#ffffff" fade={0.75} />
      </Animated.View>
      {layer(
        from,
        (size: number) => ({
          opacity: old.interpolate({ inputRange: [0, 0.88, 1], outputRange: [1, 1, 0] }),
          transform: around(size, [
            { rotate: old.interpolate({ inputRange: [0, 0.12, 0.23, 0.34, 0.45, 0.56, 0.67, 0.88, 1], outputRange: ["0deg", "-5deg", "5deg", "-5deg", "5deg", "-5deg", "5deg", "0deg", "0deg"] }) },
            { scale: old.interpolate({ inputRange: [0, 0.67, 0.88, 1], outputRange: [1, 1.05, 0.92, 0.8] }) },
          ]),
        }),
        span(clock, ms, 200, 1100, Easing.in(Easing.quad)),
      )}
      {layer(
        to,
        (size: number) => ({
          opacity: next.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 1] }),
          transform: around(size, [{ scale: next.interpolate({ inputRange: [0, 0.38, 0.64, 1], outputRange: [0.55, 1.2, 1.16, 1] }) }]),
        }),
        span(clock, ms, 2000, 900).interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
      )}
    </>
  );
}

interface Props {
  pet: StreamPet;
  queue: PetMoment[];
  /** Against its full size, for a small space. */
  scale?: number;
  /** Who is watching, so their own snack reads "You fed". */
  me?: string | null;
  /** How its walk has it leaning (see usePetWalk). */
  pose: SharedValue<PetPose>;
}

export default function PetOnAir({ pet, queue, scale = 1, me, pose }: Props) {
  const { t } = useTranslation();
  const still = useReducedMotion();
  const moment = queue[0] ?? null;
  const shown = petOnAir(pet, queue);
  const grew = moment?.kind === "grew" ? moment : null;
  const [sceneId, setSceneId] = React.useState<number | null>(null);
  const inScene = !still && grew && sceneId === grew.id;
  const palette = petPalette(pet);
  const stage = PET_STAGES.indexOf(shown.stage);
  const size = petLiveSize(stage, scale);
  const clock = useRef(new Animated.Value(0)).current;
  // Back to the start while rendering, so a new moment never flashes its last frame.
  const playing = useRef<number | null>(null);
  if (playing.current !== (moment?.id ?? null)) {
    playing.current = moment?.id ?? null;
    clock.setValue(0);
  }
  const id = moment?.id;
  const ms = moment?.ms ?? 1;
  useEffect(() => {
    if (id == null) return;
    const run = Animated.timing(clock, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [clock, id, ms]);
  // Growing up can come at any second; have the next stage's painting ready.
  useEffect(() => {
    if (stage < PET_STAGES.length - 1) void Image.prefetch(petArt(pet.look, pet.color, stage + 1)).catch(() => undefined);
  }, [pet.look, pet.color, stage]);

  const kind = moment?.kind;
  const feast = useMemo(() => {
    if (still || kind !== "meal") return null;
    const bites = [0, 0.16, 0.22, 0.28, 0.34, 0.4, 0.46, 0.52, 0.58, 0.64, 0.7, 0.82, 1];
    const bite = clock.interpolate({ inputRange: bites, outputRange: [1, 1, 1.1, 1.04, 1.1, 1.04, 1.1, 1.04, 1.1, 1.04, 1.1, 1.1, 1] });
    return { transform: [{ translateY: size * 0.42 }, { scale: bite }, { translateY: -size * 0.42 }] };
  }, [clock, kind, size, still]);

  // The corner carries it along and up (the touch goes with it); it leans and turns here, and its shadow stays on the ground.
  const body = useAnimatedStyle(() => {
    const { turn, tilt } = pose.value;
    return {
      transform: [{ translateY: size / 2 }, { rotate: `${tilt}deg` }, { scaleX: turn }, { translateY: -size / 2 }],
    };
  });
  const shadow = useAnimatedStyle(() => {
    const lift = Math.min(1, -pose.value.y / 70);
    return { opacity: 1 - lift * 0.75, transform: [{ translateY: -pose.value.y }, { scale: 1 - lift * 0.45 }] };
  });

  let line = "";
  if (grew) {
    line = grew.from === "egg" ? t("streamPet.hatchedLive", { pet: pet.name }) : t("streamPet.grew", { pet: pet.name, stage: t(`streamPet.stage.${grew.to}`) });
  } else if (moment && moment.kind !== "grew") {
    const words = { name: feederName(moment.by), pet: pet.name };
    line = moment.kind === "meal" ? t("streamPet.mealBy", words) : moment.kind === "treat" ? t("streamPet.treatBy", words) : me && moment.by.address?.toLowerCase() === me.toLowerCase() ? t("streamPet.fed", words) : t("streamPet.fedBy", words);
  }

  return (
    <View style={{ width: size, height: size }} pointerEvents="none">
      {moment ? (
        <Animated.View
          accessibilityLiveRegion="polite"
          style={{
            position: "absolute",
            bottom: "100%",
            right: 0,
            width: LINE_WIDTH,
            alignItems: "flex-end",
            zIndex: 2,
            marginBottom: grew && !still ? size * 0.56 : 4,
            opacity: still ? 1 : clock.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0] }),
            transform: still ? [] : [{ translateY: clock.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [6, 0, -6, -14] }) }],
          }}
        >
          <View style={{ maxWidth: LINE_WIDTH, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text numberOfLines={1} style={{ color: "#fff", fontSize: 11, fontWeight: "500" }}>{line}</Text>
          </View>
        </Animated.View>
      ) : null}
      {petFloats(pet.look, stage) ? null : (
        <Motion.View style={[{ position: "absolute", left: size * 0.14, bottom: -size * 0.05 }, shadow]}>
          <Soft id="pet-shadow" width={size * 0.72} height={size * 0.12} color="#000000" fade={0.5} />
        </Motion.View>
      )}
      <Motion.View style={[{ width: size, height: size, opacity: inScene ? 0 : 1 }, body]}>
        {grew && !still ? (
          <Growing clock={clock} ms={ms} pet={pet} from={grew.from} to={grew.to} box={size} scale={scale} />
        ) : (
          <Animated.View style={feast}>
            <PetSprite look={pet.look} color={pet.color} stage={shown.stage} mood={shown.mood} size={size} chomp={moment && !grew ? moment.id : 0} fit alive lookLeft legs={pose} />
          </Animated.View>
        )}
      </Motion.View>
      {moment && !still ? (
        <View key={moment.id} style={{ position: "absolute", width: size, height: size }}>
          {moment.kind === "meal" ? <Meal clock={clock} ms={ms} /> : null}
          {moment.kind === "treat" ? <Treat clock={clock} ms={ms} /> : null}
          {grew && !inScene ? <Confetti clock={clock} ms={ms} colors={[palette.body, palette.belly, "#ffe08a", "#ffffff"]} reach={size * 0.7} /> : null}
        </View>
      ) : null}
      {grew && !still ? (
        <View pointerEvents="none" style={{ position: "absolute", bottom: 0, right: 0, width: size * 1.8, height: size * 1.45 }}>
          <PetEvolution key={grew.id} pet={pet} stage={grew.to} live onVisible={visible => setSceneId(visible ? grew.id : null)} />
        </View>
      ) : null}
    </View>
  );
}
