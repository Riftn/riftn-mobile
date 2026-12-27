import React from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import DarkPageModal from "../ui/DarkPageModal";
import { FullWindowOverlay } from "react-native-screens";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { RenderModeType, RtcSurfaceView, RtcTextureView, VideoSourceType } from "react-native-agora";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import { CallControl, CallDock, CallFoot, CallPill, CallRow, OverVideo } from "../Call/CallChrome";
import { usePeerIdentity } from "../Call/usePeerIdentity";
import { useCall } from "../../context/CallContext";
import { useStages } from "../../context/StageContext";
import { useGuestRoomLink } from "../../hooks/useGuestRoomLink";
import { guestUid } from "../../libs/guest-link";
import type { GuestRoomEntry } from "../../libs/guest-room";
import { useKeepScreenOn } from "../../libs/keepAwake";
import { toastInfo } from "../../libs/toast";

/**
 * Being a guest on someone's live, inside the app.
 *
 * First a stop where nothing is sent yet: who it is, and whether the
 * microphone and camera start on. Then the host large, the other guests and
 * yourself small, as on the website. The guest hears the host directly, never
 * the broadcast, which runs seconds behind.
 */

// Picked at render: Android's surface views ignore clipping and stacking.
const videoView = () => (Platform.OS === "android" ? RtcTextureView : RtcSurfaceView);

/** Above everything on iPhone, sheets included. Android's own dialog window does the same. */
function Cover({ onBack, children }: { onBack: () => void; children: React.ReactNode }) {
  if (Platform.OS === "ios") return <FullWindowOverlay>{children}</FullWindowOverlay>;
  return <DarkPageModal statusBarTranslucent animationType="fade" onRequestClose={onBack}>{children}</DarkPageModal>;
}

function Face({ wallet, size }: { wallet: string; size: number }) {
  const peer = usePeerIdentity(wallet);
  return <Avatar uri={peer.avatarUrl} size={size} name={peer.name.replace(/^@/, "")} />;
}

function PersonTile({ wallet, here, video, waiting, large, muted }: {
  wallet: string; here: boolean; video: boolean; waiting: string; large?: boolean; muted?: boolean;
}) {
  const peer = usePeerIdentity(wallet);
  const VideoView = videoView();
  return (
    <View style={[styles.tile, large ? styles.large : styles.small]}>
      <View style={styles.face} pointerEvents="none"><Face wallet={wallet} size={large ? 112 : 52} /></View>
      {video ? (
        <VideoView
          style={StyleSheet.absoluteFill}
          canvas={{ uid: guestUid(wallet), sourceType: VideoSourceType.VideoSourceRemote, renderMode: RenderModeType.RenderModeHidden }}
        />
      ) : null}
      <NameChip name={here ? peer.name : `${peer.name} · ${waiting}`} muted={muted} />
    </View>
  );
}

function NameChip({ name, muted }: { name: string; muted?: boolean }) {
  return (
    <View style={styles.chip} pointerEvents="none">
      {muted ? <Icon name="MicOff" size={11} color="#FFFFFF" /> : null}
      <Text style={styles.chipText} numberOfLines={1}>{name}</Text>
    </View>
  );
}

