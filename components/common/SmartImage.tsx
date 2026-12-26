import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, type ImageProps, type ImageContentFit } from "expo-image";
import type { ImageStyle, StyleProp } from "react-native";
import { cdnImage, cdnImageSource, directMediaUrl, isImageTransformUrl, isMediaCdnUrl, probeMediaCdn, probeTransformOrigin, useMediaCdnReachable, useTransformReachable, withStorageImageHeaders } from "../../libs/cdnImage";
import { isLowEndDevice } from "../../libs/deviceTier";
import { AndroidBlurredImage, needsSafeBlur } from "./BlurSafeImage";

/** A resized copy still loading after this long is dropped for the original. */
const TRANSFORM_STALL_MS = 10_000;
const warmed = new Set<string>();
/** Warm one neighbour into the same native cache the visible image uses. */
export function warmFeedImage(uri: string): void {
  if (!uri || warmed.has(uri)) return;
  warmed.add(uri);
  if (warmed.size > 64) warmed.delete(warmed.values().next().value!);
  const source = withStorageImageHeaders({ uri });
  void Image.prefetch(uri, { cachePolicy: 'memory-disk', headers: (source as { headers?: Record<string, string> }).headers }).then(ok => {
    if (!ok) warmed.delete(uri);
  }).catch(() => warmed.delete(uri));
}

/**
 * A photo's shape (width / height) without drawing it: expo-image decodes it
 * small, through the same cache that paints it. Undefined if it can't load.
 */
export function measureImageAspect(uri: string, width = 64): Promise<number | undefined> {
  if (typeof Image.loadAsync !== 'function') return Promise.resolve(undefined);
  // Fetch a tiny copy for the shape: loading the feed-width file here
  // downloaded every photo of a 30-photo carousel before it was swiped to.
  return Image.loadAsync(cdnImage(cdnImageSource(uri), { width: 64 }), { maxWidth: width, maxHeight: width })
    .then(ref => {
      const { width, height } = ref;
      ref.release();
      return width && height ? width / height : undefined;
    })
    .catch(() => undefined);
}

type SmartImageProps = {
  source: ImageProps["source"];
  contentFit?: ImageContentFit;
  /**
   * Defaults to "memory-disk". expo-image's own default is "disk", which
   * re-reads and re-decodes the file from disk on every scroll-back; for the
   * recycling lists this component feeds that is pure jank.
   */
  cachePolicy?: "none" | "disk" | "memory" | "memory-disk";
  transition?: ImageProps["transition"];
  /** Pass the item id in recycling lists so a reused view can't show the previous image. */
  recyclingKey?: string | null;
  priority?: "low" | "normal" | "high";
  placeholder?: ImageProps["placeholder"];
  placeholderContentFit?: ImageProps["placeholderContentFit"];
  /** Locked-post previews blur their thumbnail; expo-image does this on the GPU. */
  blurRadius?: number;
  /** Recolours every opaque pixel, like RN Image's tintColor — for monochrome icons. */
  tintColor?: string | null;
  /**
   * Defaults to true: decode at the rendered size, not the file's size. Only
   * turn off for a surface that genuinely needs every source pixel.
   */
  allowDownscaling?: boolean;
  /** Animated GIF/WebP play by default; pass false for a still first frame. */
  autoplay?: boolean;
  accessible?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ImageStyle>;
  /**
   * Ignored at runtime: NativeWind has no interop registered for expo-image,
   * so a className never reaches it. Size and position with `style`.
   */
  className?: string;
  onLoadStart?: () => void;
  onLoad?: ImageProps["onLoad"];
  onLoadEnd?: () => void;
  /** The picture is on screen, not only loaded. */
  onDisplay?: () => void;
  /** Fires before onLoadEnd when the source fails, for callers that swap in a fallback. */
  onError?: () => void;
};

