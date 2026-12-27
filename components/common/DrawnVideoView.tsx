import React, { forwardRef, useState } from 'react';
import { VideoView, type VideoViewProps } from 'expo-video';

/**
 * A video view that is only seen once it has a picture. A fresh one is a black
 * box until its first frame, over whatever cover stands beneath it, and it is
 * fresh again on every mount. For clips drawn over their own cover.
 */
export const DrawnVideoView = forwardRef<VideoView, VideoViewProps>(({ onFirstFrameRender, style, ...props }, ref) => {
  const [drawn, setDrawn] = useState(false);
  return (
    <VideoView
      ref={ref}
      // In the page like any other view: the default one on Android is a window
      // of its own, which neither hides nor follows rounded corners.
      surfaceType="textureView"
      {...props}
      style={[style, { opacity: drawn ? 1 : 0 }]}
      onFirstFrameRender={() => { setDrawn(true); onFirstFrameRender?.(); }}
    />
  );
});
DrawnVideoView.displayName = 'DrawnVideoView';
