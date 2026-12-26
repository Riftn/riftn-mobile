/**
 * The wall of dots a creation waits on, drawn with Skia on the UI thread, and
 * the moment its picture comes out of it. The dots are libs/dotWallShader.ts,
 * the same text web draws.
 *
 * Only for binaries with Skia: PaintingStage requires it lazily and keeps the
 * plain shape as the fallback.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { Canvas, FilterMode, MipmapMode, Picture, Skia, TileMode, createPicture, type SkImage, type SkShader } from '@shopify/react-native-skia';
import { Image } from 'expo-image';
import { runOnJS, useDerivedValue, useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { DOT_WALL_SETTLE, DOT_WALL_SHADER } from '../../libs/dotWallShader';
import type { PaintPalette } from '../../libs/paintPalette';

/** Pixels per point. Round dots gain nothing from a 3x screen's last third. */
const DENSITY = Math.min(2, PixelRatio.get());
const K = DENSITY / PixelRatio.get();
/** About one dot's square, in points. It gives way so a whole number fits across. */
const DOT = 11;
/** A wait is long, so it runs at half the frames. The picture's arrival gets them all. */
const WAITING_FRAME_MS = 30;
const EFFECT = Skia.RuntimeEffect.Make(`
uniform shader uPicture;
uniform shader uCoarse;
uniform shader uFine;
uniform float2 uSize;
uniform float uK;
uniform float uDensity;
uniform float uDot;
uniform float uSeconds;
uniform float uArrived;
uniform float uLight;
uniform float3 uGround;
uniform float3 uC0;
uniform float3 uC1;
uniform float3 uC2;
uniform float3 uC3;
uniform float3 uC4;
${DOT_WALL_SHADER}
vec4 waiting(vec2 id, float size) {
  vec2 u = (id + 0.5) * size / uSize;
  return clamp(dwWaiting(u, u * uSize / uSize.y, id, uSeconds, uLight, uC0, uC1, uC2, uC3, uC4), 0.0, 1.0);
}
vec4 inked(vec4 cell, vec2 at, vec2 id, float size) {
  return vec4(cell.rgb, dwInk(length(at / size - id - 0.5), cell.a, 0.75 / (size * uDensity)));
}
half4 main(float2 xy) {
  vec2 at = xy / uK;
  vec2 id = floor(at / uDot);
  vec4 cell = waiting(id, uDot);
  if (uArrived >= 0.0) {
    vec2 mid = (id + 0.5) * uDot / uSize;
    cell = clamp(dwArriving(cell, float3(uCoarse.eval(id + 0.5).rgb), mid, uArrived, 0.0, uLight), 0.0, 1.0);
  }
  vec4 big = inked(cell, at, id, uDot);
  vec3 c = mix(uGround, big.rgb, big.a);
  if (uArrived >= 0.0) {
    vec2 u = at / uSize;
    float half_ = uDot * 0.5;
    vec2 fineId = floor(at / half_);
    float fine = dwFront(u, uArrived, 0.62, 1.15);
    if (fine > 0.0) {
      vec2 mid = (fineId + 0.5) * half_ / uSize;
      vec4 small = clamp(dwArriving(waiting(fineId, half_), float3(uFine.eval(fineId + 0.5).rgb), mid, uArrived, 1.0, uLight), 0.0, 1.0);
      small = inked(small, at, fineId, half_);
      c = mix(c, mix(uGround, small.rgb, small.a), dwEase(0.0, 0.1, fine));
    }
    c = mix(c, float3(uPicture.eval(at * uDensity).rgb), dwPicture(u, fineId, uArrived, 1000.0));
  }
  return half4(half3(c), 1.0);
}`);

/** False when this phone's Skia will not take the shader: the plain shape stands in. */
export const canDrawDots = !!EFFECT;

const NOTHING = Skia.Shader.MakeColor(Skia.Color('black'));

function rgb(color: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255) as [number, number, number];
}

interface Laid {
  whole: SkShader;
  coarse: SkShader;
  fine: SkShader;
}

/** The file the picture view already keeps on the phone, so it is not downloaded twice. */
async function fileOf(url: string): Promise<string> {
  if (!/^https?:/i.test(url)) return url;
  try {
    await Image.prefetch(url, 'memory-disk');
    const path = await Image.getCachePathAsync(url);
    if (path) return path.startsWith('file:') ? path : `file://${path}`;
  } catch {
    // Straight from the link then.
  }
  return url;
}

async function openPicture(url: string): Promise<SkImage | null> {
  const encoded = /^data:[^,]*;base64,/i.exec(url);
  const data = encoded ? Skia.Data.fromBase64(url.slice(encoded[0].length)) : await Skia.Data.fromURI(await fileOf(url));
  return Skia.Image.MakeImageFromEncoded(data);
}

