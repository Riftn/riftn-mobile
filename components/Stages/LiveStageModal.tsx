import { CharCount } from "../ui/CharCount";
import { MenuViewport, useMenuBack } from "../Chat/MenuViewport";
import { useTranslation as _useCopy } from 'react-i18next';
import StageEntryControls from "./StageEntryControls";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import React, { useRef, useEffect, useCallback, useState } from "react";
import {
  View,
  Text,
    Alert,
  Platform,
  TouchableOpacity,
  ScrollView,
  Animated,
  useWindowDimensions,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
} from "react-native";
import DarkPageModal from "../ui/DarkPageModal";
import ShareToDmSheet from "../DM/ShareToDmSheet";
import GlassTipSheet from "../Tip/GlassTipSheet";
import WhenOpened from "../ui/WhenOpened";
import { shareWithRef } from "../../libs/shareRef";
import SmartImage from "../common/SmartImage";
import { storageImage } from "../../libs/cdnImage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import TVChatPanel from "../TV/TVChatPanel";
import StageCaptions from "./StageCaptions";
import { StageDubBillSheet } from "./StageDub";
import StageRadioNowPlaying from "./StageRadioNowPlaying";
import { LinearGradient } from "expo-linear-gradient";
import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import { useStages } from "../../context/StageContext";
import { useAuth, useAuthActions } from "../../context/AuthContext";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { storedAvatarSources } from "../../libs/misc";
import type { SpaceParticipant, RaiseHandRequest, FloatingReaction } from "../../hooks/useStages";
import { VOICE_EFFECTS, sameWallet } from "../../hooks/useStages";
import { ShareLinks } from "../../navigation/linking.config";
import StageSoundboard from "./StageSoundboard";
import { ListenerTimer } from "../../libs/listener-timer";
import StageMusicDeck from "./StageMusicDeck";
import StageGifts from "./StageGifts";
import StageScreenShare from "./StageScreenShare";
import { useBookBoost, useSuperpowers } from "../../hooks/useSuperpowers";
import { toastError, toastSuccess } from "../../libs";
import { useTranslation } from "react-i18next";
import { confirmEndStage, confirmLeaveAsSpeaker } from "./confirmEndStage";
import { useStageReminderFaces } from "../../hooks/useStageReminder";
import { useAppTheme } from '../../context/ThemeContext';
import GlassBackdrop from '../theme/GlassBackdrop';
import StageSynthLoops, { stageSynthInks } from "./StageSynthLoops";
import StageCrowdEnergy from "./StageCrowdEnergy";
import { noteCrowdChat } from "../../libs/stage-crowd-energy";
import type { TvChatMessage } from "../../hooks/useTvChat";

import { formatCount } from '../../libs/format-count';
import { personName, personHandle } from "../../libs/person-name";
import { STAGE_REACTIONS } from "../../libs/stage-room-messages";
import { stageRoomLabel } from "../../i18n/stage-room-copy";
import KeyboardSpace from "../ui/KeyboardSpace";
/**
 * Ceiling for a shared screen inside the sheet. A 16:9 box off the full width
 * is fine held upright, but the same box on a phone turned landscape is taller
 * than the sheet itself and would hand the entire room over to it. Takes the
 * live window height, so it follows rotation, split-screen and folds.
 */
const screenShareMaxH = (windowHeight: number) => Math.round(windowHeight * 0.4);

// ── FloatingEmoji ──────────────────────────────────────────────────────────

interface FloatingEmojiProps {
  reaction: FloatingReaction;
  onDone: (id: number) => void;
}

// The cards below are memoised: the room re-renders on every reaction, voice
// level and keystroke, and none of that changes a card whose props did not.
const FloatingEmoji = React.memo<FloatingEmojiProps>(function FloatingEmoji({ reaction, onDone }) {
  const { width: SW, height: SH } = useWindowDimensions();
  const translateY = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const scale = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const duration = 2000 + Math.random() * 600;
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -(SH * 0.45),
        duration,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.3, duration: 180, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1.0, duration: 100, useNativeDriver: true }),
        Animated.delay(duration - 700),
        Animated.timing(opacity, { toValue: 0, duration: 500, useNativeDriver: true }),
      ]),
    ]).start(() => onDone(reaction.id));
  }, []);

  return (
    <Animated.Text
      style={{
        position: "absolute",
        bottom: 140,
        left: (reaction.x / 100) * (SW - 40),
        fontSize: 28,
        transform: [{ translateY }, { scale }],
        opacity,
        pointerEvents: "none",
      } as any}
    >
      {reaction.emoji}
    </Animated.Text>
  );
});

// ── SpeakerCard ────────────────────────────────────────────────────────────

/** The last emoji someone sent, pinned to their avatar while it floats (web does the same). */
const AvatarReaction: React.FC<{ emoji?: string; size: number }> = ({ emoji, size }) =>
  emoji ? (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: -6,
        right: -6,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: "#18181B",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.18)",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: size * 0.55 }}>{emoji}</Text>
    </View>
  ) : null;

interface SpeakerCardProps {
  participant: SpaceParticipant;
  isHost: boolean;
  isSpeaking: boolean;
  onRemove?: (addr: string) => void;
  reaction?: string;
  /** Opens their profile, which carries Report and Block. */
  onOpenProfile?: (identifier: string) => void;
}

