import React, { useEffect, useRef } from "react";
import { AccessibilityInfo } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation, type NavigationProp } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import type { RootStackParamList } from "../../navigation/types";
import { useCall } from "../../context/CallContext";
import { usePeerIdentity } from "./usePeerIdentity";

function DirectCallScreen() {
  const { currentCall, isIncoming, peerAddress, setMinimized } = useCall();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const peer = usePeerIdentity(isIncoming ? currentCall?.caller_address || peerAddress : peerAddress);

  if (isIncoming) {
    const Incoming = require('./IncomingCallModal').default;
    return <Incoming peer={peer} />;
  }
  const Active = currentCall?.call_type === 'video'
    ? require('./VideoCallModal').default
    : require('./VoiceCallModal').default;

  const openMessages = () => {
    setMinimized(true);
    navigation.navigate(ScreenNames.App, {
      screen: ScreenNames.Chat,
      params: { targetAddress: peerAddress, title: peer.name },
    });
  };
  return <Active peer={peer} onMessage={openMessages} />;
}

export default function CallModalsHost() {
  const { currentCall, isIncoming, callSummary, isCallActive, isReconnecting } = useCall();
  const { t } = useTranslation();
  // Announce once across stage changes, without reading the ticking clock.
  const wasReconnecting = useRef(false);
  useEffect(() => {
    if (isCallActive && isReconnecting !== wasReconnecting.current) {
      AccessibilityInfo.announceForAccessibility(t(isReconnecting ? "calls.reconnecting" : "calls.connected"));
    }
    wasReconnecting.current = isCallActive && isReconnecting;
  }, [isCallActive, isReconnecting, t]);

  if (!currentCall) {
    if (!callSummary) return null;
    const Ended = require('./CallEndedScreen').default;
    return <Ended />;
  }
  // Subtitles live as long as the call, minimised or not.
  const Captions = require('./CallCaptions').CallCaptionEngine;
  const Screen = currentCall.group_id ? require('./GroupCallModal').default : DirectCallScreen;
  if (!isIncoming) return <><Captions /><Screen /></>;
  const { IncomingCallPreview } = require('./CallMiniPlayer') as typeof import('./CallMiniPlayer');
  return (
    <>
      <Captions />
      <IncomingCallPreview key={currentCall.id}><Screen /></IncomingCallPreview>
    </>
  );
}
