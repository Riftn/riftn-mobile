/**
 * The picture for a stream being played over WebRTC.
 *
 * Split out so the WebRTC import stays behind one small component: RTCView
 * comes from react-native-webrtc, which the viewer half of the app otherwise
 * never touches.
 *
 * LiveStreamPlayer owns the controls. This surface keeps a small loader visible
 * until the native renderer reports a picture size.
 */

import { usePlaybackWait } from '../../hooks/usePlaybackWait';
import React, { useMemo, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { RTCView, type MediaStream } from "react-native-webrtc";
import { useKeepScreenOn } from "../../libs/keepAwake";
import LiveBufferRing from "./LiveBufferRing";

interface Props {
  stream: MediaStream;
  /** `cover` fills the frame and crops; the feed and the viewer both want it. */
  objectFit?: "cover" | "contain";
  /** The picture's own size, whenever the native renderer reports one. */
  onVideoSize?: (size: { width: number; height: number }) => void;
  /** iPhone: leaving the app floats this picture over other apps. */
  floats?: boolean;
}

const LiveWebRtcView: React.FC<Props> = ({ stream, objectFit = "contain", onVideoSize, floats = false }) => {
  const [renderedStream, setRenderedStream] = useState<MediaStream | null>(null);
  const showLoader = usePlaybackWait(renderedStream !== stream, stream.toURL());
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  // The window takes the picture's own shape; the system caps its size.
  const floating = useMemo(
    () => ({ enabled: floats, startAutomatically: true, stopAutomatically: true, ...(size ? { preferredSize: size } : {}) }),
    [floats, size],
  );
  // Unlike the HLS player, RTCView does not hold the screen on by itself.
  useKeepScreenOn(true, "live-webrtc-view");
  return (
  <View style={[StyleSheet.absoluteFill, styles.backdrop]}>
    <RTCView
      streamURL={stream.toURL()}
      style={StyleSheet.absoluteFill}
      objectFit={objectFit}
      iosPIP={Platform.OS === 'ios' ? floating : undefined}
      onDimensionsChange={({ nativeEvent: { width, height } }) => {
        if (width > 0 && height > 0) {
          setRenderedStream(stream);
          setSize((was) => was?.width === width && was.height === height ? was : { width, height });
          onVideoSize?.({ width, height });
        }
      }}
      /* On Android an RTCView is a SurfaceView, and two of them at zOrder 0
         resolve by luck. The feed's own preview of the same stream can still
         hold its surface underneath this screen — pages stay mounted — and
         when it did, the post page drew black over a card that kept playing.
         The viewer's picture sits above anything the feed left behind. */
      zOrder={1}
    />
    {showLoader && (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <LiveBufferRing />
      </View>
    )}
  </View>
);
};

const styles = StyleSheet.create({
  // Letterboxing is drawn by us, not left to whatever sits behind the surface.
  backdrop: { backgroundColor: "#000" },
});

export default LiveWebRtcView;
