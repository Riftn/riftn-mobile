import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../context/ThemeContext';
import { panesForPlainPage, splitPanes, type Bone } from '../../libs/bonePanes';
import { skeletonFill } from '../../libs/skeleton-fill';
import { useSceneText } from '../../theme/sceneText';
import { FrostAt, useCardFrost } from '../theme/CardFrost';
import { FeedPillSurface } from '../ui/FeedPillSurface';

/**
 * [measured width, height, top inset, "x,y,w,h,radius,kind;…"]: a page's real
 * layout as measured on a phone (scripts/ios-nav/tour.ts, "bones"). x and w
 * are tenths of a percent of the width; y, h and radius are points.
 * Kinds: t = a line of text, b = a picture or solid control, i = an icon,
 * s = a card or field.
 */
export type ScreenBonesEntry = [number, number, number, string];

const BONES = require('../../navigation/screenBones.json') as Record<string, ScreenBonesEntry | undefined>;

/**
 * Today's pages, measured at 390 points wide from the top of the page: first
 * on the themes with a live background (glass panes), then on the plain ones
 * (no boxes at all), then on Scroller where its own layout of the page is
 * another one. They come first. The files below hold the few pages this
 * pass could not fill with content. Measure again when a page is redrawn: a
 * shape the page does not have is a second layout to watch change.
 */
const PHONE = require('../../navigation/screenBonesPhone.json') as Record<string, [string, string, string?] | undefined>;
/**
 * Light layouts with an icon pill and filled chips. Legacy uses the plain
 * measurements in both tones.
 */
let light: Record<string, string | undefined> | undefined;
const lightLayout = (routeName: string) => (light ??= require('../../navigation/screenBonesLight.json') as Record<string, string | undefined>)[routeName];
const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;

/**
 * The layouts were measured on an iPhone, where some pages are a short
 * "continue on the website" notice. Those pages are full pages on Android, so
 * the notice's layout (the one many pages share) is not drawn for them there.
 */
let iosNotice: string | null | undefined;
function iosOnlyNotice(): string | null {
  if (iosNotice !== undefined) return iosNotice;
  const seen = new Map<string, number>();
  for (const entry of Object.values(BONES)) {
    if (Array.isArray(entry) && entry[3]) seen.set(entry[3], (seen.get(entry[3]) ?? 0) + 1);
  }
  iosNotice = null;
  for (const [raw, count] of seen) if (count >= 5) iosNotice = raw;
  return iosNotice;
}

/**
 * Whole pages measured at phone width for the routes the iPhone pass could
 * not cover: `android` holds the pages that are only the notice on iPhone,
 * `both` the pages it never reached. Same format as BONES, top inset 0.
 */
const FULL = require('../../navigation/screenBonesFull.json') as {
  both: Record<string, ScreenBonesEntry | undefined>;
  android: Record<string, ScreenBonesEntry | undefined>;
};

/** The top bar every page shares: what a page with no measured layout shows. */
export const HEADER_ONLY_BONES: ScreenBonesEntry = [390, 844, 0, '21,8,959,36,0,s;51,18,41,16,5,i;123,22,180,9,5,t'];

/**
 * Pages that open on a camera, a player or a game filling the screen. Their
 * shell is the bare page: any shape drawn there would be one the page never
 * has.
 */
const BARE_ROUTES = new Set([
  'FullscreenVideo', 'ShortsViewer', 'VideoPlayer', 'LiveViewer', 'LiveProducer', 'ImageViewer', 'ArcadeGame',
  'MiniApp', 'MiniAppDev', 'BuilderPreview', 'VideoRemix', 'PostResolverClip',
]);
export const isBareRoute = (routeName: string | undefined): boolean => !!routeName && BARE_ROUTES.has(routeName);

export type BonesLook = 'scene' | 'plain' | 'legacy' | 'light' | 'scroller';

export function screenBonesFor(routeName: string | undefined, look: BonesLook = 'scene'): ScreenBonesEntry | undefined {
  if (!routeName) return undefined;
  const entry = BONES[routeName];
  const measured = Array.isArray(entry) && entry[3] ? entry : undefined;
  const phone = PHONE[routeName];
  // iPhone keeps the notice where that is all the page is there.
  if (phone && !(Platform.OS === 'ios' && measured && measured[3] === iosOnlyNotice())) {
    const raw = look === 'scene' ? phone[0] : (look === 'scroller' && phone[2]) || (look === 'light' && lightLayout(routeName)) || phone[1];
    // Guide's first panel is the search field. Only Legacy draws its icon and hint alone.
    const layout = look === 'legacy' && routeName === 'Guide' ? raw.replace(/^[^;]+,s;/, '') : raw;
    return [PHONE_WIDTH, PHONE_HEIGHT, 0, layout];
  }
  if (Platform.OS === 'ios') return measured ?? FULL.both[routeName];
  // Some pages leave parts out on iPhone, so a page measured on Android keeps that layout there.
  const android = FULL.android[routeName];
  if (android) return android;
  if (measured && measured[3] !== iosOnlyNotice()) return measured;
  return FULL.both[routeName];
}

