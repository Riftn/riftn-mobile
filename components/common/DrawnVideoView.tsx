import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { VideoView, type VideoViewProps } from 'expo-video';

/**
 * Android says "first frame" when the player hands it over, a moment before the
 * view has it: shown at once, the clip was a black box for those frames.
 */
const HANDOVER_MS = Platform.OS === 'android' ? 220 : 0;
/** A live stream's first picture takes longer to reach the view than a clip's. */
export const LIVE_HANDOVER_MS = Platform.OS === 'android' ? 800 : 0;
/** All but unseen, yet drawn: a view at 0 is skipped and never takes the frame. */
const ALMOST_CLEAR = 0.01;

/**
 * A video view that is only seen once it has a picture. A fresh one is a black
 * box until its first frame, over whatever cover stands beneath it, and it is
 * fresh again on every mount. For clips drawn over their own cover.
 */
export const DrawnVideoView = forwardRef<VideoView, VideoViewProps & { handoverMs?: number }>(({ onFirstFrameRender, style, handoverMs = HANDOVER_MS, ...props }, ref) => {
  const [drawn, setDrawn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  // Whoever is told takes its cover or its ring away, so it hears it with the picture.
  const told = useRef(onFirstFrameRender);
  told.current = onFirstFrameRender;
  const show = () => { timer.current = null; setDrawn(true); told.current?.(); };
  return (
    <VideoView
      ref={ref}
      // In the page like any other view: the default one on Android is a window
      // of its own, which neither hides nor follows rounded corners.
      surfaceType="textureView"
      {...props}
      style={[style, { opacity: drawn ? 1 : ALMOST_CLEAR }]}
      onFirstFrameRender={() => {
        if (drawn || !handoverMs) return show();
        timer.current ??= setTimeout(show, handoverMs);
      }}
    />
  );
});
DrawnVideoView.displayName = 'DrawnVideoView';
