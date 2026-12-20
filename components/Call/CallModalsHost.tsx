import React from "react";
import { useNavigation, type NavigationProp } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import type { RootStackParamList } from "../../navigation/types";
import { useCall } from "../../context/CallContext";
import { IncomingCallPreview } from "./CallMiniPlayer";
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
  const { currentCall, isIncoming, callSummary } = useCall();
  if (!currentCall) {
    if (!callSummary) return null;
    const Ended = require('./CallEndedScreen').default;
    return <Ended />;
  }
  // Subtitles live as long as the call, minimised or not.
  const Captions = require('./CallCaptions').CallCaptionEngine;
  const Screen = currentCall.group_id ? require('./GroupCallModal').default : DirectCallScreen;
  return (
    <>
      <Captions />
      {isIncoming ? <IncomingCallPreview key={currentCall.id}><Screen /></IncomingCallPreview> : <Screen />}
    </>
  );
}
