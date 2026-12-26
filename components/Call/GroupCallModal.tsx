import { useShareControls } from './useShareControls';
import { PUBLIC_CHAT_CALL_ID } from "../../libs/groupCall";
import React from "react";
import { Pressable, StyleSheet, Text, View, ScrollView, useWindowDimensions } from "react-native";
import { RtcSurfaceView, RenderModeType, VideoSourceType } from "react-native-agora";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import { useCall } from "../../context/CallContext";
import { useAuth } from "../../context/AuthContext";
import type { GroupParticipant } from "../../hooks/useCall";
import { CallDuration } from "./CallDuration";
import { CallStage, CallIdentity, CallControl, CallDock, CallFoot, CallPill, CallRow, Fill, useStage } from "./CallChrome";
import { CallCaptionsControl, CallCaptionsOverlay } from "./CallCaptions";
import { CallBackgroundPanel, CallFxButton } from "./CallBackgroundPicker";
import { usePeerIdentity } from "./usePeerIdentity";
import { TownHall } from "./TownHall";
import { CallModButton, CallModSheet } from "./CallModSheet";
import type { CallModAction } from "../../libs/groupCallModeration";
import { toastInfo } from "../../libs/toast";
import { loadTownHallMode, saveTownHallMode, townHallModeNow, TOWN_HALL_FROM, type TownHallMode } from "../../libs/townHall";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import type { GroupScreen } from "../../hooks/useCall";
import { ScreenShareBar, ScreenShareControl } from "./CallScreenShare";
import { CallRoomChat } from "./CallRoomChat";

/**
 * A group call, voice or video, on the same stage as a direct call.
 *
 * Until someone else is in the room it is the ringing screen with the group's
 * name. Then it becomes a grid: one tile per person, their camera when it is
 * on and their picture when it is not, outlined while they talk. Leave is the
 * one solid control; the call carries on for whoever is still in it.
 *
 * Chat (top left, beside minimise) slides the group's own chat up over the
 * lower part of the call. Public voice calls still minimise to open Chat.
 * A screen shared from a computer takes the stage, and everyone
 * moves to the strip under it.
 */
