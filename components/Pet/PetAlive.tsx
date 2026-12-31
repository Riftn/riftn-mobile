/**
 * The moving pet, the app side of web's PetAlive: its painting with wings, tail,
 * flames and eyes that move, bent by the shader in pet-rigs.ts on the UI thread.
 * It lies over the still picture and takes its place once its paintings are here.
 *
 * Only for binaries with Skia: PetSprite requires it lazily and keeps the still
 * picture without it.
 */
import React, { useEffect, useState } from "react";
import { Canvas, createPicture, FilterMode, MipmapMode, Picture, Skia, TileMode, type SkImage } from "@shopify/react-native-skia";
import { useDerivedValue, useFrameCallback, useSharedValue } from "react-native-reanimated";
import type { PetColor, PetLook } from "../../services/stream-pet.service";
import { petArt } from "./pet-art";
import { PET_FRAME, PET_LOOP, PET_PAD, PET_SHADER, petUniforms } from "./pet-rigs";

export const PET_EFFECT_SOURCE = `uniform shader uOpen;
uniform shader uShut;
uniform vec2 uArt;
uniform float uPixels;
vec4 legArt(vec2 uv) { return vec4(uOpen.eval(uv * uArt)); }
${PET_SHADER}
half4 main(vec2 xy) {
  vec2 side = vec2((1. - uSize.x) * .5, 1. - uSize.y);
  vec2 box = xy / uPixels * ${PET_FRAME.toFixed(2)} - vec2(${PET_PAD.x.toFixed(2)}, ${PET_PAD.y.toFixed(2)});
  vec2 loose = box;
  box = turnBack(box);
  vec2 bent = unbend(box - side);
  vec2 at = bent / uSize * uArt;
  vec4 c = vec4(uOpen.eval(at));
  if (uFace.x > 0.) c = mix(c, vec4(uShut.eval(at)), uFace.x);
  if (uLeg[0].x > 0.) {
    // The far legs, the body without any, then the near ones.
    vec4 body = c * legless(bent);
    vec4 far = legs(box - side, -1., vec4(0.));
    c = legs(box - side, 1., body + far * (1. - body.a));
  }
  c.rgb += c.rgb * uFace.y * smoothstep(.55, .95, dot(c.rgb, vec3(.3, .6, .1)));
  c.rgb = min(c.rgb, vec3(c.a));
  vec4 m = motes(loose);
  return half4(m + c * (1. - m.a));
}`;

const EFFECT = Skia.RuntimeEffect.Make(PET_EFFECT_SOURCE);

const paintings = new Map<string, Promise<SkImage | null>>();

/** A painting, fetched once for as long as the app runs. */
function painting(uri: string): Promise<SkImage | null> {
  let known = paintings.get(uri);
  if (!known) {
    known = Skia.Data.fromURI(uri)
      .then((data) => Skia.Image.MakeImageFromEncoded(data))
      .catch(() => null)
      .then((image) => {
        if (!image) paintings.delete(uri);
        return image;
      });
    paintings.set(uri, known);
  }
  return known;
}

export interface PetLegs {
  stride: number;
  going: number;
  /** 1 at home, -1 looking the other way, in between while it turns round. */
  turn: number;
}

interface Props {
  look: PetLook;
  color: PetColor;
  stage: number;
  asleep: boolean;
  /** The pet's box in points; the canvas reaches past it on every side. */
  size: number;
  /** How its legs are going, kept by its walk. */
  legs?: { readonly value: PetLegs };
  onPainted: (painted: boolean) => void;
}

export default function PetAlive({ look, color, stage, asleep, size, legs, onPainted }: Props) {
  const [art, setArt] = useState<{ open: SkImage; shut: SkImage } | null>(null);
  useEffect(() => {
    let wanted = true;
    void Promise.all([painting(petArt(look, color, stage)), painting(petArt(look, color, stage, "asleep"))]).then(([open, shut]) => {
      if (!wanted || !open || !shut || !EFFECT) return;
      setArt({ open, shut });
      onPainted(true);
    });
    return () => {
      wanted = false;
      setArt(null);
      onPainted(false);
    };
  }, [look, color, stage, onPainted]);

  const pixels = PET_FRAME * size;
  const seconds = useSharedValue(0);
  useFrameCallback((frame) => {
    // One clock for every pet, so a redraw never starts its wings over.
    seconds.value = (frame.timestamp / 1000) % PET_LOOP;
  }, !!art);

  const picture = useDerivedValue(() =>
    createPicture(
      (canvas) => {
        if (!EFFECT || !art) return;
        const { open, shut } = art;
        const u = petUniforms(look, stage, open.width(), open.height(), seconds.value, asleep, legs?.value.stride, legs?.value.going, legs?.value.turn);
        const lens = (image: SkImage) => image.makeShaderOptions(TileMode.Decal, TileMode.Decal, FilterMode.Linear, MipmapMode.Linear);
        const paint = Skia.Paint();
        // In the order the shader names them.
        paint.setShader(
          EFFECT.makeShaderWithChildren(
            [open.width(), open.height(), pixels, ...u.uSize, ...u.uA, ...u.uB, ...u.uC, ...u.uHip, ...u.uLeg, ...u.uStep, ...u.uBody, ...u.uKeep, ...u.uM, ...u.uGlint, ...u.uFace, ...u.uTurn, ...u.uOld, ...u.uNew],
            [lens(open), lens(shut)],
          ),
        );
        canvas.drawRect(Skia.XYWHRect(0, 0, pixels, pixels), paint);
      },
      { width: pixels, height: pixels },
    ),
  );

  if (!art) return null;
  return (
    <Canvas pointerEvents="none" style={{ position: "absolute", left: -PET_PAD.x * size, top: -PET_PAD.y * size, width: pixels, height: pixels }}>
      <Picture picture={picture} />
    </Canvas>
  );
}