/** Layouts measured over scenery, with the panes the page has there. */
let sceneLayouts: Set<string> | undefined;
const isSceneLayout = (raw: string) => (sceneLayouts ??= new Set(Object.values(PHONE).map((page) => page?.[0] ?? ''))).has(raw);

const parsed = new Map<string, Bone[]>();
function shapes(raw: string) {
  let list = parsed.get(raw);
  if (!list) {
    list = raw.split(';').map((bone) => {
      const p = bone.split(',');
      return [Number(p[0]), Number(p[1]), Number(p[2]), Number(p[3]), Number(p[4]), p[5]];
    });
    parsed.set(raw, list);
  }
  return list;
}

/** From this many square points on, a picture waits as softly as a card: as strongly as a line of text it is a slab. */
const BIG_PICTURE = 5000;

/** In thousandths of the width: a pane that starts this close to the edge is standing on the page's margin. */
const MARGIN = 60;

/** A page drawn as grey shapes where its text, pictures and cards will be. */
export default function ScreenBones({ entry }: { entry: ScreenBonesEntry }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isMinimal, isLight, skin, accent } = useAppTheme();
  const [measuredWidth, , measuredTop, raw] = entry;
  // On scenery the page's words stand on glass. Its panes are there from the
  // start: grey bars on the bare picture, then dark panes under the words, read
  // as two pages.
  const onScene = !!useSceneText() && !!skin;
  const frosted = useCardFrost();
  const { panes, rest } = useMemo(() => {
    if (!onScene) return { panes: [], rest: shapes(raw) };
    return isSceneLayout(raw) ? splitPanes(shapes(raw)) : panesForPlainPage(shapes(raw));
  }, [raw, onScene]);
  // The layout was measured from the top of the screen. Pages sit below the
  // status bar, whose height differs by phone, and this view starts wherever
  // its page does: usually right under the status bar, at the very top for a
  // page drawn edge to edge. Where it starts is read once it is laid out.
  // Android counts from under the status bar, so a page right below it answers
  // 0: taken as the top of the screen, every shape sat a status bar too low.
  const box = useRef<View>(null);
  const [originY, setOriginY] = useState(insets.top);
  const readOrigin = () => {
    box.current?.measureInWindow((_x, measured, w, h) => {
      const y = Platform.OS === 'android' ? measured + insets.top : measured;
      if (!(w > 0 && h > 0) || !Number.isFinite(y) || y < -1 || y > insets.top + 1) return;
      setOriginY((was) => (Math.abs(y - was) > 0.5 ? y : was));
    });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(readOrigin, [insets.top]);
  const shift = insets.top - measuredTop - originY;
  const look = { isLight, isMinimal, skin, accent };
  const fill = skeletonFill(look);
  const panel = skeletonFill(look, 'panel');
  const square = !!skin?.square || isMinimal;
  return (
    <View ref={box} onLayout={readOrigin} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {panes.map(({ x, y, w, h, r, bar, runsOn }, i) => {
        // A page's margins are the same number of points on every phone: a pane
        // near an edge keeps its measured gap, or it moves when the page lands.
        const end = x + w;
        const left = ((x <= MARGIN ? measuredWidth : width) * x) / 1000;
        const right = end >= 1000 - MARGIN ? width - (measuredWidth * (1000 - end)) / 1000 : (width * end) / 1000;
        const place = {
          position: 'absolute' as const,
          left,
          top: y + shift,
          width: right - left,
          ...(runsOn ? { bottom: -r } : { height: h }),
        };
        if (bar) return <View key={`pane-${i}`} style={place}><FeedPillSurface /></View>;
        const radius = square ? 0 : r;
        const blurred = frosted && !!skin;
        return (
          <View key={`pane-${i}`} style={[skin?.card, place, { borderRadius: radius }, blurred && { backgroundColor: 'transparent' }]}>
            {blurred ? <FrostAt left={place.left} top={y + insets.top - measuredTop} radius={radius} /> : null}
          </View>
        );
      })}
      {rest.map(([x, y, w, h, r, kind], i) => {
        const card = kind === 's';
        const soft = card || (kind === 'b' && BIG_PICTURE < (w / 1000) * width * h);
        return (
        <View key={i} style={{
          position: 'absolute',
          left: (x / 1000) * width,
          top: y + shift,
          width: (w / 1000) * width,
          height: h,
          borderRadius: square ? 0 : r,
          backgroundColor: soft ? panel : fill,
          borderWidth: card ? StyleSheet.hairlineWidth : 0,
          borderColor: panel,
        }} />
        );
      })}
    </View>
  );
}
