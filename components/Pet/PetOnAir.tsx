/**
 * The stream pet with whatever is happening to it, the app side of web's
 * PetOnAir: cookies fall in for a gift, hearts rise for a treat, and it grows
 * into its next look inside a ring of confetti in its own colour. One clock per
 * moment drives all of it, on the native thread.
 */
import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { feederName, PET_PALETTE, type StreamPet } from "../../services/stream-pet.service";
import { petOnAir, type PetMoment } from "./pet-moments";
import PetSprite from "./PetSprite";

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

function Confetti({ clock, ms, colors }: { clock: Clock; ms: number; colors: string[] }) {
  const p = span(clock, ms, 750, 1900, Easing.out(Easing.quad));
  return (
    <>
      {CONFETTI.map((a, i) => {
        const reach = 44 + (i % 3) * 9;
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

export default function PetOnAir({ pet, queue, size = 64 }: { pet: StreamPet; queue: PetMoment[]; size?: number }) {
  const { t } = useTranslation();
  const still = useReducedMotion();
  const moment = queue[0] ?? null;
  const shown = petOnAir(pet, queue);
  const grew = moment?.kind === "grew" ? moment : null;
  const p = PET_PALETTE[pet.color] ?? PET_PALETTE.violet;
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

  const kind = moment?.kind;
  const body = useMemo(() => {
    const around = (scale: any) => ({ transform: [{ translateY: size * 0.42 }, { scale }, { translateY: -size * 0.42 }] });
    if (still || (kind !== "grew" && kind !== "meal")) return null;
    if (kind === "meal") {
      const bites = [0, 0.16, 0.22, 0.28, 0.34, 0.4, 0.46, 0.52, 0.58, 0.64, 0.7, 0.82, 1];
      return around(clock.interpolate({ inputRange: bites, outputRange: [1, 1, 1.1, 1.04, 1.1, 1.04, 1.1, 1.04, 1.1, 1.04, 1.1, 1.1, 1] }));
    }
    const grow = span(clock, ms, 700, 1500);
    return {
      opacity: grow.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }),
      ...around(grow.interpolate({ inputRange: [0, 0.35, 0.7, 1], outputRange: [0.6, 1.28, 1.22, 1] })),
    };
  }, [clock, kind, ms, size, still]);

  let line = "";
  if (grew) {
    line = grew.from === "egg" ? t("streamPet.hatchedLive", { pet: pet.name }) : t("streamPet.grew", { pet: pet.name, stage: t(`streamPet.stage.${grew.to}`) });
  } else if (moment && moment.kind !== "grew") {
    const words = { name: feederName(moment.by), pet: pet.name };
    line = moment.kind === "meal" ? t("streamPet.mealBy", words) : moment.kind === "treat" ? t("streamPet.treatBy", words) : t("streamPet.fedBy", words);
  }
  const old = grew ? span(clock, ms, 0, 900) : null;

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
            marginBottom: grew ? 20 : 4,
            opacity: still ? 1 : clock.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0] }),
            transform: still ? [] : [{ translateY: clock.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [6, 0, -6, -14] }) }],
          }}
        >
          <View style={{ maxWidth: LINE_WIDTH, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text numberOfLines={1} style={{ color: "#fff", fontSize: 11, fontWeight: "500" }}>{line}</Text>
          </View>
        </Animated.View>
      ) : null}
      {old && grew && !still ? (
        <Animated.View
          style={{
            position: "absolute",
            opacity: old.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] }),
            transform: [
              { rotate: old.interpolate({ inputRange: [0, 0.15, 0.3, 0.45, 0.6, 1], outputRange: ["0deg", "-5deg", "5deg", "-5deg", "5deg", "0deg"] }) },
              { scale: old.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1.05, 0.7] }) },
            ],
          }}
        >
          <PetSprite color={pet.color} stage={grew.from} mood={grew.from === "egg" ? "egg" : "happy"} size={size} />
        </Animated.View>
      ) : null}
      <Animated.View style={body}>
        <PetSprite color={pet.color} stage={shown.stage} mood={shown.mood} size={size} chomp={moment && !grew ? moment.id : 0} />
      </Animated.View>
      {moment && !still ? (
        <View key={moment.id} style={{ position: "absolute", width: size, height: size }}>
          {moment.kind === "meal" ? <Meal clock={clock} ms={ms} /> : null}
          {moment.kind === "treat" ? <Treat clock={clock} ms={ms} /> : null}
          {grew ? <Confetti clock={clock} ms={ms} colors={[p.body, p.belly, "#ffe08a", "#ffffff"]} /> : null}
        </View>
      ) : null}
    </View>
  );
}
