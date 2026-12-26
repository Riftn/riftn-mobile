import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { RtcSurfaceView } from "react-native-agora";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import { useCall } from "../../context/CallContext";
import { ClearAway } from "./CallChrome";
import type { PeerIdentity } from "./usePeerIdentity";

/**
 * The other person's shared screen in a 1:1 call: fitted to the stage (a
 * computer screen is wide, so it letterboxes instead of cropping), with a
 * "@name is sharing" label and their face in the top corner, their camera on
 * a video call or their picture on a voice call.
 */
export const CallPeerScreen: React.FC<{ peer: PeerIdentity; face?: React.ReactNode }> = ({ peer, face }) => {
  const { peerScreenCanvas, peerScreenEpoch } = useCall();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const rowTop = insets.top + 112;
  return (
    <>
      <View style={styles.screen} pointerEvents="none">
        <RtcSurfaceView key={`screen-${peerScreenCanvas.uid}-${peerScreenEpoch}`} style={StyleSheet.absoluteFill} canvas={peerScreenCanvas} />
      </View>
      <ClearAway style={[styles.label, { top: rowTop }]} pointerEvents="none">
        <Icon name="MonitorUp" size={13} color="rgba(255,255,255,0.9)" />
        <Text style={styles.labelText} numberOfLines={1}>
          {t("calls.peerSharing", { defaultValue: "{{name}} is sharing", name: peer.name })}
        </Text>
      </ClearAway>
      <ClearAway style={[styles.face, { top: rowTop }]} pointerEvents="none">
        {face ?? <Avatar uri={peer.avatarUrl} size={96} radius={0} name={peer.name.replace(/^@/, "")} />}
      </ClearAway>
    </>
  );
};

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000000",
  },
  label: {
    position: "absolute",
    left: 16,
    maxWidth: "52%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.6)",
  },
  labelText: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 1,
  },
  face: {
    position: "absolute",
    right: 16,
    width: 96,
    height: 128,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.7)",
    backgroundColor: "#17171B",
    alignItems: "center",
    justifyContent: "center",
  },
});

export default CallPeerScreen;