/** The picture as the wall needs it: whole, one pixel per dot, and one per small dot. It fills the wall as the view on top will. */
function lay(image: SkImage, width: number, height: number, columns: number, rows: number): Laid | null {
  const [w, h] = [Math.round(width * DENSITY), Math.round(height * DENSITY)];
  const scale = Math.max(w / image.width(), h / image.height());
  const [cutW, cutH] = [w / scale, h / scale];
  const cut = Skia.XYWHRect((image.width() - cutW) / 2, (image.height() - cutH) / 2, cutW, cutH);
  const sized = (from: SkImage, src: ReturnType<typeof Skia.XYWHRect>, toW: number, toH: number) => {
    const surface = Skia.Surface.Make(toW, toH);
    if (!surface) return null;
    surface.getCanvas().drawImageRectOptions(from, src, Skia.XYWHRect(0, 0, toW, toH), FilterMode.Linear, MipmapMode.Linear);
    return surface.makeImageSnapshot();
  };
  const whole = sized(image, cut, w, h);
  if (!whole) return null;
  const all = Skia.XYWHRect(0, 0, w, h);
  const fine = sized(whole, all, columns * 2, Math.ceil(rows * 2));
  const coarse = sized(whole, all, columns, Math.ceil(rows));
  if (!fine || !coarse) return null;
  const shader = (from: SkImage, filter: FilterMode) => from.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, filter, MipmapMode.None);
  return { whole: shader(whole, FilterMode.Linear), coarse: shader(coarse, FilterMode.Nearest), fine: shader(fine, FilterMode.Nearest) };
}

export interface DotWallProps {
  width: number;
  height: number;
  palette: PaintPalette;
  ground: string;
  light: boolean;
  /** How far the waves are, in milliseconds. It outlives the wall, so the next one carries on from here. */
  clock: SharedValue<number>;
  /** Stand still: out of sight, or less motion was asked for. */
  paused: boolean;
  /** What came back. The dots turn into it. */
  picture?: string;
  /** The picture itself can go on top now. */
  onSettled?: () => void;
}

export function DotWall({ width, height, palette, ground, light, clock, paused, picture, onSettled }: DotWallProps) {
  const columns = Math.max(1, Math.round(width / DOT));
  const dot = width / columns;
  const rows = height / dot;
  const uniforms = useMemo(() => [width, height, K, DENSITY, dot], [width, height, dot]);
  const colours = useMemo(() => [light ? 1 : 0, ...rgb(ground), ...palette.flatMap(rgb)], [light, ground, palette]);

  const arrived = useSharedValue(-1);
  const told = useSharedValue(false);
  const owed = useSharedValue(0);
  const [laid, setLaid] = useState<Laid | null>(null);

  useEffect(() => {
    if (!picture) return;
    let live = true;
    openPicture(picture)
      .then((image) => (image && live ? lay(image, width, height, columns, rows) : null))
      .then((next) => {
        if (!live) return;
        if (next) setLaid(next);
        else onSettled?.();
      })
      .catch(() => { if (live) onSettled?.(); });
    return () => { live = false; };
    // One wall shows one picture at one size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picture]);

  const coming = !!laid;
  useFrameCallback((frame) => {
    // A frame that comes late, after a pause or a scroll, must not make the waves leap.
    owed.value += Math.min(50, frame.timeSincePreviousFrame ?? 0);
    if (!coming && owed.value < WAITING_FRAME_MS) return;
    clock.value += owed.value;
    if (coming && !told.value) {
      arrived.value = arrived.value < 0 ? 0 : arrived.value + owed.value / 1000;
      if (arrived.value >= DOT_WALL_SETTLE) {
        told.value = true;
        if (onSettled) runOnJS(onSettled)();
      }
    }
    owed.value = 0;
  }, coming || !paused);

  const [w, h] = [width * K, height * K];
  const wall = useDerivedValue(() => createPicture((canvas) => {
    if (!EFFECT) return;
    const paint = Skia.Paint();
    paint.setShader(EFFECT.makeShaderWithChildren(
      [...uniforms, clock.value / 1000, laid ? Math.max(0, arrived.value) : -1, ...colours],
      laid ? [laid.whole, laid.coarse, laid.fine] : [NOTHING, NOTHING, NOTHING],
    ));
    canvas.drawRect(Skia.XYWHRect(0, 0, w, h), paint);
  }, { width: w, height: h }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* Drawn small and scaled up by the view round it. */}
      <View style={{ position: 'absolute', left: (width - w) / 2, top: (height - h) / 2, width: w, height: h, transform: [{ scale: 1 / K }] }}>
        <Canvas style={{ width: w, height: h }}><Picture picture={wall} /></Canvas>
      </View>
    </View>
  );
}
