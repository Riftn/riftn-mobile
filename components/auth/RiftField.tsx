/**
 * The Rift, drawn with Skia on the UI thread: the Riftn mark gathers into its
 * middle stroke, the stroke lights as a tear with dust falling in, and it opens
 * round the picture. The light is rift-shader.ts, the same text web draws, and
 * the mark moves on web's timings (sign-in-handoff.css).
 *
 * Only for binaries with Skia: SignInHandoff requires it lazily and keeps its
 * plain views as the fallback. It draws behind the picture's window, centred on
 * a 0x0 parent.
 */
import React, { useEffect, useState } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { BlurStyle, Canvas, Picture, Skia, createPicture } from '@shopify/react-native-skia';
import { Easing, useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { ARRIVAL_INTRO_MS } from '../../libs/arrival-look';
import { RIFT_DONE_S, RIFT_HALF_H, RIFT_HALF_W, RIFT_SHADER } from './rift-shader';

/** Pixels per point the light is drawn at. It is soft, so a 3x screen gains nothing from more. */
const DENSITY = 1.5;
const K = Math.min(1, DENSITY / PixelRatio.get());
const W = RIFT_HALF_W * 2 * K;
const H = RIFT_HALF_H * 2 * K;
const MARK_BOX = 200;
const OPEN_MS = 480;
/** The mark has faded into the line by then. */
const MARK_MS = 860;

const EFFECT = Skia.RuntimeEffect.Make(`${RIFT_SHADER}
uniform float uK;
half4 main(vec2 xy) {
  return half4(rift(xy / uK - uHalf));
}`);

const parse = (d: string) => Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make();
const ARMS = parse('M868.0 1411.1C865.0 1410.1 850.4 1405.3 835.5 1400.5C805.2 1390.7 783.8 1382.8 771.1 1376.9C717.6 1351.7 677.9 1324.1 639.5 1285.6C609.6 1255.6 590.7 1231.4 568.8 1195.0C551.3 1165.8 533.4 1123.9 523.7 1089.0C515.5 1059.9 511.6 1039.4 508.5 1009.0C507.1 995.1 506.9 967.6 507.2 749.0L507.5 504.5L552.5 504.5C597.0 504.5 597.6 504.5 605.0 506.9C634.6 516.1 654.8 536.7 664.1 567.0L666.4 574.5L667.1 783.0C667.5 910.3 668.2 994.6 668.8 999.5C672.9 1032.5 683.8 1067.8 699.3 1098.5C706.9 1113.5 712.2 1122.1 723.1 1136.9C751.6 1175.7 783.2 1202.4 828.4 1226.0C838.4 1231.2 843.3 1234.6 850.6 1241.2C860.7 1250.5 869.9 1264.7 874.3 1278.0C878.3 1290.1 878.5 1293.7 878.5 1354.0L878.5 1412.5L876.0 1412.7C874.6 1412.9 871.0 1412.1 868.0 1411.1ZM1035.7 1412.3C1035.3 1412.0 1035.0 1385.5 1035.0 1353.6C1035.0 1300.8 1035.2 1294.7 1036.9 1286.4C1040.5 1269.2 1048.7 1254.3 1060.9 1242.7C1068.7 1235.4 1075.0 1231.1 1088.0 1224.2C1136.6 1198.6 1172.6 1165.5 1201.4 1120.1C1225.3 1082.4 1238.4 1044.7 1244.1 997.6C1245.9 982.2 1246.0 972.8 1246.0 780.3C1246.0 585.7 1246.1 578.9 1247.9 571.3C1250.4 561.2 1252.4 555.8 1256.2 549.0C1268.3 527.2 1287.4 512.3 1310.8 506.4C1320.0 504.1 1321.2 504.0 1362.4 504.0C1393.9 504.0 1404.9 504.3 1405.8 505.2C1407.4 506.8 1407.6 962.7 1406.0 988.5C1402.8 1041.2 1392.1 1089.5 1373.0 1137.5C1361.3 1167.0 1335.8 1211.7 1316.3 1237.0C1299.7 1258.6 1293.0 1266.1 1272.6 1286.5C1239.8 1319.1 1206.7 1343.6 1168.0 1363.7C1162.2 1366.8 1155.9 1370.1 1154.0 1371.1C1137.6 1379.8 1121.7 1385.9 1075.6 1401.1C1040.4 1412.7 1037.0 1413.7 1035.7 1412.3Z');
const MIDDLE = parse('M883.1 836.6C882.3 835.6 882.0 765.2 882.2 564.9L882.5 294.5L885.5 286.0C892.9 265.5 909.0 250.5 932.5 242.5C944.5 238.4 950.0 238.0 998.1 238.0C1032.9 238.0 1044.9 238.3 1045.8 239.2C1046.7 240.1 1047.0 300.6 1047.0 505.5C1047.0 786.1 1047.1 779.4 1042.6 791.9C1036.3 809.4 1017.8 826.1 997.5 832.8C982.3 837.8 980.0 838.0 930.7 838.0C892.7 838.0 884.0 837.8 883.1 836.6Z');

const armEase = Easing.bezierFn(0.7, 0, 0.9, 0.5);
const midEase = Easing.bezierFn(0.6, 0, 0.2, 1);
const inEase = Easing.bezierFn(0.2, 0.8, 0.2, 1);

function part(t: number, from: number, to: number) {
  'worklet';
  return Math.min(1, Math.max(0, (t - from) / (to - from)));
}

function rgb(color: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return [1, 1, 1];
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255) as [number, number, number];
}

