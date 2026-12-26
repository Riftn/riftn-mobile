import { useShareControls } from './useShareControls';
import React from "react";
import { View, Text, StyleSheet, Platform } from "react-native";
import { RtcSurfaceView, RtcTextureView } from "react-native-agora";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { useCall } from "../../context/CallContext";
import { CallDuration } from "./CallDuration";
import { CallStage, CallIdentity, CallControl, CallDock, CallFoot } from "./CallChrome";
import { CallCaptionsControl, CallCaptionsOverlay } from "./CallCaptions";
import type { PeerIdentity } from "./usePeerIdentity";
import { CallBackgroundPanel, CallFxButton } from "./CallBackgroundPicker";
import { ScreenShareBar, ScreenShareControl } from "./CallScreenShare";
import { CallPeerScreen } from "./CallPeerScreen";

// Picked at render, not when this file loads, so opening the app never loads
// react-native-agora (its iPhone module stops other apps' music; see hooks/useCall).
const localVideoView = () => (Platform.OS === "android" ? RtcTextureView : RtcSurfaceView);

const VideoCallModal: React.FC<{ peer: PeerIdentity; onMessage: () => void }> = ({ peer, onMessage }) => {
  const {
    isCallActive,
    currentCall,
    isConnecting,
    isRinging,
    peerReached,
    isReconnecting,
    isMuted,
    isSpeakerOn,
    isCameraOff,
    localCanvas,
    localVideoEpoch,
    remoteCanvas,
    remoteVideoEpoch,
    remoteUid,
    isMinimized,
    setMinimized,
    endCall,
    toggleMute,
    toggleSpeaker,
    toggleCamera,
    switchCamera,
    callBackground,
    callBackgroundSupported,
    setCallBackground,
    peerScreenOn,
  } = useCall();

  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const isVideoCall = currentCall?.call_type === "video";
  const isVisible = (isCallActive || isConnecting) && isVideoCall && !!currentCall;

  // Own camera sits just above the controls, and rises with them when subtitles show.
  // Kept above the early return so the hook order never changes between renders.
  const [footHeight, setFootHeight] = React.useState(0);
  const [fxOpen, setFxOpen] = React.useState(false);

  const controls = useShareControls(
    currentCall && isCallActive && !isMinimized && !isReconnecting && !fxOpen && peerScreenOn
      ? currentCall.id : null,
  );

  if (!isVisible || isMinimized) return null;
  const LocalVideoView = localVideoView();

  const live = !!remoteUid;
  const status = isRinging
    ? t(peerReached ? "calls.ringing" : "calls.calling")
    : isReconnecting
      ? t("calls.reconnecting")
      : isConnecting
      ? t("calls.connecting")
      : <CallDuration fallback="00:00" />;
  const footClearance = footHeight ? footHeight + 8 : Math.max(22, insets.bottom + 10) + 176;

  return (
    <CallStage
      peer={peer}
      live={live}
      onRequestClose={() => setMinimized(true)}
      onCorner={() => setMinimized(true)}
      onMessage={isCallActive ? onMessage : undefined}
    >
      {live ? (
        <>
          {peerScreenOn ? (
            // Their screen big, their camera in the corner.
            <CallPeerScreen target={controls.target} peer={peer} face={<RtcSurfaceView key={`remote-${remoteUid}-${remoteVideoEpoch}`} style={StyleSheet.absoluteFill} canvas={remoteCanvas} zOrderMediaOverlay />} />
          ) : (
            <RtcSurfaceView key={`remote-${remoteUid}-${remoteVideoEpoch}`} style={StyleSheet.absoluteFill} canvas={remoteCanvas} />
          )}
          {/* Name and timer ride over the other person's video once it is up. */}
          <View style={[styles.top, { paddingTop: insets.top + 64 }]} pointerEvents="none">
            <View style={styles.chip}>
              <Text style={styles.chipName} numberOfLines={1}>{peer.name}</Text>
              <Text style={styles.chipTime}>{status}</Text>
            </View>
          </View>
          <View style={styles.fill} pointerEvents={peerScreenOn ? "none" : "auto"} />
        </>
      ) : (
        // Nobody on the far side yet: show who is being called, not an empty camera.
        <CallIdentity kindIcon="Video" kindLabel={t("calls.videoCall")} peer={peer} status={status} ringing={isRinging} direct />
      )}

      {/* Android uses a texture so the preview follows the tile's clipping and stacking. */}
      <View
        style={[styles.self, live ? { bottom: footClearance, width: 104, height: 148 } : { top: insets.top + 68, width: 84, height: 120 }]}
        pointerEvents={peerScreenOn ? "box-only" : "none"}
      >
        {isCameraOff ? (
          <View style={styles.selfOff} accessibilityLabel={t("calls.cameraOff")}>
            <Icon name="VideoOff" size={20} color="rgba(255,255,255,0.62)" />
          </View>
        ) : (
          <LocalVideoView key={localVideoEpoch} style={StyleSheet.absoluteFill} canvas={localCanvas} />
        )}
      </View>

      {callBackgroundSupported ? (
        <CallFxButton open={fxOpen} active={callBackground !== "none"} onToggle={() => setFxOpen(open => !open)} besideMessage={isCallActive} />
      ) : null}

      {/* Before their video is up, your own camera sits top right. */}
      <ScreenShareBar top={live ? 108 : 58} right={live ? undefined : 108} />
      <CallFoot onHeight={setFootHeight} overVideo={live}>
        {isCallActive ? <CallCaptionsOverlay /> : null}
        {callBackgroundSupported && fxOpen ? (
          <CallBackgroundPanel value={callBackground} onPick={setCallBackground} onClose={() => setFxOpen(false)} />
        ) : null}
        {isCallActive ? <CallCaptionsControl variant="chip" /> : null}
        <CallDock hidden={controls.hidden} compact direct>
          <CallControl
            icon={isSpeakerOn ? "Volume2" : "Volume1"}
            label={t("calls.speaker")}
            onPress={toggleSpeaker}
            active={isSpeakerOn}
            direct
            compact
          />
          <CallControl
            icon={isMuted ? "MicOff" : "Mic"}
            label={isMuted ? t("calls.unmute") : t("calls.mute")}
            onPress={toggleMute}
            active={isMuted}
            direct
            compact
          />
          <CallControl
            icon={isCameraOff ? "VideoOff" : "Video"}
            label={t("calls.camera")}
            onPress={toggleCamera}
            active={isCameraOff}
            direct
            compact
          />
          <CallControl icon="SwitchCamera" label={t("calls.flip")} onPress={switchCamera} compact direct />
          <ScreenShareControl compact direct />
        </CallDock>
        <CallControl
          icon="PhoneOff"
          label={isCallActive ? t("calls.end") : t("common.cancel")}
          onPress={endCall}
          primary
          direct
          large
        />
      </CallFoot>
    </CallStage>
  );
};

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    alignItems: "center",
    paddingHorizontal: 70,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: "100%",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(18,18,22,0.55)",
  },
  chipName: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    flexShrink: 1,
  },
  chipTime: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 14,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
  self: {
    position: "absolute",
    right: 16,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.7)",
    backgroundColor: "#17171B",
  },
  selfOff: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
});

export default VideoCallModal;
