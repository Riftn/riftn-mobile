import React, { useCallback, useEffect, useRef, useState } from "react";
import { Image as ExpoImage, type ImageProps } from "expo-image";
import { Platform, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { optionalSkia } from "../../libs/skia";
import { storageImage } from "../../libs/cdnImage";

const Bake = Platform.OS === "android"
  ? optionalSkia(() => require("../../libs/skiaBlurBake") as typeof import("../../libs/skiaBlurBake"))
  : null;

/**
 * Blurred pictures that can't crash Android.
 *
 * expo-image blurs on Android with RenderScript (glide-transformations), and
 * RenderScript is gone on new Android builds: a Galaxy S24+ crashed natively
 * (null pointer in libRSDriver on Glide's thread) while scrolling a profile
 * with audio tiles. That crash can't be caught from Java or JS.
 *
 * On Android the picture is instead drawn a few dozen pixels wide and scaled
 * up on the GPU, which softens it like a blur. It stays on expo-image, so it
 * comes straight from the cache the feed already filled: a first try that
 * re-fetched through React Native's Image left the Shorts backdrop empty for
 * the first frames of every open. iOS and unblurred pictures are unchanged.
 *
 * That stretched copy is only the first frame: on builds with Skia, a real
 * Gaussian blur is baked once (libs/skiaBlurBake) and replaces it, because
 * the stretch alone showed blocks and creases instead of a soft blur.
 */

/** The remote or file address of an image source, when it has one. */
export function sourceUri(source: ImageProps["source"]): string | null {
  const one = Array.isArray(source) ? source[0] : source;
  const uri = typeof one === "string" ? one : one && typeof one === "object" && "uri" in one ? (one as { uri?: string }).uri : null;
  return typeof uri === "string" && /^(https?|file|data):/i.test(uri) ? uri : null;
}

/** Width in dp of the small copy: a stronger blur draws it smaller. */
export function blurSampleWidth(boxWidth: number, radius: number): number {
  return Math.max(8, Math.min(64, Math.round((boxWidth * 1.2) / Math.max(4, Math.min(radius, 40)))));
}

export function needsSafeBlur(blurRadius: number | null | undefined): boolean {
  return Platform.OS === "android" && !!blurRadius && blurRadius > 0;
}

/** The soft blur melts in over the stretched copy instead of snapping over it. */
const BAKED_FADE_MS = 180;

type SafeBlurProps = Pick<ImageProps, "source" | "style" | "contentFit" | "blurRadius" | "accessible" | "accessibilityLabel" | "testID" | "cachePolicy" | "autoplay"> & {
  onError?: () => void;
  onLoadEnd?: () => void;
  /**
   * The size it will take, when the page already knows it (a full screen
   * backdrop). Without it the picture waits to be measured, and that answer is
   * late while a page opens: black bars stood round a photo until it came.
   */
  startSize?: { width: number; height: number };
};

/** The size to draw the small copy at, kept while the box only changes a little so the picture isn't loaded again. */
export function steadySample(prev: { w: number; h: number } | null, box: { w: number; h: number } | null, radius: number): { w: number; h: number } | null {
  if (!box || box.w <= 0 || box.h <= 0) return null;
  const w = blurSampleWidth(box.w, radius);
  const h = Math.max(1, Math.round((w * box.h) / box.w));
  return prev && prev.w === w && Math.abs(prev.h - h) <= prev.h * 0.1 ? prev : { w, h };
}

/** The Android path on its own, for components that already wrap expo-image. */
export function AndroidBlurredImage({ source, style, contentFit = "cover", blurRadius, accessible, accessibilityLabel, testID, cachePolicy, autoplay, onError, onLoadEnd, startSize }: SafeBlurProps) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(() => (startSize ? { w: startSize.width, h: startSize.height } : null));
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox((prev) => (prev && prev.w === width && prev.h === height ? prev : { w: width, h: height }));
  }, []);
  // Never fall back to the full picture: blur also hides locked media.
  const sampleRef = useRef<{ w: number; h: number } | null>(null);
  const sample = steadySample(sampleRef.current, box, blurRadius ?? 0);
  useEffect(() => { sampleRef.current = sample; });
  const uri = sourceUri(source);
  const fit = contentFit === "contain" ? "contain" : "cover";
  const [baked, setBaked] = useState<{ key: string; uri: string } | null>(null);
  const bakeKey = Bake && uri && box && box.w > 0 && box.h > 0 ? `${uri}|${box.w}|${box.h}|${blurRadius}|${fit}` : null;
  useEffect(() => {
    if (!Bake || !bakeKey || !uri || !box) return;
    let alive = true;
    // A blurred copy needs only a small picture: ask the storage resizer for
    // about twice the baked size instead of decoding the full photo.
    const small = storageImage(uri, Math.max(48, Math.round(box.w * Bake.bakeScale(blurRadius ?? 0) * 2)));
    void Bake.bakeBlur(small, box.w, box.h, blurRadius ?? 0, fit).then((out) => {
      if (alive && out) setBaked({ key: bakeKey, uri: out });
    });
    return () => { alive = false; };
    // bakeKey already carries every input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bakeKey]);
  const ready = baked && baked.key === bakeKey ? baked.uri : null;
  return (
    <View
      style={[style as any, { overflow: "hidden" }]}
      // Two copies lie on top of each other here. Android fades each one on its
      // own unless told otherwise, so a see-through backdrop jumped brighter the
      // moment the soft copy arrived.
      needsOffscreenAlphaCompositing
      onLayout={onLayout}
      accessible={accessible}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      pointerEvents="none"
    >
      {sample && box ? (
        <ExpoImage
          source={source}
          autoplay={autoplay}
          contentFit={contentFit}
          cachePolicy={cachePolicy}
          transition={0}
          onError={onError ? () => onError() : undefined}
          onLoadEnd={onLoadEnd}
          style={{
            position: "absolute",
            width: sample.w,
            height: sample.h,
            left: (box.w - sample.w) / 2,
            top: (box.h - sample.h) / 2,
            transform: [{ scaleX: box.w / sample.w }, { scaleY: box.h / sample.h }],
          }}
        />
      ) : null}
      {ready ? (
        <ExpoImage source={{ uri: ready }} contentFit="fill" transition={BAKED_FADE_MS} cachePolicy="none" style={StyleSheet.absoluteFill} />
      ) : null}
    </View>
  );
}

/** Drop-in for expo-image's Image wherever it is given a blurRadius. */
export default function BlurSafeImage({ startSize, ...props }: ImageProps & Pick<SafeBlurProps, "startSize">) {
  if (!needsSafeBlur(props.blurRadius)) return <ExpoImage {...props} />;
  const { onError, onLoadEnd } = props;
  return (
    <AndroidBlurredImage
      {...props}
      startSize={startSize}
      onError={onError ? () => onError({ error: "load failed" } as any) : undefined}
      onLoadEnd={onLoadEnd ? () => onLoadEnd() : undefined}
    />
  );
}