const SpeakerCard = React.memo<SpeakerCardProps>(function SpeakerCard({ participant, isHost, isSpeaking, onRemove, reaction, onOpenProfile }) {
  const { t } = useTranslation();
  const { width: SW } = useWindowDimensions();
  const name = personName(participant);
  const isParticipantHost = participant.role === "host";
  const speakingAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (isSpeaking && !participant.is_muted) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(speakingAnim, { toValue: 1.12, duration: 400, useNativeDriver: true }),
          Animated.timing(speakingAnim, { toValue: 1.0, duration: 400, useNativeDriver: true }),
        ])
      ).start();
    } else {
      speakingAnim.stopAnimation();
      speakingAnim.setValue(1);
    }
  }, [isSpeaking, participant.is_muted]);

  return (
    <TouchableOpacity
      onPress={() => onOpenProfile?.(participant.username || participant.wallet_address)}
      disabled={!onOpenProfile}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={t("liveViewer.openProfileOf", { name })}
      style={{ alignItems: "center", width: SW / 3 - 16, marginBottom: 20 }}
    >
      <Animated.View style={{ transform: [{ scale: speakingAnim }] }}>
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          backgroundColor: "rgba(255,255,255,0.08)",
          alignItems: "center",
          justifyContent: "center",
          borderWidth: (isSpeaking && !participant.is_muted) ? 2 : 0,
          borderColor: "#F4F4F5",
          overflow: "hidden",
        }}
      >
        {/* Avatar, not a bare <Image>: a raw Image has no error path, so one
            unfetchable avatar — a dead `blob:` row, a transform the device
            refuses, no signal — left an empty circle with nothing in it. This
            falls back to the initial, the same as every other avatar in the
            app, and covers the no-avatar case in the same breath. */}
        <Avatar
          {...storedAvatarSources(participant.avatar, participant.wallet_address, 64)}
          size={64} radius={64 / 2}
          name={participant.username || participant.wallet_address}
        />
        {participant.is_muted && (
          <View
            style={{
              position: "absolute",
              bottom: 2,
              right: 2,
              width: 18,
              height: 18,
              borderRadius: 9,
              backgroundColor: "#383A3D",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="MicOff" size={10} color="#A6A9AC" />
          </View>
        )}
      </View>
      <AvatarReaction emoji={reaction} size={26} />
      </Animated.View>
      <Text style={{ color: "#fff", fontSize: 12, marginTop: 6, textAlign: "center" }} numberOfLines={1}>
        {name}
      </Text>
      <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 11, marginTop: 1 }}>
        {isParticipantHost ? t("stages.roleHost") : t("stages.roleStageSpeaker")}
      </Text>
      {isHost && !isParticipantHost && onRemove && (
        <TouchableOpacity
          onPress={() => onRemove(participant.wallet_address)}
          style={{
            marginTop: 4,
            paddingHorizontal: 8,
            paddingVertical: 2,
            borderRadius: 8,
            backgroundColor: "rgba(255,255,255,0.2)",
          }}
        >
          <Text style={{ color: "#F4F4F5", fontSize: 11 }}>{t("stages.removeSpeaker")}</Text>
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
});

// ── HandRequestRow ─────────────────────────────────────────────────────────

interface HandRequestRowProps {
  request: RaiseHandRequest;
  onApprove: (addr: string) => void;
  onDecline: (addr: string) => void;
}

const HandRequestRow = React.memo<HandRequestRowProps>(function HandRequestRow({ request, onApprove, onDecline }) {
  const { t } = useTranslation();
  const name = personName(request);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 8,
        paddingHorizontal: 4,
        gap: 10,
      }}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: "rgba(255,255,255,0.08)",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        <Avatar
          {...storedAvatarSources(request.avatar, request.wallet_address, 36)}
          size={36} radius={36 / 2}
          name={request.username || request.wallet_address}
        />
      </View>
      <Text style={{ color: "#fff", flex: 1, fontSize: 13 }} numberOfLines={1}>{name}</Text>
      {/* A hand could only be accepted; one the host did not want stayed in
          the list for the rest of the stage. */}
      <TouchableOpacity
        onPress={() => onDecline(request.wallet_address)}
        accessibilityRole="button"
        accessibilityLabel={`${t("stages.decline")} ${name}`}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        style={{
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.14)",
        }}
      >
        <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 12, fontWeight: "600" }}>{t("stages.decline")}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => onApprove(request.wallet_address)}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        style={{
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 10,
          backgroundColor: "rgba(255,255,255,0.15)",
        }}
      >
        <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>{t("stages.inviteToSpeak")}</Text>
      </TouchableOpacity>
    </View>
  );
});

// ── ListenerCard ───────────────────────────────────────────────────────────

/** Listeners shown by face; the rest are a count, the way web does it. */
// The list scrolls, so it can hold a real crowd; past this the rest is a count.
const LISTENERS_SHOWN = 60;

interface ListenerCardProps {
  participant: SpaceParticipant;
  /** Host only: bring this listener up on stage. */
  onInvite?: (addr: string) => void;
  reaction?: string;
  /** Opens their profile, which carries Report and Block. */
  onOpenProfile?: (identifier: string) => void;
}

const ListenerCard = React.memo<ListenerCardProps>(function ListenerCard({ participant, onInvite, reaction, onOpenProfile }) {
  const { t } = useTranslation();
  const { width: SW } = useWindowDimensions();
  const name = personName(participant);
  return (
    <TouchableOpacity
      onPress={() => onOpenProfile?.(participant.username || participant.wallet_address)}
      disabled={!onOpenProfile}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={t("liveViewer.openProfileOf", { name })}
      style={{ alignItems: "center", width: SW / 3 - 16, marginBottom: 16 }}
    >
      <View>
        <Avatar
          {...storedAvatarSources(participant.avatar, participant.wallet_address, 48)}
          size={48} radius={48 / 2}
          name={participant.username || participant.wallet_address}
        />
        <AvatarReaction emoji={reaction} size={22} />
      </View>
      <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 11, marginTop: 5, textAlign: "center" }} numberOfLines={1}>
        {name}
      </Text>
      {onInvite && (
        <TouchableOpacity
          onPress={() => onInvite(participant.wallet_address)}
          accessibilityRole="button"
          style={{
            marginTop: 4,
            paddingHorizontal: 8,
            paddingVertical: 2,
            borderRadius: 8,
            backgroundColor: "rgba(255,255,255,0.15)",
          }}
        >
          <Text style={{ color: "#F4F4F5", fontSize: 11 }} numberOfLines={1}>{t("stages.inviteToSpeak")}</Text>
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
});

// ── LiveStageModal ─────────────────────────────────────────────────────────

/** The stage hero: avatar size and the box the moving lines are drawn in. */
const HERO_AVATAR = 104;
const HERO_W = 270;
const HERO_H = 230;

// Every control in the room is this tall with this corner.
const STAGE_KEY = 44;
const STAGE_KEY_RADIUS = 10;

const roundKey = {
  width: STAGE_KEY,
  height: STAGE_KEY,
  borderRadius: STAGE_KEY_RADIUS,
  backgroundColor: "rgba(255,255,255,0.08)",
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.1)",
  alignItems: "center",
  justifyContent: "center",
} as const;