const GroupCallModal: React.FC = () => {
  const {
    isCallActive, isIncoming, isRinging, isConnecting, isReconnecting, currentCall, peerAddress,
    isMuted, isSpeakerOn, isCameraOff, selfSpeaking, groupCamerasFull, groupParticipants, localCanvas,
    isMinimized, setMinimized, endCall, acceptCall, rejectCall,
    toggleMute, toggleSpeaker, toggleCamera, switchCamera,
    callBackground, callBackgroundSupported, setCallBackground, readGroupLevels,
    groupModeration, moderateGroupMember,
    groupScreen, groupScreenCanvas, groupScreenEpoch, screenShareAvailable, isSharingScreen,
  } = useCall();
  const navigation = useNavigation<any>();
  const [chatCallId, setChatCallId] = React.useState<string | null>(null);
  const closeChat = () => setChatCallId(null);
  const [modTarget, setModTarget] = React.useState<number | null>(null);
  // Stable, so the grid's tiles can skip a render when nothing about them changed.
  const openModeration = React.useCallback((participant: GroupParticipant) => setModTarget(participant.uid), []);
  const [fxOpen, setFxOpen] = React.useState(false);
  const [layout, setLayout] = React.useState<TownHallMode>(townHallModeNow);
  React.useEffect(() => { void loadTownHallMode().then(setLayout); }, []);
  const { user } = useAuth();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const caller = usePeerIdentity(isIncoming ? peerAddress : "");
  const self = usePeerIdentity((user?.walletAddress || user?.address || "").toLowerCase());

  const controls = useShareControls(
    currentCall && isCallActive && !isMinimized && !isReconnecting && !fxOpen && groupScreen && chatCallId !== currentCall.id
      ? `${currentCall.id}:${groupScreen.uid}` : null,
  );

  if (!currentCall?.group_id) return null;
  if (!isIncoming && (isMinimized || !(isCallActive || isConnecting))) return null;

  const isVideo = currentCall.call_type === "video";
  const groupName = currentCall.group_name || t("calls.group", { defaultValue: "Group" });
  const kindLabel = isVideo
    ? t("calls.groupVideoCall", { defaultValue: "Group video call" })
    : t("calls.groupVoiceCall", { defaultValue: "Group voice call" });
  const stagePeer = { name: groupName, avatarUrl: isIncoming ? caller.avatarUrl : self.avatarUrl };
  // Back must not decline an incoming call; Accept and Decline are the only exits.
  const minimize = () => { if (!isIncoming) setMinimized(true); };

  if (isIncoming || !isCallActive) {
    const status = isIncoming
      ? t("calls.isCalling", { name: caller.name, defaultValue: "{{name}} is calling" })
      : isRinging
        ? currentCall?.group_id === PUBLIC_CHAT_CALL_ID
          ? t("calls.waitingForPeople", { defaultValue: "Waiting for people to join..." })
          : t("calls.callingGroup", { defaultValue: "Ringing the group..." })
        : t("calls.connecting");
    return (
      <CallStage peer={stagePeer} onRequestClose={minimize} onCorner={isIncoming ? undefined : minimize}>
        <CallIdentity kindIcon={isVideo ? "Video" : "Users"} kindLabel={kindLabel} peer={stagePeer} status={status} ringing={isIncoming || isRinging} />
        <CallFoot>
          {isIncoming ? (
            <CallRow>
              <CallPill icon="PhoneOff" label={t("calls.decline")} onPress={rejectCall} />
              <CallPill icon={isVideo ? "Video" : "Phone"} label={t("calls.accept")} onPress={acceptCall} solid />
            </CallRow>
          ) : (
            <CallDock>
              <CallControl icon={isMuted ? "MicOff" : "Mic"} label={isMuted ? t("calls.unmute") : t("calls.mute")} onPress={toggleMute} active={isMuted} />
              <CallControl icon="PhoneOff" label={t("common.cancel")} onPress={endCall} primary />
            </CallDock>
          )}
        </CallFoot>
      </CallStage>
    );
  }

  const count = groupParticipants.length + 1;
  // Town hall for every group call unless the person picked the grid themselves.
  // A shared screen always takes the town hall stage.
  const hall = !!groupScreen || layout === "hall" || (layout === "auto" && count >= TOWN_HALL_FROM);
  // The "sharing your screen" bar gets its own row above the people.
  const topInset = insets.top + (isSharingScreen ? 110 : 64);
  const flipLayout = () => {
    const next: TownHallMode = hall ? "grid" : "hall";
    saveTownHallMode(next);
    setLayout(next);
  };
  // The chat's moderators: a ⋯ on people opens mute / remove.
  const onModerate = groupModeration.canModerate ? openModeration : undefined;
  const modPerson = modTarget != null ? groupParticipants.find(person => person.uid === modTarget && person.wallet) ?? null : null;
  const pickModeration = (action: CallModAction) => {
    const wallet = modPerson?.wallet;
    setModTarget(null);
    if (!wallet) return;
    void moderateGroupMember(wallet, action).then(done => {
      if (!done) return;
      toastInfo(action === "remove"
        ? t("calls.modRemoved", { defaultValue: "Removed from the call" })
        : action === "mute" ? t("calls.modMuted", { defaultValue: "Muted for everyone" }) : t("calls.modUnmuted", { defaultValue: "Unmuted" }));
    });
  };
  const layoutLabel = hall ? t("calls.gridView", { defaultValue: "Grid" }) : t("calls.townHall", { defaultValue: "Town hall" });
  const groupId = currentCall.group_id;
  const publicVoiceCall = groupId === PUBLIC_CHAT_CALL_ID && !isVideo;
  const chatOpen = chatCallId === currentCall.id;
  const openChat = () => {
    if (publicVoiceCall) {
      setMinimized(true);
      navigation.navigate(ScreenNames.LiveChat);
      return;
    }
    setChatCallId(chatOpen ? null : currentCall.id);
  };

  return (
    <CallStage peer={stagePeer} onRequestClose={chatOpen ? closeChat : minimize} onCorner={minimize}>
      <View style={[styles.top, { paddingTop: insets.top + 18, paddingHorizontal: 116 }]} pointerEvents="none">
        <View style={styles.chip}>
          <Text style={styles.chipName} numberOfLines={1}>{groupName}</Text>
          <Text style={styles.chipTime}>{isReconnecting ? t("calls.reconnecting") : <CallDuration fallback={t("calls.connected")} />}</Text>
        </View>
      </View>
      <ChatButton open={chatOpen} top={insets.top + 12} onPress={openChat} label={t("calls.roomChat", { defaultValue: "Chat" })} />
      {groupScreen ? null : <LayoutButton hall={hall} besideFx={isVideo && callBackgroundSupported} top={insets.top + 12} onPress={flipLayout} label={layoutLabel} />}
      {hall ? (
        <TownHall
          topInset={topInset}
          bottomInset={0}
          isVideo={isVideo}
          self={{ name: self.name, avatarUrl: self.avatarUrl, camera: isVideo && !isCameraOff, muted: isMuted }}
          localCanvas={localCanvas}
          participants={groupParticipants}
          readGroupLevels={readGroupLevels}
          onModerate={onModerate}
          screen={groupScreen ? <GroupScreenShot target={controls.target} screen={groupScreen} canvas={groupScreenCanvas} epoch={groupScreenEpoch} /> : undefined}
        />
      ) : (
        <TileGrid
          topInset={topInset}
          bottomInset={Math.max(22, insets.bottom + 10) + 124}
          self={{ name: t("calls.you", { defaultValue: "You" }), avatarUrl: self.avatarUrl, video: isVideo && !isCameraOff, muted: isMuted, speaking: selfSpeaking && !isMuted }}
          localCanvas={localCanvas}
          participants={groupParticipants}
          onModerate={onModerate}
        />
      )}
      {isVideo && callBackgroundSupported ? (
        <CallFxButton open={fxOpen} active={callBackground !== "none"} onToggle={() => setFxOpen(open => !open)} />
      ) : null}
      <ScreenShareBar top={62} />
      <CallFoot>
        <CallCaptionsOverlay />
        {isVideo && callBackgroundSupported && fxOpen ? (
          <CallBackgroundPanel value={callBackground} onPick={setCallBackground} onClose={() => setFxOpen(false)} />
        ) : null}
        {isVideo || screenShareAvailable ? <CallCaptionsControl variant="chip" /> : null}
        <CallDock compact={isVideo}>
          {!controls.hidden && (
            <>
              {!isVideo ? (
                <CallControl icon={isSpeakerOn ? "Volume2" : "Volume1"} label={t("calls.speaker")} onPress={toggleSpeaker} active={isSpeakerOn} />
              ) : null}
              <CallControl icon={isMuted ? "MicOff" : "Mic"} label={isMuted ? t("calls.unmute") : t("calls.mute")} onPress={toggleMute} active={isMuted} compact={isVideo} />
              {isVideo ? (
                <>
                  {/* Every camera slot taken: the button says so, and a tap explains how to get one. */}
                  <CallControl
                    icon={isCameraOff ? "VideoOff" : "Video"}
                    label={isCameraOff && groupCamerasFull ? t("calls.camerasFull", { defaultValue: "Cameras full" }) : t("calls.camera")}
                    onPress={toggleCamera}
                    active={isCameraOff}
                    dimmed={isCameraOff && groupCamerasFull}
                    compact
                  />
                  <CallControl icon="SwitchCamera" label={t("calls.flip")} onPress={switchCamera} compact />
                </>
              ) : null}
              <ScreenShareControl compact={isVideo} />
              {isVideo || screenShareAvailable ? null : <CallCaptionsControl />}
            </>
          )}
          <CallControl icon="PhoneOff" label={t("calls.leave", { defaultValue: "Leave" })} onPress={endCall} primary compact={isVideo} />
        </CallDock>
      </CallFoot>
      {!publicVoiceCall ? (
        <CallRoomChat key={currentCall.id} open={chatOpen} groupId={groupId} groupName={groupName} onClose={closeChat} />
      ) : null}
      {modPerson ? (
        <CallModSheet
          participant={modPerson}
          top={hall ? insets.top + 64 : undefined}
          bottom={hall ? undefined : Math.max(16, insets.bottom + 8)}
          onPick={pickModeration} onClose={() => setModTarget(null)} />
      ) : null}
    </CallStage>
  );
};