export const RiftField: React.FC<{
  colors: { a: string; b: string };
  opened: boolean;
  /** How long this rift has already been on screen (on a sheet's veil), ms. */
  elapsed: number;
  /** How long ago it opened, when it already had (on a sheet's veil), ms. */
  openedFor?: number;
  /** Stand still (a preview out of view). */
  paused?: boolean;
}> = ({ colors, opened, elapsed, openedFor, paused }) => {
  const a = rgb(colors.a);
  const b = rgb(colors.b);
  // Counted from the first frame's own time: the callback is registered again on
  // every render, which starts its `timeSinceFirstFrame` over.
  const zero = useSharedValue(-1);
  const t = useSharedValue(elapsed);
  const openNow = useSharedValue(opened);
  const openAt = useSharedValue(openedFor === undefined ? -1 : elapsed - openedFor);
  const [markOn, setMarkOn] = useState(elapsed < MARK_MS);
  const [done, setDone] = useState(false);
  useEffect(() => { openNow.value = opened; }, [opened, openNow]);

  useFrameCallback((info) => {
    if (zero.value === -1) zero.value = info.timestamp - elapsed;
    t.value = info.timestamp - zero.value;
    if (openNow.value && openAt.value === -1) openAt.value = t.value;
  }, !paused);
  useEffect(() => {
    if (!markOn) return;
    const timer = setTimeout(() => setMarkOn(false), MARK_MS + 100);
    return () => clearTimeout(timer);
  }, [markOn]);
  // Nothing of it is left once the light has gone: stop drawing.
  useEffect(() => {
    if (!opened) return;
    const timer = setTimeout(() => setDone(true), RIFT_DONE_S * 1000 + 60);
    return () => clearTimeout(timer);
  }, [opened]);

  const light = useDerivedValue(() => createPicture((canvas) => {
    if (!EFFECT) return;
    const open = openAt.value === -1 ? -1 : (t.value - openAt.value) / 1000;
    const q = open < 0 ? 0 : 1 - Math.pow(1 - Math.min(1, (open * 1000) / OPEN_MS), 4);
    const paint = Skia.Paint();
    paint.setShader(EFFECT.makeShader([RIFT_HALF_W, RIFT_HALF_H, t.value / 1000, open, q, a[0], a[1], a[2], b[0], b[1], b[2], K]));
    canvas.drawRect(Skia.XYWHRect(0, 0, W, H), paint);
  }, { width: W, height: H }));

  const mark = useDerivedValue(() => createPicture((canvas) => {
    const now = t.value;
    const shown = inEase(part(now, 0, 224));
    const alpha = Math.min(shown, 1 - part(now, 722, MARK_MS));
    if (alpha <= 0) return;
    const arm = armEase(part(now, 300, 680));
    const armAlpha = alpha * (1 - part(arm, 0.7, 1));
    const mid = midEase(part(now, 400, 760));
    const size = ((0.84 + 0.16 * shown) * 110) / 1210;
    const glow = Skia.Paint();
    glow.setAntiAlias(true);
    glow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 5 / size, true));
    const fill = Skia.Paint();
    fill.setAntiAlias(true);
    canvas.translate(MARK_BOX / 2, MARK_BOX / 2);
    canvas.scale(size, size);
    canvas.translate(-956, -828);
    if (armAlpha > 0) {
      canvas.save();
      canvas.translate(965, 700);
      canvas.scale(1 - 0.97 * arm, 1 - 0.3 * arm);
      canvas.translate(-965, -700);
      glow.setColor(Float32Array.of(a[0], a[1], a[2], armAlpha));
      fill.setColor(Float32Array.of(1, 1, 1, armAlpha));
      canvas.drawPath(ARMS, glow);
      canvas.drawPath(ARMS, fill);
      canvas.restore();
    }
    canvas.translate(965, 538 + 290 * mid);
    canvas.scale(1 - 0.6 * mid, 1 + 1.05 * mid);
    canvas.translate(-965, -538);
    glow.setColor(Float32Array.of(a[0], a[1], a[2], alpha));
    fill.setColor(Float32Array.of(1, 1, 1, alpha));
    canvas.drawPath(MIDDLE, glow);
    canvas.drawPath(MIDDLE, fill);
  }, { width: MARK_BOX, height: MARK_BOX }));

  if (done) return null;
  return (
    <>
      {/* Drawn small and scaled up by the view round it. */}
      <View style={styles.light} pointerEvents="none">
        <Canvas style={styles.fill}><Picture picture={light} /></Canvas>
      </View>
      {markOn ? <Canvas style={styles.mark} pointerEvents="none"><Picture picture={mark} /></Canvas> : null}
    </>
  );
};

/** Past the intro: a rift that carries on from a veil starts here. */
export const RIFT_SETTLED_MS = ARRIVAL_INTRO_MS.rift + 900;

const styles = StyleSheet.create({
  light: { position: 'absolute', left: -W / 2, top: -H / 2, width: W, height: H, transform: [{ scale: 1 / K }] },
  fill: { width: W, height: H },
  mark: { position: 'absolute', left: -MARK_BOX / 2, top: -MARK_BOX / 2, width: MARK_BOX, height: MARK_BOX },
});
