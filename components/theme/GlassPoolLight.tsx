import React, { useEffect, useState } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { Canvas, Fill, Shader, Skia, TileMode } from '@shopify/react-native-skia';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { FROST_BLUR_PT } from '../../libs/backdropFrostScript';

/**
 * Glass theme pool light: the ripple pattern on the floor of a pool, over the
 * theme's deep water gradient. Same shader as the web (riftn-web
 * src/lib/glass-pool-light.ts), screened onto the gradient here because a
 * native view can't blend with what is under it.
 *
 * The light is soft, so it is drawn at half a point per pixel into a small
 * canvas that is scaled up to fill the screen: about a twelfth of the pixels
 * of a full-size draw. It redraws 30 times a second at most.
 */
const effect = Skia.RuntimeEffect.Make(`
uniform float2 size;
uniform float time;
uniform float zoom;
uniform float gain;
uniform float3 accent;
uniform float3 top;
uniform float3 bottom;
const float TAU = 6.28318530718;
float caustic(float2 uv, float t) {
  float2 p = mod(uv * TAU, TAU) - 250.0;
  float2 i = p;
  float c = 1.0;
  float inten = .005;
  for (int n = 0; n < 5; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + float2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(float2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 5.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
half4 main(float2 pos) {
  float2 v = float2(pos.x / size.x, 1.0 - pos.y / size.y);
  float2 uv = float2(v.x * size.x / size.y, v.y) * zoom;
  float light = caustic(uv, time) * .55 + caustic(uv * .62 + float2(.31, .17), time * .7 + 4.0) * .5;
  float fade = mix(.55, 1.0, smoothstep(0.0, 1.0, v.y));
  float3 glow = mix(accent * float3(.7, .99, 1.0), float3(.86, 1.0, 1.0), clamp(light * 1.4, 0.0, 1.0)) * light * fade * 1.5 * gain;
  float3 water = mix(top, bottom, clamp((1.0 - v.y) / .7, 0.0, 1.0));
  return half4(half3(1.0 - (1.0 - water) * (1.0 - clamp(glow, 0.0, 1.0))), 1.0);
}`);
if (!effect) throw new Error('Glass pool light could not be compiled');

type Rgb = readonly number[];
const unit = (c: Rgb) => [c[0] / 255, c[1] / 255, c[2] / 255];
const mix = (a: Rgb, b: Rgb, p: number) => a.map((v, i) => v * (1 - p) + b[i] * p);
/** The water behind the light, shared with the fallback gradient. */
export function poolWater(accent: Rgb) {
  return { top: mix([4, 45, 55], accent, .05), bottom: mix([2, 24, 30], accent, .02) };
}

/** What the shader takes besides the time, for a canvas `w` by `h` on a screen this wide. */
function poolLook(accent: Rgb, w: number, h: number, screenWidth: number) {
  const water = poolWater(accent);
  const wide = screenWidth > 900;
  return { size: [w, h], zoom: wide ? 1.75 : 1.15, gain: wide ? .62 : 1, accent: unit(accent), top: unit(water.top), bottom: unit(water.bottom) };
}

/** Pixels across the picture, and the glass's blur in points (libs/backdropFrostScript). */
const FROST_WIDTH = 192;
/**
 * The same light as one small softened picture, turned down by `dim`: what the
 * glass of the posts, page boxes and bars shows behind it (libs/backdropFrost).
 */
export function poolFrost(accent: Rgb, size: { width: number; height: number }, dim: number): string | null {
  const h = Math.round(FROST_WIDTH * size.height / size.width);
  const surface = Skia.Surface.Make(FROST_WIDTH, h);
  if (!surface) return null;
  const look = poolLook(accent, FROST_WIDTH, h, size.width);
  const paint = Skia.Paint();
  paint.setShader(effect!.makeShader([...look.size, 12 * .55, look.zoom, look.gain, ...look.accent, ...look.top, ...look.bottom]));
  const sigma = FROST_BLUR_PT * FROST_WIDTH / size.width;
  const blur = Skia.ImageFilter.MakeBlur(sigma, sigma, TileMode.Clamp, null);
  paint.setImageFilter(Skia.ImageFilter.MakeColorFilter(Skia.ColorFilter.MakeMatrix([
    dim, 0, 0, 0, 0, 0, dim, 0, 0, 0, 0, 0, dim, 0, 0, 0, 0, 0, 1, 0,
  ]), blur));
  surface.getCanvas().drawPaint(paint);
  surface.flush();
  return `data:image/png;base64,${surface.makeImageSnapshot().encodeToBase64()}`;
}

const FRAME = 1 / 31;
export default function GlassPoolLight({ accent, running }: { accent: Rgb; running: boolean }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const time = useSharedValue(12);
  const due = useSharedValue(0);
  const clock = useFrameCallback((info) => {
    const dt = Math.min(.1, (info.timeSincePreviousFrame ?? 16) / 1000);
    due.value += dt;
    if (due.value < FRAME) return;
    let next = time.value + due.value;
    if (next > 4000) next -= 3600;
    time.value = next;
    due.value = 0;
  }, running);
  useEffect(() => { clock.setActive(running); }, [clock, running]);

  // Canvas in points, drawn at half a pixel per point, then scaled up.
  const scale = PixelRatio.get() * 2;
  const w = Math.max(1, Math.ceil(size.width / scale)), h = Math.max(1, Math.ceil(size.height / scale));
  const fixed = poolLook(accent, w, h, size.width);
  const uniforms = useDerivedValue(() => ({ ...fixed, time: time.value * .55 }));

  return <View style={StyleSheet.absoluteFill} onLayout={({ nativeEvent: { layout } }) => {
    setSize(current => current.width === layout.width && current.height === layout.height ? current : { width: layout.width, height: layout.height });
  }}>
    {size.width > 0 && size.height > 0 && <Canvas style={{
      position: 'absolute', width: w, height: h,
      left: (size.width - w) / 2, top: (size.height - h) / 2,
      transform: [{ scale: size.width / w + .02 }],
    }}>
      <Fill><Shader source={effect!} uniforms={uniforms} /></Fill>
    </Canvas>}
  </View>;
}