/** Top left, beside minimise: the group's own chat. Filled while it is open. */
function ChatButton({ open, top, onPress, label }: { open: boolean; top: number; onPress: () => void; label: string }) {
  const { palette } = useStage();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: open }} hitSlop={8}
      style={({ pressed }) => [styles.layout, { top: top + 2, left: 68 }, pressed && { opacity: 0.85 }]}>
      <Fill color={open ? palette.fg : palette.dock} line={open ? undefined : palette.line} />
      <View><Icon name="MessageCircle" size={18} color={open ? palette.onFg : palette.fg} /></View>
    </Pressable>
  );
}

/** A screen someone shares into the room, fitted on black, with who is sharing in the corner. */
function GroupScreenShot({ screen, canvas, epoch, target }: { target?: React.ReactNode; screen: GroupScreen; canvas: React.ComponentProps<typeof RtcSurfaceView>["canvas"]; epoch: number }) {
  const { t } = useTranslation();
  const sharer = usePeerIdentity(screen.wallet ?? "");
  return (
    <View style={[StyleSheet.absoluteFill, styles.screen]}>
      <RtcSurfaceView key={`group-screen-${screen.uid}-${epoch}`} style={StyleSheet.absoluteFill} canvas={canvas} />
      {target}
      <View style={styles.shareLabel} pointerEvents="box-only">
        <Icon name="MonitorUp" size={13} color="rgba(255,255,255,0.9)" />
        <Text style={styles.shareLabelText} numberOfLines={1}>
          {screen.wallet
            ? t("calls.peerSharing", { defaultValue: "{{name}} is sharing", name: sharer.name })
            : t("calls.screenShare", { defaultValue: "Screen share" })}
        </Text>
      </View>
    </View>
  );
}

