import { useShareControls } from './useShareControls';
import React from "react";
import { useTranslation } from "react-i18next";
import { useCall } from "../../context/CallContext";
import { CallDuration } from "./CallDuration";
import { CallStage, CallIdentity, CallControl, CallDock, CallFoot, CallWave } from "./CallChrome";
import { CallCaptionsControl, CallCaptionsOverlay } from "./CallCaptions";
import type { PeerIdentity } from "./usePeerIdentity";
import { ScreenShareBar, ScreenShareControl } from "./CallScreenShare";
import { CallPeerScreen } from "./CallPeerScreen";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const VoiceCallModal: React.FC<{ peer: PeerIdentity; onMessage: () => void }> = ({ peer, onMessage }) => {
  const {
    isCallActive,
    currentCall,
    isConnecting,
    isRinging,
    peerReached,
    isReconnecting,
    isMuted,
    isSpeakerOn,
    endCall,
    toggleMute,
    toggleSpeaker,
    toggleCamera,
    isMinimized,
    setMinimized,
    peerScreenOn,
    screenShareAvailable,
  } = useCall();

  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  const isAudioCall = currentCall?.call_type === "audio";
  const isVisible = (isCallActive || isConnecting) && isAudioCall && !!currentCall;

  const controls = useShareControls(
    currentCall && isCallActive && !isMinimized && !isReconnecting && peerScreenOn
      ? currentCall.id : null,
  );

  if (!isVisible || isMinimized) return null;

  const status = isRinging
    ? t(peerReached ? "calls.ringing" : "calls.calling")
    : isReconnecting
      ? t("calls.reconnecting")
      : isConnecting
      ? t("calls.connecting")
      : <CallDuration fallback="00:00" />;

  return (
    <CallStage
      peer={peer}
      onRequestClose={() => setMinimized(true)}
      onCorner={() => setMinimized(true)}
      onMessage={isCallActive ? onMessage : undefined}
      live={peerScreenOn}
    >
      {peerScreenOn ? (
        <>
          <CallPeerScreen target={controls.target} peer={peer} />
          <View style={[styles.top, { paddingTop: insets.top + 64 }]} pointerEvents="none">
            <View style={styles.chip}>
              <Text style={styles.chipName} numberOfLines={1}>{peer.name}</Text>
              <Text style={styles.chipTime}>{status}</Text>
            </View>
          </View>
          <View style={styles.fill} pointerEvents={peerScreenOn ? "none" : "auto"} />
        </>
      ) : (
        <CallIdentity kindIcon="Phone" kindLabel={t("calls.voiceCall")} peer={peer} status={status} ringing={isRinging} direct>
          {isCallActive ? <CallWave paused={isMuted} /> : null}
        </CallIdentity>
      )}
      <ScreenShareBar top={peerScreenOn ? 108 : 58} />
      <CallFoot overVideo={peerScreenOn}>
        {isCallActive ? <CallCaptionsOverlay /> : null}
        {isCallActive && screenShareAvailable ? <CallCaptionsControl variant="chip" /> : null}
        <CallDock hidden={controls.hidden} direct>
          <CallControl
            icon={isSpeakerOn ? "Volume2" : "Volume1"}
            label={t("calls.speaker")}
            onPress={toggleSpeaker}
            active={isSpeakerOn}
            direct
          />
          <CallControl
            icon={isMuted ? "MicOff" : "Mic"}
            label={isMuted ? t("calls.unmute") : t("calls.mute")}
            onPress={toggleMute}
            active={isMuted}
            direct
          />
          {/* Turn this into a video call, while it rings or once answered. */}
          {isCallActive || isRinging ? (
            <CallControl icon="Video" label={t("calls.camera")} onPress={toggleCamera} direct />
          ) : null}
          <ScreenShareControl direct />
          {isCallActive && !screenShareAvailable ? <CallCaptionsControl /> : null}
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
  fill: { flex: 1 },
  top: { position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", paddingHorizontal: 70 },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%", paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", backgroundColor: "rgba(18,18,22,0.55)",
  },
  chipName: { color: "#FFFFFF", fontSize: 14, fontWeight: "700", flexShrink: 1 },
  chipTime: { color: "rgba(255,255,255,0.82)", fontSize: 14, fontWeight: "500", fontVariant: ["tabular-nums"] },
});

export default VoiceCallModal;