const LiveStageModal: React.FC = () => {
  const { theme } = useAppTheme();
  const { t: _copy } = _useCopy();
  const { height: windowHeight } = useWindowDimensions();
  // Insets from the app's root provider. A SafeAreaView inside this
  // statusBarTranslucent full-screen Modal measured 0 on both iPhone and
  // Android, so the title ran under the clock and the status icons.
  const insets = useSafeAreaInsets();
  const {
    isModalOpen,
    initialModalView,
    currentSpace,
    refreshSpaces,
    participants,
    handRequests,
    isMuted,
    myRole,
    hasRaisedHand,
    isConnected,
    isRecording,
    activeSpeakerUids,
    seatWallets,
    floatingReactions,
    voiceEffect,
    ttsVoices,
    isTtsVoicesLoading,
    isTtsGenerating,
    endSpace,
    leaveSpace,
    toggleMute,
    raiseHand,
    lowerHand,
    approveSpeaker,
    declineHand,
    removeSpeaker,
    inviteSpeaker,
    sendReaction,
    dismissFloatingReaction,
    applyVoiceEffect,
    fetchTtsVoices,
    generateTts,
    closeModal,
    joinSpace,
    screenShareUid,
  } = useStages();
  const menuBack = useMenuBack(closeModal);
  const { requireAuth } = useAuthActions();
  const { user } = useAuth();
  const myWallet = user?.walletAddress || user?.address || "";
  const [tipOpen, setTipOpen] = useState(false);
  // The people list and the reactions strip fold away so the chat gets the room.
  const [showPeople, setShowPeople] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  // A tile opens that person's profile, which is where Report and Block live.
  // The profile sheet is a native Modal from the app root and iOS will not
  // present it over this one, so there the room minimises first (it keeps
  // playing) — the same hand-off the room's chat makes.
  const { showUserProfile } = useUserProfileSheet();
  const openProfile = useCallback((identifier: string) => {
    if (!identifier) return;
    if (Platform.OS === "ios") {
      closeModal();
      setTimeout(() => showUserProfile(identifier, { source: "stage" }), 300);
      return;
    }
    showUserProfile(identifier, { source: "stage" });
  }, [closeModal, showUserProfile]);

  const [ttsText, setTtsText] = useSurfaceDraft("components/Stages/LiveStageModal.tsx:ttsText", "");
  const [ttsOpen, setTtsOpen] = useState(true);
  const [selectedVoiceId, setSelectedVoiceId] = useState("");
  const speakerTools = useRef<ScrollView>(null);
  const speechFocused = useRef(false);
  const revealSpeechInput = () => {
    if (speechFocused.current) speakerTools.current?.scrollToEnd({ animated: false });
  };
  const sendSpeech = async () => {
    const submitted = ttsText;
    if (await generateTts(submitted, selectedVoiceId)) setTtsText.complete(submitted, "");
  };


  const spaceTitle = currentSpace?.title ?? "";
  const { t } = useTranslation();
  const [dmStageId, setDmStageId] = useState<string | null>(null);
  useEffect(() => {
    if (!isModalOpen) setDmStageId(null);
  }, [isModalOpen]);

  const handleShare = useCallback(() => {
    if (!currentSpace) return;
    // The link is the point. This used to send "Join me on Riftn Stages" and
    // nothing to tap; it is the same link the stage cards share.
    const shareLink = () => shareWithRef(
      { message: `${t("stages.joinMe", { title: spaceTitle })}\n\n${ShareLinks.stage(currentSpace)}`, title: spaceTitle },
      undefined,
      "stage",
    ).catch(() => {});
    if (!user) {
      void shareLink();
      return;
    }
    Alert.alert(t("stages.share"), undefined, [
      { text: t("feedCard.sendInMessage"), onPress: () => setDmStageId(currentSpace.id) },
      { text: t("communities.shareLink"), onPress: shareLink },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  }, [currentSpace, spaceTitle, t, user]);

  // Front Row is the Blue Whale rung. `status.powers` decides whether this
  // account has it — the badge the client draws from a live wallet read
  // deliberately over-reports, so a local answer would offer a control the
  // server refuses.
  const { data: superpowerStatus } = useSuperpowers();
  // People who set a reminder, shown behind the listeners like web does.
  const { faces: reminderFaces, total: reminderTotal } = useStageReminderFaces(currentSpace?.id);
  const bookFrontRow = useBookBoost();

  // The room's chat feeds its crowd energy meter.
  const crowdSpaceId = currentSpace?.id;
  const crowdHost = currentSpace?.host_wallet_address;
  const feedCrowdChat = useCallback((messages: TvChatMessage[]) => {
    if (crowdSpaceId) noteCrowdChat(crowdSpaceId, messages, crowdHost);
  }, [crowdSpaceId, crowdHost]);

  if (!isModalOpen || initialModalView !== "live" || !currentSpace) return null;

  const isHostRole = myRole === "host";
  const isSpeakerRole = myRole === "speaker";
  const isListenerRole = myRole === "listener";
  // Connected with no participant row at all — guestListenSpace's signature.
  const isGuest = myRole === null;
  const canFrontRow =
    isHostRole &&
    !!currentSpace?.id &&
    !!superpowerStatus?.powers.some(p => p.key === "front_row" && p.unlocked && p.available) &&
    (superpowerStatus?.boostsLeft ?? 0) > 0;

  const handleFrontRow = () => {
    if (!currentSpace?.id) return;
    bookFrontRow.mutate(
      { tokenId: 0, power: "front_row", stageId: currentSpace.id },
      {
        onSuccess: booking => toastSuccess(t("stages.frontRowBooked", { count: booking.minutes })),
        // The server writes these sentences for a person to read.
        onError: (error: any) => toastError(error?.message || t("stages.frontRowFailed")),
      },
    );
  };

  const canSpeak = isHostRole || isSpeakerRole;

  const speakers = participants.filter(p => p.role === "host" || p.role === "speaker");
  // The hero seat: the host while they are on stage, else the first speaker.
  const featured = speakers.find(p => p.role === "host") ?? speakers[0];
  const otherSpeakers = speakers.filter(p => p !== featured);
  const stageInk = stageSynthInks(theme)[0];
  const listeners = participants.filter(p => p.role === "listener");
  // Latest emoji per sender among the ones still floating.
  const avatarReactions: Record<string, string> = {};
  for (const r of floatingReactions) if (r.wallet) avatarReactions[r.wallet] = r.emoji;
  const listenerCount = listeners.length;
  const moreListeners = listenerCount - LISTENERS_SHOWN;
  const inRoom = new Set(participants.map(p => p.wallet_address.toLowerCase()));
  const waitingFaces = reminderFaces.filter(f => !inRoom.has(f.address.toLowerCase()));

  // Who is talking. Voice levels come back per audio seat number. Everyone
  // announces which seat is theirs, so a loud seat maps to a person. Someone
  // on an older build announces nothing; for them the old certainty still
  // holds: when only one other person on stage is unmuted, an unmatched voice
  // is theirs. Otherwise nobody is lit, rather than the wrong person.
  const talking = new Set<string>();
  let unmatchedVoice = false;
  for (const uid of activeSpeakerUids) {
    if (uid === 0) continue;
    const wallet = seatWallets[String(uid)];
    if (wallet) talking.add(wallet);
    else unmatchedVoice = true;
  }
  const announced = new Set(Object.values(seatWallets));
  const unmutedOthers = speakers.filter(p => !p.is_muted && !sameWallet(p.wallet_address, myWallet));
  const silentBuilds = unmutedOthers.filter(p => !announced.has(p.wallet_address.toLowerCase()));
  const isSpeaking = (p: SpaceParticipant) =>
    sameWallet(p.wallet_address, myWallet)
      ? !isMuted && activeSpeakerUids.includes(0)
      : talking.has(p.wallet_address.toLowerCase()) ||
        (unmatchedVoice && silentBuilds.length === 1 && silentBuilds[0].wallet_address === p.wallet_address);

  return (
    <DarkPageModal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      // Without this Android swallowed the hardware/gesture back inside the room.
      onRequestClose={menuBack.onRequestClose}
    >
      {/* The room is a live surface and always dark. Without dark-surface,
          System Light turned every white label in it to ink on this black
          backdrop, and the whole room went unreadable. */}
      <View
        className="dark-surface"
        style={{ flex: 1, backgroundColor: theme === 'glass' ? '#021018' : "#000", paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        {theme === 'glass' && <GlassBackdrop />}
        {/* A soft theme glow at the top when the host set no cover. */}
        {!currentSpace.cover_image_url && (
          <LinearGradient
            pointerEvents="none"
            colors={[`${stageInk}33`, "transparent"]}
            start={{ x: 0.2, y: 0 }}
            end={{ x: 0.5, y: 0.6 }}
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          />
        )}
        {/* Host's cover graphic, behind the room.
            Deliberately faint and heavily scrimmed: this is a listening surface
            with avatars, controls and a TTS input stacked over it, and a
            graphic bright enough to admire is one that makes the speaker names
            hard to read. Only rendered when the host set one. */}
        {!!currentSpace.cover_image_url && (
          <View
            pointerEvents="none"
            style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          >
            <SmartImage
              // A 16:9 cover set to fill the screen's height is this wide.
              source={{ uri: storageImage(currentSpace.cover_image_url, (windowHeight * 16) / 9) }}
              recyclingKey={currentSpace.cover_image_url}
              style={{ width: "100%", height: "100%", opacity: 0.22 }}
              contentFit="cover"
            />
            <View
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: "rgba(0,0,0,0.55)",
              }}
            />
          </View>
        )}
        {/* Edge-to-edge Android doesn't resize for the keyboard — without this
            the TTS input at the bottom gets covered while typing. */}
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        {/* Floating reactions overlay */}
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 50 }} pointerEvents="none">
          {floatingReactions.map(r => (
            <FloatingEmoji key={r.id} reaction={r} onDone={dismissFloatingReaction} />
          ))}
        </View>

        {/* Top bar: who is listening (tap for everyone), then share and minimise. */}
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4, gap: 8 }}>
          <TouchableOpacity
            onPress={() => setShowPeople(v => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showPeople }}
            accessibilityLabel={t("stages.listeners", { count: listenerCount })}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              height: STAGE_KEY,
              paddingLeft: 8,
              paddingRight: 12,
              borderRadius: STAGE_KEY_RADIUS,
              backgroundColor: "rgba(0,0,0,0.35)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.1)",
            }}
          >
            <View style={{ flexDirection: "row" }}>
              {listeners.slice(0, 3).map((p, i) => (
                <View key={p.wallet_address} style={{ marginLeft: i === 0 ? 0 : -8, borderWidth: 2, borderColor: "#000", borderRadius: 14 }}>
                  <Avatar
                    {...storedAvatarSources(p.avatar, p.wallet_address, 24)}
                    size={24} radius={24 / 2}
                    name={p.username || p.wallet_address}
                  />
                </View>
              ))}
              {listeners.length === 0 && <Icon name="Users" size={16} color="rgba(255,255,255,0.7)" />}
            </View>
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>{formatCount(listenerCount)}</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          {canFrontRow && (
            <TouchableOpacity
              onPress={handleFrontRow}
              disabled={bookFrontRow.isPending}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={t("stages.frontRow")}
              style={[roundKey, { opacity: bookFrontRow.isPending ? 0.4 : 1 }]}
            >
              <Icon name="Crown" size={20} color="rgba(255,255,255,0.85)" />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={handleShare} hitSlop={4} accessibilityRole="button" accessibilityLabel={t("stages.share")} style={roundKey}>
            <Icon name="Share2" size={17} color="rgba(255,255,255,0.85)" />
          </TouchableOpacity>
          <TouchableOpacity onPress={closeModal} hitSlop={4} accessibilityRole="button" accessibilityLabel={t("stages.minimize")} style={roundKey}>
            <Icon name="ChevronDown" size={20} color="rgba(255,255,255,0.85)" />
          </TouchableOpacity>
        </View>

        {/* Raised Hands (host only) — pinned right under the header instead of
            living inside the scrollable body below, so a request to speak
            can't sit unnoticed just because the host hasn't scrolled past the
            speaker grid yet. Capped at ~3 rows with its own scroll so a flood
            of requests can't push the reactions bar and controls off-screen. */}
        {isHostRole && !!myWallet && (
          <StageEntryControls refreshSpaces={refreshSpaces} key={currentSpace.id} spaceId={currentSpace.id} wallet={myWallet} />
        )}

        {isHostRole && handRequests.length > 0 && (
          <View
            style={{
              paddingHorizontal: 12,
              paddingTop: 10,
              borderBottomWidth: 1,
              borderBottomColor: "rgba(255,255,255,0.06)",
            }}
          >
            <Text
              style={{
                color: "rgba(255,255,255,0.45)",
                fontSize: 12,
                fontWeight: "600",
                marginBottom: 8,
                marginLeft: 4,
              }}
            >
              {t("stages.raisedHands", { count: handRequests.length })}
            </Text>
            <ScrollView
              style={{ maxHeight: 3 * 52 }}
              contentContainerStyle={{
                backgroundColor: "rgba(255,255,255,0.04)",
                borderRadius: 14,
                paddingHorizontal: 12,
                paddingVertical: 4,
              }}
              showsVerticalScrollIndicator={false}
            >
              {handRequests.map(r => (
                <HandRequestRow key={r.id} request={r} onApprove={approveSpeaker} onDecline={declineHand} />
              ))}
            </ScrollView>
          </View>
        )}


        <ScrollView
          ref={speakerTools}
          onLayout={revealSpeechInput}
          onContentSizeChange={revealSpeechInput}
          // Listeners: only as tall as the stage, so the chat takes the rest.
          // It still gives way (and scrolls) on a short screen or with the
          // keyboard up: held rigid, it pushed the Leave and hand keys off the
          // bottom. Speakers keep their tools here, capped so the chat stays
          // usable.
          style={{
            flexGrow: 0,
            flexShrink: 1,
            // The reactions strip takes its room from the stage, never from the chat.
            maxHeight: Math.round(windowHeight * Math.min(showReactions ? 0.35 : 0.5, canSpeak || showPeople ? (isHostRole && handRequests.length > 0 ? 0.34 : 0.42) : 0.5)),
          }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 8 }}
          showsVerticalScrollIndicator={false}
        >
          {/* A screen the host is sharing from the web app. Renders nothing
              when nobody is — this app can watch a share but never send one. */}
          <StageScreenShare
            sharerName={currentSpace.host_username}
            maxHeight={screenShareMaxH(windowHeight)}
          />

          {/* What the host is airing on the room's radio (set from web). */}
          <StageRadioNowPlaying spaceId={currentSpace.id} />


          {/* The stage: whoever holds it, wrapped in lines that move with the voice. */}
          {featured && (
            <View style={{ alignItems: "center" }}>
              {/* A shared screen takes this place and names who shares it: with both, the chat had one line left. */}
              {screenShareUid == null && (
                <TouchableOpacity
                  onPress={() => openProfile(featured.username || featured.wallet_address)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={t("liveViewer.openProfileOf", { name: featured.username || featured.wallet_address })}
                  style={{ width: HERO_W, height: HERO_H, alignItems: "center", justifyContent: "center" }}
                >
                  <StageSynthLoops avatarSize={HERO_AVATAR} width={HERO_W} height={HERO_H} theme={theme} />
                  <View style={{ borderRadius: HERO_AVATAR / 2, overflow: "hidden" }}>
                    <Avatar
                      {...storedAvatarSources(featured.avatar, featured.wallet_address, HERO_AVATAR)}
                      size={HERO_AVATAR} radius={HERO_AVATAR / 2}
                      name={featured.username || featured.wallet_address}
                    />
                  </View>
                  {featured.is_muted && (
                    <View style={{ position: "absolute", bottom: HERO_H / 2 - HERO_AVATAR / 2 - 6, right: HERO_W / 2 - HERO_AVATAR / 2 - 6, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(0,0,0,0.75)", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="MicOff" size={13} color="#D4D4D8" />
                    </View>
                  )}
                  <AvatarReaction emoji={avatarReactions[featured.wallet_address.toLowerCase()]} size={28} />
                </TouchableOpacity>
              )}
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 22, textAlign: "center", paddingHorizontal: 24 }} numberOfLines={2}>
                {currentSpace.title}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", marginTop: 6, columnGap: 8, rowGap: 4, paddingHorizontal: 24 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: stageInk }} />
                  <Text style={{ color: stageInk, fontSize: 11, fontWeight: "800", letterSpacing: 0.6 }}>{t("stages.live")}</Text>
                </View>
                <Text style={{ color: "rgba(255,255,255,0.55)", fontSize: 13, flexShrink: 1 }} numberOfLines={1}>
                  {personHandle(featured, personName(featured))}
                </Text>
                {isRecording && (
                  <Text style={{ color: "#F4F4F5", fontSize: 10, fontWeight: "700" }}>{_copy("copy.50a45e647dbb", { defaultValue: "REC" })}</Text>
                )}
                {!isConnected && (
                  <Text style={{ color: "#D4D4D8", fontSize: 11 }}>{t("stages.connecting")}</Text>
                )}
              </View>
            </View>
          )}
          {speakers.length === 0 && (
            <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 13, marginVertical: 24, textAlign: "center" }}>
              {t("stages.noSpeakers")}
            </Text>
          )}

          {/* Everyone else with a mic, smaller, under the host. */}
          {otherSpeakers.length > 0 && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginTop: 14 }}>
              {otherSpeakers.map(p => (
                <SpeakerCard
                  key={p.wallet_address}
                  participant={p}
                  isHost={isHostRole}
                  isSpeaking={isSpeaking(p)}
                  onRemove={isHostRole ? removeSpeaker : undefined}
                  reaction={avatarReactions[p.wallet_address.toLowerCase()]}
                  onOpenProfile={openProfile}
                />
              ))}
            </View>
          )}

          {/* How hot the room is, from everyone's reactions and chat. */}
          <StageCrowdEnergy spaceId={currentSpace.id} theme={theme} />

          {/* The whole room, folded behind the face-pile chip. */}
          {showPeople && (
          <View style={{ marginTop: 12 }}>
          {/* Listeners. A host had no way to see who was in the room, or to
              bring anyone up who had not raised a hand; web shows both. */}
          {(listeners.length > 0 || waitingFaces.length > 0) && (
            <>
              <Text
                style={{
                  color: "rgba(255,255,255,0.45)",
                  fontSize: 12,
                  fontWeight: "600",
                  marginTop: 4,
                  marginBottom: 12,
                  marginLeft: 4,
                }}
              >
                {t("stages.listeners", { count: listeners.length })}
                {reminderTotal > 0 ? ` · ${t("events.goingCount", { count: reminderTotal })}` : ""}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                {listeners.slice(0, LISTENERS_SHOWN).map(p => (
                  <ListenerCard
                    key={p.wallet_address}
                    participant={p}
                    onInvite={isHostRole ? inviteSpeaker : undefined}
                    reaction={avatarReactions[p.wallet_address.toLowerCase()]}
                    onOpenProfile={openProfile}
                  />
                ))}
              </View>
              {moreListeners > 0 && (
                <Text style={{ color: "rgba(255,255,255,0.45)", fontSize: 12, marginLeft: 4 }}>
                  +{formatCount(moreListeners)}
                </Text>
              )}
              {/* Reminder holders who haven't arrived: dimmed, with a bell, so
                  the room never claims they can hear it. */}
              {waitingFaces.length > 0 && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 8, opacity: 0.45 }}>
                  {waitingFaces.map(face => (
                    <View key={face.address} style={{ alignItems: "center", width: "33.33%", marginBottom: 16 }}>
                      <View>
                        <Avatar {...storedAvatarSources(face.avatarUrl, face.address, 48)} size={48} radius={48 / 2} name={face.username || face.address} />
                        <View style={{ position: "absolute", bottom: -2, right: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: "#27272A", alignItems: "center", justifyContent: "center" }}>
                          <Icon name="Bell" size={10} color="#D4D4D8" />
                        </View>
                      </View>
                      <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 11, marginTop: 5 }} numberOfLines={1}>
                        {personName(face)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}


          </View>
          )}

        {/* Voice Effects (host/speaker only) */}
        {canSpeak && (
          <View
            style={{
              paddingHorizontal: 12,
              paddingBottom: 8,
              borderTopWidth: 1,
              borderTopColor: "rgba(255,255,255,0.06)",
              paddingTop: 10,
            }}
          >
            <Text style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: "600", marginBottom: 8 }}>
              {t("stages.voiceEffect")}
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 2 }}>
              {VOICE_EFFECTS.map(effect => (
                <TouchableOpacity accessibilityState={{ selected: voiceEffect === effect.id }}
                  key={effect.id}
                  onPress={() => applyVoiceEffect(effect.id)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 8,
                    backgroundColor: voiceEffect === effect.id ? "#FFFFFF" : "rgba(255,255,255,0.06)",
                    borderWidth: 1,
                    borderColor: voiceEffect === effect.id ? "#FFFFFF" : "rgba(255,255,255,0.1)",
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={{ color: voiceEffect === effect.id ? "#000000" : "rgba(255,255,255,0.6)", fontSize: 12, fontWeight: "500" }}>
                    {t(`stages.voiceEffects.${effect.id}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Soundboard (host/speaker only) — clips ride the same channel
            injection TTS uses, so listeners hear them even while muted. */}
        {/* Host's own songs, played to the room (radio shows open with it out). */}
        {isHostRole && <StageMusicDeck />}

        {isListenerRole && <ListenerTimer />}
        {canSpeak && <StageSoundboard />}

        {/* TTS (host/speaker only) */}
        {canSpeak && (
          <View
            style={{
              paddingHorizontal: 12,
              paddingBottom: 10,
              borderTopWidth: 1,
              borderTopColor: "rgba(255,255,255,0.06)",
              paddingTop: 10,
            }}
          >
            {/* Same fold as the music deck: tap the heading to tuck it away. */}
            <TouchableOpacity
              onPress={() => setTtsOpen((v) => !v)}
              style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 24, marginBottom: ttsOpen ? 8 : 0 }}
              accessibilityRole="button"
              accessibilityState={{ expanded: ttsOpen }}
              accessibilityLabel={t("stages.textToSpeech")}
            >
              <Text style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: "600" }}>
                {t("stages.textToSpeech")}
              </Text>
              <Icon name={ttsOpen ? "ChevronUp" : "ChevronDown"} size={14} color="rgba(255,255,255,0.5)" />
            </TouchableOpacity>
            {ttsOpen && (<>
            {/* Voice picker */}
            {isTtsVoicesLoading ? (
              <ActivityIndicator size="small" color="rgba(255,255,255,0.4)" style={{ marginBottom: 8 }} />
            ) : ttsVoices.length === 0 ? (
              <TouchableOpacity
                onPress={fetchTtsVoices}
                style={{
                  paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10,
                  backgroundColor: "rgba(255,255,255,0.07)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
                  marginBottom: 8, alignSelf: "flex-start",
                }}
              >
                <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 12 }}>{t("stages.loadVoices")}</Text>
              </TouchableOpacity>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 8 }}>
                {ttsVoices.map(v => {
                  const label = [v.labels?.descriptive, v.labels?.accent, v.labels?.gender].filter(Boolean).join(" · ");
                  return (
                    <TouchableOpacity accessibilityState={{ selected: selectedVoiceId === v.voice_id }}
                      key={v.voice_id}
                      onPress={() => setSelectedVoiceId(v.voice_id)}
                      style={{
                        paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10,
                        backgroundColor: selectedVoiceId === v.voice_id ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.06)",
                        borderWidth: 1, borderColor: selectedVoiceId === v.voice_id ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.1)",
                      }}
                    >
                      <Text style={{ color: selectedVoiceId === v.voice_id ? "#fff" : "rgba(255,255,255,0.6)", fontSize: 12 }}>
                        {v.name}
                      </Text>
                      {label ? <Text style={{ color: "rgba(255,255,255,0.6)", fontSize: 11 }}>{label}</Text> : null}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
            {/* Text input + send */}
            <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
              <View style={{ flex: 1 }}>
                <TextInput
                  onFocus={() => { speechFocused.current = true; revealSpeechInput(); }}
                  onBlur={() => { speechFocused.current = false; }}
                  value={ttsText}
                  onChangeText={t => setTtsText(t.slice(0, 500))}
                  placeholder={t("stages.ttsPlaceholder")}
                  placeholderTextColor="rgba(255,255,255,0.3)"
                  multiline
                  style={{
                    backgroundColor: "rgba(255,255,255,0.05)",
                    borderWidth: 1,
                    borderColor: "rgba(255,255,255,0.1)",
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    color: "#fff",
                    fontSize: 13,
                    maxHeight: 80,
                  }}
                />
                <CharCount style={{ color: "rgba(255,255,255,0.6)", fontSize: 11, marginTop: 2, alignSelf: "flex-end" }} length={ttsText.length} max={500} />
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("liveChat.sendMessage")}
                onPress={sendSpeech}
                disabled={isTtsGenerating || !ttsText.trim()}
                style={{
                  width: 44, height: 44, borderRadius: 12,
                  backgroundColor: ttsText.trim() ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.05)",
                  alignItems: "center", justifyContent: "center",
                  borderWidth: 1, borderColor: "rgba(255,255,255,0.2)",
                  marginBottom: 18,
                }}
              >
                {isTtsGenerating
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Icon name="Send" size={18} color={ttsText.trim() ? "#fff" : "rgba(255,255,255,0.3)"} />
                }
              </TouchableOpacity>
            </View>
            </>)}
          </View>
        )}


        </ScrollView>

        {/* Live subtitles, right above the chat and controls as on web. */}
        <View style={{ paddingHorizontal: 12 }}>
        <StageCaptions
          spaceId={currentSpace.id}
          speakers={[
            { wallet: currentSpace.host_wallet_address, name: currentSpace.host_username },
            ...speakers.map(p => ({ wallet: p.wallet_address, name: p.username })),
          ]}
          canSpeak={canSpeak}
        />
        </View>


        {/* Keep the chat composer above the room controls while the speaker
            tools scroll. It may shrink with the keyboard, but stays reachable. */}
        <MenuViewport backRef={menuBack.backRef}>
          <View
            style={{
              flex: 1,
              minHeight: 160,
            }}
          >
            <TVChatPanel
              channelId={currentSpace.id}
              room={{
                table: "stage_chat_messages",
                column: "space_id",
                id: currentSpace.id,
                hostWallet: currentSpace.host_wallet_address,
              }}
              onClosePlayer={closeModal}
              transparent
              showEmojiPicker
              onMessages={feedCrowdChat}
            />
          </View>
        </MenuViewport>


        {showReactions && (
          <>
        {/* Reactions slider — fade masks on both edges hint that it scrolls,
            since a flat row of circles otherwise reads as a fixed toolbar
            that happens to clip rather than an intentionally swipeable strip. */}
        <View
          style={{
            paddingTop: 8,
          }}
        >
          <View style={{ position: "relative" }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
              decelerationRate="fast"
              snapToInterval={STAGE_KEY + 8}
            >
              {STAGE_REACTIONS.map(emoji => (
                <TouchableOpacity
                  key={emoji}
                  onPress={() => sendReaction(emoji)}
                  hitSlop={4}
                  style={{
                    width: STAGE_KEY,
                    height: STAGE_KEY,
                    borderRadius: STAGE_KEY_RADIUS,
                    backgroundColor: "rgba(255,255,255,0.07)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                  activeOpacity={0.6}
                >
                  <Text style={{ fontSize: 20 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <LinearGradient
              colors={["#000", "transparent"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 20 }}
              pointerEvents="none"
            />
            <LinearGradient
              colors={["transparent", "#000"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 20 }}
              pointerEvents="none"
            />
          </View>
        </View>
          </>
        )}

        {/* The hand key alone never said it worked: people raised and lowered
            it a dozen times. This stays for as long as the hand is up. */}
        {isListenerRole && hasRaisedHand && (
          <View
            accessibilityLiveRegion="polite"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              marginHorizontal: 16,
              marginTop: 10,
              paddingLeft: 12,
              paddingRight: 6,
              minHeight: 48,
              borderRadius: STAGE_KEY_RADIUS,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.35)",
            }}
          >
            <Icon name="Hand" size={18} color="#FFFFFF" />
            <Text style={{ flex: 1, color: "#FFFFFF", fontSize: 13, lineHeight: 18, paddingVertical: 6 }}>
              {t("stages.handUpNote")}
            </Text>
            <TouchableOpacity
              onPress={lowerHand}
              hitSlop={6}
              accessibilityRole="button"
              style={{ minHeight: 36, justifyContent: "center", paddingHorizontal: 8 }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "700" }}>{t("stages.lowerHand")}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Controls. Wraps so a long guest sign-in label drops above Leave
            instead of pushing both buttons off the screen edges. */}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "flex-start",
            paddingHorizontal: 16,
            paddingBottom: 16,
            paddingTop: 10,
            gap: 10,
          }}
        >
          {canSpeak && (
            <TouchableOpacity
              onPress={toggleMute}
              accessibilityRole="button"
              accessibilityLabel={isMuted ? t("live.unmuteMic") : t("live.muteMic")}
              style={{
                width: STAGE_KEY,
                height: STAGE_KEY,
                borderRadius: STAGE_KEY_RADIUS,
                // Both states were the same key with a different glyph, so
                // nothing at a glance said whether the room could hear you.
                // Muted is now red, as on web; live keeps the theme's control
                // material. Any grey here is repainted with that material
                // (libs/jsx/controls.js), so the difference has to be a colour.
                backgroundColor: isMuted ? "rgba(239,68,68,0.85)" : "rgba(255,255,255,0.15)",
                borderWidth: 1,
                borderColor: isMuted ? "rgba(239,68,68,0.95)" : "rgba(255,255,255,0.35)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name={isMuted ? "MicOff" : "Mic"} size={20} color="#F4F4F5" />
            </TouchableOpacity>
          )}

          {isGuest && (
            <TouchableOpacity
              onPress={() => requireAuth(() => { void joinSpace(currentSpace.id); })}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 20,
                minHeight: STAGE_KEY,
                flexShrink: 1,
                borderRadius: STAGE_KEY_RADIUS,
                backgroundColor: "rgba(255,255,255,0.08)",
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.12)",
              }}
            >
              <Icon name="LogIn" size={18} color="rgba(255,255,255,0.85)" />
              <Text
                numberOfLines={2}
                style={{ color: "rgba(255,255,255,0.85)", fontWeight: "600", fontSize: 14, flexShrink: 1, textAlign: "center" }}
              >
                {/* A signed-in person can land here too (the seat write failed
                    and they are only listening); "Sign in" told them nothing. */}
                {myWallet ? stageRoomLabel(t, "join") : t("stages.signInToJoin")}
              </Text>
            </TouchableOpacity>
          )}

          {isListenerRole && (
            <TouchableOpacity
              onPress={hasRaisedHand ? lowerHand : raiseHand}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityState={{ selected: hasRaisedHand }}
              accessibilityLabel={hasRaisedHand ? t("stages.lowerHand") : t("stages.raiseHand")}
              style={{
                width: STAGE_KEY,
                height: STAGE_KEY,
                borderRadius: STAGE_KEY_RADIUS,
                backgroundColor: "rgba(255,255,255,0.08)",
                borderWidth: hasRaisedHand ? 0 : 1,
                borderColor: "rgba(255,255,255,0.12)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {/* Solid while the hand is up. On a view inside the key: a grey
                  fill on the key itself is repainted with the theme's control
                  material, so raised and lowered looked the same. */}
              {hasRaisedHand && (
                <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: STAGE_KEY_RADIUS, backgroundColor: "hsla(0,0%,96%,1)" }} />
              )}
              <View>
                <Icon name="Hand" size={20} color={hasRaisedHand ? "hsla(0,0%,4%,1)" : "rgba(255,255,255,0.7)"} />
              </View>
            </TouchableOpacity>
          )}

          {/* Tip the host, the same tip a live stream has. Anyone in the room
              but the host; a signed-out viewer is asked to sign in first. */}
          {!isHostRole && !!currentSpace.host_wallet_address && !sameWallet(currentSpace.host_wallet_address, myWallet) && (
            <TouchableOpacity
              onPress={() => requireAuth(() => setTipOpen(true))}
              accessibilityLabel={t("tip.toCreator", { name: currentSpace.host_username || t("stages.roleHost") })}
              style={{
                width: STAGE_KEY,
                height: STAGE_KEY,
                borderRadius: STAGE_KEY_RADIUS,
                backgroundColor: "rgba(255,255,255,0.08)",
                borderWidth: 1,
                borderColor: "rgba(255,255,255,0.12)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="Gem" size={20} color="rgba(255,255,255,0.7)" />
            </TouchableOpacity>
          )}

          {/* Reactions: the heart opens the emoji strip above the bar. */}
          <TouchableOpacity
            onPress={() => setShowReactions(v => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showReactions }}
            accessibilityLabel={t("communities.react")}
            style={{
              width: STAGE_KEY,
              height: STAGE_KEY,
              borderRadius: STAGE_KEY_RADIUS,
              backgroundColor: showReactions ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.08)",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.12)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="Heart" size={20} color="rgba(255,255,255,0.85)" />
          </TouchableOpacity>

          <View style={{ flex: 1, minWidth: 8 }} />

          <TouchableOpacity
            onPress={
              isHostRole
                ? () => confirmEndStage(t, spaceTitle, endSpace)
                : isSpeakerRole
                  ? () => confirmLeaveAsSpeaker(t, () => { void leaveSpace(); })
                  : leaveSpace
            }
            accessibilityRole="button"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 18,
              height: STAGE_KEY,
              borderRadius: STAGE_KEY_RADIUS,
              backgroundColor: "rgba(255,90,90,0.12)",
              borderWidth: 1,
              borderColor: "rgba(255,90,90,0.28)",
            }}
          >
            <Icon name={isHostRole ? "X" : "LogOut"} size={17} color="#FF8A8A" />
            <Text style={{ color: "#FF8A8A", fontWeight: "700", fontSize: 14 }}>
              {isHostRole ? t("stages.endStage") : t("stages.leaveStage")}
            </Text>
          </TouchableOpacity>
        </View>

          <KeyboardSpace />
        </KeyboardAvoidingView>
      </View>
      <StageGifts key={currentSpace.id} stageId={currentSpace.id} host={currentSpace.host_wallet_address} />
      <WhenOpened open={tipOpen}>
        {() => (
          <GlassTipSheet
            visible={tipOpen}
            onClose={() => setTipOpen(false)}
            toAddress={currentSpace.host_wallet_address || ""}
            recipientName={currentSpace.host_username || undefined}
            tipContext="user"
            stageId={currentSpace.id}
            // The gift plays over the stage: the sheet makes way for it.
            onSuccess={() => setTipOpen(false)}
          />
        )}
      </WhenOpened>
      <StageDubBillSheet />
      {dmStageId === currentSpace.id && (
          <ShareToDmSheet visible url={ShareLinks.stage(currentSpace)} postTitle={spaceTitle}
            onClose={() => setDmStageId(null)} />
      )}
    </DarkPageModal>
  );
};

export default LiveStageModal;