/** Top-right switch between town hall and the even grid (left of the effects button on video). */
function LayoutButton({ hall, besideFx, top, onPress, label }: { hall: boolean; besideFx: boolean; top: number; onPress: () => void; label: string }) {
  const { palette } = useStage();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={[styles.layout, { top, right: besideFx ? 64 : 16 }]}>
      <Fill color={palette.dock} line={palette.line} />
      <View><Icon name={hall ? "LayoutGrid" : "Presentation"} size={18} color={palette.fg} /></View>
    </Pressable>
  );
}

type SelfTile = { name: string; avatarUrl: string | null; video: boolean; muted: boolean; speaking: boolean };

/**
 * The screen splits as people join, up to four: one fills it, two take a half
 * each, three are a wide tile over two, four are quarters. A fifth person and
 * on keep quarter tiles and the grid scrolls for the rest.
 */
function TileGrid({ topInset, bottomInset, self, localCanvas, participants, onModerate }: {
  topInset: number; bottomInset: number; self: SelfTile; localCanvas: React.ComponentProps<typeof RtcSurfaceView>["canvas"]; participants: GroupParticipant[];
  onModerate?: (participant: GroupParticipant) => void;
}) {
  const { width, height } = useWindowDimensions();
  const count = participants.length + 1;
  const gap = 8;
  const full = width - 24;
  const half = (full - gap) / 2;
  const room = Math.max(240, height - topInset - bottomInset);
  const tileHeight = count === 1 ? room : (room - gap) / 2;
  const widthOf = (index: number) => (count <= 2 || (count === 3 && index === 0) ? full : half);
  return (
    <ScrollView
      style={styles.gridScroll}
      contentContainerStyle={[styles.grid, { paddingTop: topInset, paddingBottom: bottomInset, gap }]}
      scrollEnabled={count > 4}
      showsVerticalScrollIndicator={false}
    >
      <Tile width={widthOf(0)} height={tileHeight} name={self.name} avatarUrl={self.avatarUrl} muted={self.muted} speaking={self.speaking}>
        {self.video ? <RtcSurfaceView style={StyleSheet.absoluteFill} canvas={localCanvas} zOrderMediaOverlay /> : null}
      </Tile>
      {participants.map((participant, index) => (
        <RemoteTile key={participant.uid} participant={participant} width={widthOf(index + 1)} height={tileHeight} onModerate={onModerate} />
      ))}
    </ScrollView>
  );
}