// Old and low-memory phones decode remote photos without an alpha channel:
// half the bytes per picture, which is most of what a long feed scroll keeps
// resident. Only cover-fit remote pictures that are not PNG or GIF, since
// those are the ones that can be see-through (icons, stickers, logos).
const LOW_END_RGB = isLowEndDevice();
const MAY_HAVE_ALPHA = /\.(png|gif|svg)(\?|#|$)/i;
function decodeFormatFor(uri: string | undefined, contentFit: string, tintColor: string | null | undefined): "rgb" | undefined {
  if (!LOW_END_RGB || contentFit !== "cover" || tintColor || !uri || !uri.startsWith("http")) return undefined;
  return MAY_HAVE_ALPHA.test(uri) ? undefined : "rgb";
}

export const SmartImage: React.FC<SmartImageProps> = ({
  source,
  contentFit = "cover",
  cachePolicy = "memory-disk",
  transition,
  recyclingKey,
  priority,
  placeholder,
  placeholderContentFit,
  blurRadius,
  tintColor,
  allowDownscaling,
  autoplay,
  accessible,
  accessibilityLabel,
  testID,
  style,
  className,
  onLoadStart,
  onLoad,
  onLoadEnd,
  onDisplay,
  onError,
}) => {
  const imageRef = useRef<Image>(null);
  const uri = typeof source === 'string' ? source : source && typeof source === 'object' && 'uri' in source ? source.uri : undefined;
  const [failedUri, setFailedUri] = useState<string>();
  const original = uri ? cdnImageSource(uri) : undefined;
  // A source built while dehub.io still looked reachable switches to the
  // original as soon as it is known not to be, rather than waiting out a timeout.
  const transformReachable = useTransformReachable();
  const viaTransform = isImageTransformUrl(uri);
  const useOriginal = !!uri && original !== uri && (failedUri === uri || (viaTransform && !transformReachable));
  // The CDN host itself out of reach (it is Cloudflare too): the bucket's direct address.
  const cdnReachable = useMediaCdnReachable();
  const onCdn = isMediaCdnUrl(uri);
  const direct = onCdn && !cdnReachable ? directMediaUrl(uri) : undefined;
  const resolvedUri = direct ?? (useOriginal ? original : uri);
  const resolvedSource = useMemo(() => withStorageImageHeaders(resolvedUri !== uri
    ? typeof source === 'object' ? { ...source, uri: resolvedUri } : { uri: resolvedUri }
    : source), [source, resolvedUri, uri]);
  const handleError = useCallback(() => {
    // One bad file is a 404; a blocked CDN fails them all. Let the probe decide.
    if (onCdn && !direct) void probeMediaCdn();
    if (uri && original !== uri && !useOriginal && !direct) {
      if (viaTransform) void probeTransformOrigin();
      setFailedUri(uri);
      return;
    }
    onError?.();
  }, [uri, original, useOriginal, viaTransform, onError, onCdn, direct]);
  const animatedRef = useRef(false);
  const syncAnimation = useCallback(() => {
    if (!animatedRef.current || autoplay === undefined) return;
    const operation = autoplay ? imageRef.current?.startAnimating() : imageRef.current?.stopAnimating();
    operation?.catch(() => {});
  }, [autoplay]);
  // Android's autoplay prop controls newly loaded resources. An existing GIF
  // needs the native animation command when its row leaves the viewport.
  useEffect(syncAnimation, [syncAnimation]);
  // A resize that stalls never errors on its own: one photo's transform hung
  // for over a minute on a phone while the original loaded instantly. A stall
  // also asks the probe, as an error does: when dehub.io is blocked every
  // resize hangs, and the probe moves every image to its original at once
  // instead of each one waiting out its own timer.
  const stallRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!uri || !viaTransform || useOriginal || original === uri || direct) return;
    stallRef.current = setTimeout(() => {
      void probeTransformOrigin();
      void probeMediaCdn();
      setFailedUri(uri);
    }, TRANSFORM_STALL_MS);
    return () => clearTimeout(stallRef.current);
  }, [uri, viaTransform, useOriginal, original, direct]);
  const handleLoad = useCallback<NonNullable<ImageProps['onLoad']>>((event) => {
    clearTimeout(stallRef.current);
    animatedRef.current = event.source.isAnimated ?? false;
    syncAnimation();
    onLoad?.(event);
  }, [onLoad, syncAnimation]);
  if (needsSafeBlur(blurRadius)) {
    // expo-image blurs with RenderScript on Android, which crashes natively on
    // new Android builds; see BlurSafeImage.
    return (
      <AndroidBlurredImage
        source={resolvedSource}
        contentFit={contentFit}
        blurRadius={blurRadius}
        accessible={accessible}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        style={style}
        onError={handleError}
        onLoadEnd={onLoadEnd}
      />
    );
  }
  return (
    <Image
      ref={imageRef}
      // A resized Supabase Storage URL only comes back as WebP when the request
      // says it accepts WebP, which the native loaders do not say on their own.
      source={resolvedSource}
      contentFit={contentFit}
      cachePolicy={cachePolicy}
      transition={transition}
      recyclingKey={recyclingKey}
      priority={priority}
      placeholder={placeholder}
      placeholderContentFit={placeholderContentFit}
      blurRadius={blurRadius}
      tintColor={tintColor}
      allowDownscaling={allowDownscaling}
      decodeFormat={decodeFormatFor(uri, contentFit, tintColor)}
      autoplay={autoplay}
      accessible={accessible}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={style}
      className={className as any}
      onLoadStart={onLoadStart}
      onLoad={handleLoad}
      onLoadEnd={onLoadEnd}
      onDisplay={onDisplay}
      onError={handleError}
    />
  );
};

export default SmartImage;