export default function GuestRoom({ entry }: { entry: GuestRoomEntry }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { currentCall } = useCall();
  const { currentSpace } = useStages();
  const guest = useGuestRoomLink(entry);
  const host = usePeerIdentity(entry.host);
  const VideoView = videoView();
  useKeepScreenOn(guest.phase === "on", "guest-room");

  // A ringing phone needs the screen. The room carries on behind it, and ends
  // only if the call is answered.
  if (currentCall) return null;

  const join = () => {
    if (currentSpace) { toastInfo(t("liveViewer.guestLeaveStage")); return; }
    void guest.goOnScreen();
  };
  const controls = (
    <>
      <CallControl
        icon={guest.mic && !guest.hostMuted ? "Mic" : "MicOff"}
        label={guest.hostMuted ? t("calls.muted") : guest.mic ? t("calls.mute") : t("calls.unmute")}
        active={!guest.mic || guest.hostMuted}
        disabled={guest.hostMuted}
        onPress={guest.toggleMic}
      />
      <CallControl
        icon={guest.camera ? "Video" : "VideoOff"}
        label={guest.camera ? t("calls.camera") : t("calls.cameraOff")}
        active={!guest.camera}
        onPress={guest.toggleCamera}
      />
    </>
  );
  const notice = guest.problem === "camera" ? t("liveViewer.guestNoCamera")
    : guest.problem === "microphone" ? t("liveViewer.guestNoMic")
    : guest.hostMuted ? t("liveViewer.guestHostMuted")
    : !guest.mic && !guest.camera ? t("liveViewer.guestBothOff") : null;

  if (guest.phase !== "on") {
    const joining = guest.phase === "joining";
    return (
      <Cover onBack={guest.leave}>
        <OverVideo>
          <View style={[styles.stage, { paddingTop: insets.top }]} accessibilityViewIsModal>
            <View style={styles.lobby}>
              <Avatar uri={host.avatarUrl} size={Math.min(148, width * 0.36)} name={host.name.replace(/^@/, "")} />
              <Text style={styles.title}>
                {t(entry.invited ? "liveViewer.guestInvitedBy" : "liveViewer.guestApprovedBy", { name: host.name })}
              </Text>
              <Text style={styles.body}>{t("liveViewer.guestLobbyBody")}</Text>
            </View>
            <CallFoot>
              <CallDock>{controls}</CallDock>
              <CallRow>
                <CallPill icon="X" label={t("liveViewer.guestNotNow")} onPress={guest.leave} />
                {joining
                  ? <View style={styles.joining}><ActivityIndicator color="#FFFFFF" /></View>
                  : <CallPill icon="Video" label={t("liveViewer.guestGoOnScreen")} onPress={join} solid />}
              </CallRow>
            </CallFoot>
          </View>
        </OverVideo>
      </Cover>
    );
  }

  const people = guest.link?.people;
  const others = (guest.room?.seats ?? []).filter((seat) => seat.status === "accepted" && seat.wallet !== entry.wallet);
  const waiting = t("calls.connecting");
  const at = (wallet: string) => people?.get(guestUid(wallet));
  return (
    <Cover onBack={guest.leave}>
      <OverVideo>
        <View style={[styles.stage, { paddingTop: insets.top + 8 }]} accessibilityViewIsModal>
          <View style={styles.top}>
            <View style={styles.live}><Text style={styles.liveText}>{t("liveViewer.guestOnScreen")}</Text></View>
            {guest.link?.connected ? null : <ActivityIndicator size="small" color="#FFFFFF" />}
          </View>
          <View style={styles.room}>
            <PersonTile wallet={entry.host} here={!!at(entry.host)} video={!!at(entry.host)?.video} waiting={waiting} large />
            <View style={styles.strip}>
              <View style={[styles.tile, styles.small]}>
                <View style={styles.face} pointerEvents="none"><Face wallet={entry.wallet} size={52} /></View>
                {guest.camera ? (
                  <VideoView
                    style={StyleSheet.absoluteFill}
                    canvas={{ uid: 0, sourceType: VideoSourceType.VideoSourceCameraPrimary, renderMode: RenderModeType.RenderModeHidden }}
                  />
                ) : null}
                <NameChip name={t("liveViewer.guestYou")} muted={!guest.mic || guest.hostMuted} />
              </View>
              {others.map((seat) => (
                <PersonTile key={seat.id} wallet={seat.wallet} here={!!at(seat.wallet)} video={!!at(seat.wallet)?.video}
                  waiting={waiting} muted={seat.muted} />
              ))}
            </View>
          </View>
          {notice ? <Text style={styles.notice} accessibilityLiveRegion="polite">{notice}</Text> : null}
          <CallFoot>
            <CallDock compact>
              {controls}
              <CallControl icon="RefreshCw" label={t("calls.flip")} onPress={guest.flip} disabled={!guest.camera} />
              <CallControl icon="PhoneOff" label={t("liveViewer.guestLeave")} onPress={guest.leave} primary />
            </CallDock>
          </CallFoot>
        </View>
      </OverVideo>
    </Cover>
  );
}

const styles = StyleSheet.create({
  stage: { ...StyleSheet.absoluteFillObject, backgroundColor: "#000000" },
  lobby: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 14 },
  title: { color: "#FFFFFF", fontSize: 24, fontWeight: "700", textAlign: "center", marginTop: 10 },
  body: { color: "rgba(255,255,255,0.82)", fontSize: 15, lineHeight: 21, textAlign: "center" },
  joining: { flex: 1, minHeight: 56, alignItems: "center", justifyContent: "center" },
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 10 },
  live: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: "#DC2626" },
  liveText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  room: { flex: 1, gap: 8, paddingHorizontal: 12 },
  strip: { flexDirection: "row", gap: 8, height: 168 },
  tile: { overflow: "hidden", borderRadius: 20, backgroundColor: "#18181B" },
  large: { flex: 1 },
  small: { flex: 1, maxWidth: 132 },
  face: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  chip: {
    position: "absolute", left: 8, bottom: 8, maxWidth: "88%", flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(18,18,22,0.6)",
  },
  chipText: { flexShrink: 1, color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  notice: { color: "rgba(255,255,255,0.9)", fontSize: 13, textAlign: "center", paddingHorizontal: 24, paddingTop: 10 },
});