interface RemoteTileProps {
  participant: GroupParticipant; width: number; height: number; onModerate?: (participant: GroupParticipant) => void;
}

// The call hands every person a new object each time anyone starts or stops
// talking. A room holds up to 128, so a tile only renders again when what it
// shows has changed.
const sameRemoteTile = (a: RemoteTileProps, b: RemoteTileProps) =>
  a.width === b.width && a.height === b.height && a.onModerate === b.onModerate
  && a.participant.uid === b.participant.uid && a.participant.wallet === b.participant.wallet
  && a.participant.audio === b.participant.audio && a.participant.video === b.participant.video
  && a.participant.speaking === b.participant.speaking && a.participant.modMuted === b.participant.modMuted;

const RemoteTile = React.memo(function RemoteTile({ participant, width, height, onModerate }: RemoteTileProps) {
  const peer = usePeerIdentity(participant.wallet ?? "");
  const { t } = useTranslation();
  return (
    <Tile width={width} height={height} name={participant.wallet ? peer.name : "…"} avatarUrl={peer.avatarUrl} muted={!participant.audio} speaking={participant.speaking}>
      {participant.video ? (
        <RtcSurfaceView
          style={StyleSheet.absoluteFill}
          canvas={{ uid: participant.uid, sourceType: VideoSourceType.VideoSourceRemote, renderMode: RenderModeType.RenderModeHidden }}
        />
      ) : null}
      {onModerate && participant.wallet ? (
        <CallModButton onPress={() => onModerate(participant)} label={t("calls.modMenu", { name: peer.name, defaultValue: "Moderate {{name}}" })} top={8} right={8} size={28} />
      ) : null}
    </Tile>
  );
}, sameRemoteTile);

function Tile({ width, height, name, avatarUrl, muted, speaking, children }: {
  width: number; height: number; name: string; avatarUrl: string | null; muted: boolean; speaking: boolean; children?: React.ReactNode;
}) {
  const { palette } = useStage();
  const face = Math.min(112, Math.max(56, width * 0.38));
  return (
    <View
      style={[
        styles.tile,
        { width, backgroundColor: palette.glass, borderColor: speaking ? palette.fg : palette.line, borderWidth: speaking ? 2 : 1 },
        { height },
      ]}
    >
      <View style={styles.face} pointerEvents="none">
        <Avatar uri={avatarUrl} size={face} name={name.replace(/^@/, "")} />
      </View>
      {children}
      <View style={styles.nameChip} pointerEvents="none">
        {muted ? <Icon name="MicOff" size={11} color="#FFFFFF" /> : null}
        <Text style={styles.nameText} numberOfLines={1}>{name}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 2, alignItems: "center", paddingHorizontal: 70 },
  layout: { position: "absolute", zIndex: 3, width: 40, height: 40, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "100%", paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", backgroundColor: "rgba(18,18,22,0.55)",
  },
  chipName: { flexShrink: 1, color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  chipTime: { color: "rgba(255,255,255,0.8)", fontSize: 14, fontWeight: "500", fontVariant: ["tabular-nums"] },
  gridScroll: { flex: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 12 },
  tile: { borderRadius: 20, overflow: "hidden" },
  face: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  nameChip: {
    position: "absolute", left: 8, bottom: 8, maxWidth: "90%", flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(18,18,22,0.6)",
  },
  nameText: { flexShrink: 1, color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  screen: { backgroundColor: "#000000" },
  shareLabel: {
    position: "absolute", top: 12, left: 12, maxWidth: "80%", flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.6)",
  },
  shareLabelText: { flexShrink: 1, color: "rgba(255,255,255,0.92)", fontSize: 12, fontWeight: "600" },
});

export default GroupCallModal;
