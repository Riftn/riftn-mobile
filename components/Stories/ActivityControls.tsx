import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, I18nManager, PanResponder, Pressable, Share, StyleSheet, Text, TextInput, View, Platform } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import { ChromeFill, CHROME_HAIRLINE } from "../common/ViewerChrome";
import { MomentHeart, MomentShare } from "./MomentIcons";
import type { ActivityPlay, ActivityShow } from "./activity-play";
import type { StoryAuthor } from "../../services/stories.service";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { useStages } from "../../context/StageContext";
import { useStageReminder } from "../../hooks/useStageReminder";
import { useLiveChat } from "../../hooks/useLiveChat";
import { getMyRsvps, toggleRsvp } from "../../services/events.service";
import { postComment, voteOnNFT } from "../../services/nft.service";
import type { LiveChatMessageData, SendMessagePayload } from "../../services/livechat.service";
import { sharedLivePlayer } from "../../libs/sharedLivePlayer";
import { personName } from "../../libs/person-name";
import { playSentGift } from "../../libs/sent-gifts";
import { toastError, toastSuccess } from "../../libs/toast";
import { WEBSITE_LINK } from "../../config/links";

const JackpotControl = lazy(() => import("../Jackpot/JackpotControl"));
const GlassTipSheet = lazy(() => import("../Tip/GlassTipSheet"));

// hsla, not hex: System Light flips neutral hex colours.
const INK = "hsla(240,8%,7%,1)";
const WHITE = "hsla(0,0%,100%,1)";

/** What the reader is doing at the foot of an activity page. The viewer stops its clock for all of them. */
export type ActivityFocus = "typing" | "sheet" | "hold" | null;
type OnFocus = (focus: ActivityFocus) => void;

/**
 * The foot of an activity page: each kind gets the thing you would do there,
 * done in place. The picture above it opens the full page.
 */
export function ActivityControls({ play, author, face, own, accent, following, onFollow, onFocus }: {
  play: ActivityPlay;
  author: StoryAuthor;
  face: string | null;
  own: boolean;
  accent: string;
  following: boolean;
  onFollow: () => void;
  onFocus: OnFocus;
}) {
  const { t } = useTranslation();
  const show = play.show;
  if (play.live?.tokenId && play.kind === "stream") return <LiveControl play={play} streamId={play.live.streamId} tokenId={play.live.tokenId} author={author} own={own} accent={accent} onFocus={onFocus} />;
  switch (show?.type) {
    case "stage": return <StageControl spaceId={show.spaceId} play={play} onFocus={onFocus} />;
    case "lobby": return <LobbyControl show={show} play={play} face={face} />;
    case "replay": return <ReplayControl url={show.url} onFocus={onFocus} />;
    case "mint": return <MintControl price={show.price} onDone={play.main.run} onFocus={onFocus} />;
    case "jackpot": return <><Suspense fallback={<View style={styles.fill} />}><JackpotControl onPress={play.main.run} fallback={play.main.label} /></Suspense>{play.share ? <ShareKey path={play.share} /> : null}</>;
    case "post": if (play.heart) return <PostControl tokenId={play.heart} share={play.share} accent={accent} onFocus={onFocus} />;
  }
  if (play.toggle?.type === "rsvp") return <EventControl eventId={play.toggle.eventId} />;
  if (play.toggle?.type === "stageReminder") return <StageReminder spaceId={play.toggle.spaceId} />;
  if (play.toggle?.type === "notifyLive") {
    return <RemindRow on={following} detail={t("stories.do.whenLive", { defaultValue: "When it goes live" })} onPress={() => { if (!following) onFollow(); }} />;
  }
  return (
    <>
      <FieldButton label={play.main.label} onPress={play.main.run} trailing="ArrowRight" />
      {play.heart ? <HeartKey tokenId={play.heart} /> : null}
      {play.share ? <ShareKey path={play.share} /> : null}
    </>
  );
}

function Key({ label, on, onPress, children }: { label: string; on?: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={styles.key} accessibilityRole="button" accessibilityLabel={label} accessibilityState={on == null ? undefined : { selected: on }}>
      <ChromeFill glass radius={12} />
      {children}
    </Pressable>
  );
}

/** Likes the post behind the page. */
function HeartKey({ tokenId }: { tokenId: string }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const [on, setOn] = useState(false);
  const press = () => requireAuth(() => {
    const next = !on;
    setOn(next);
    voteOnNFT({ streamTokenId: tokenId, vote: true }).then(r => { if (r?.error) setOn(!next); }).catch(() => setOn(!next));
  });
  return <Key label={t("stories.like", { defaultValue: "Like" })} on={on} onPress={press}><MomentHeart size={22} filled={on} /></Key>;
}

function ShareKey({ path }: { path: string }) {
  const { t } = useTranslation();
  const url = WEBSITE_LINK + path;
  return (
    <Key label={t("stories.share", { defaultValue: "Share" })} onPress={() => { void Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(() => {}); }}>
      <MomentShare size={22} />
    </Key>
  );
}

function FieldButton({ label, icon, trailing, on, disabled, quiet, onPress }: { label: string; icon?: string; trailing?: string; on?: boolean; disabled?: boolean; quiet?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.field, on && styles.fieldOn, (pressed || disabled) && styles.pressed]}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled: !!disabled }}>
      <ChromeFill glass radius={12} />
      {icon ? <Icon name={icon as never} size={20} color="#fff" /> : null}
      <Text style={quiet ? styles.placeholder : styles.fieldText} numberOfLines={1}>{label}</Text>
      {trailing ? <Icon name={trailing as never} size={18} color="#fff" /> : null}
    </Pressable>
  );
}

/** One line to say something, with a send key while it is in use. */
function SayField({ placeholder, accent, onTyping, onSend, children }: {
  placeholder: string;
  accent: string;
  onTyping: (typing: boolean) => void;
  /** False when the words did not go out; they stay in the field then. */
  onSend: (text: string) => Promise<boolean>;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const user = useUser();
  const { requireAuth } = useAuthActions();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const input = useRef<TextInput>(null);
  const busy = useRef(false);
  const typing = useRef(onTyping);
  typing.current = onTyping;
  useEffect(() => { typing.current(focused || sending); }, [focused, sending]);
  const send = async () => {
    const words = text.trim();
    if (!words || busy.current) return;
    busy.current = true;
    setSending(true);
    const sent = await onSend(words).catch(() => false);
    busy.current = false;
    setSending(false);
    if (!sent) return;
    setText("");
    input.current?.blur();
  };
  if (!user) return <><FieldButton quiet label={placeholder} onPress={() => requireAuth(() => {})} />{children}</>;
  return (
    <>
      <View style={[styles.field, focused && styles.fieldOn]}>
        <ChromeFill glass radius={12} />
        <TextInput
          ref={input}
          value={text}
          editable={!sending}
          onChangeText={setText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          accessibilityLabel={placeholder}
          placeholderTextColor="rgba(255,255,255,0.7)"
          style={styles.input}
          keyboardAppearance="dark"
          returnKeyType="send"
          submitBehavior="submit"
          onSubmitEditing={() => void send()}
          maxLength={500}
        />
      </View>
      {focused || sending || text ? (
        <Pressable onPress={() => void send()} disabled={sending || !text.trim()} style={[styles.key, !sending && !text.trim() && styles.off]}
          accessibilityRole="button" accessibilityLabel={t("stories.do.send", { defaultValue: "Send" })} accessibilityState={{ disabled: sending || !text.trim(), busy: sending }}>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.round, { backgroundColor: accent }]} />
          <View pointerEvents="none">{sending ? <ActivityIndicator color={INK} /> : <Icon name="Send" size={20} color={INK} />}</View>
        </Pressable>
      ) : children}
    </>
  );
}

type SendLine = (payload: SendMessagePayload) => Promise<boolean>;

/** In the live's chat room, from the first tap on the field. */
function ChatRoom({ tokenId, line }: { tokenId: number; line: React.MutableRefObject<SendLine | null> }) {
  const { sendMessage } = useLiveChat(`stream:${tokenId}`, { requireRoom: true });
  useEffect(() => {
    line.current = sendMessage;
    return () => { line.current = null; };
  }, [sendMessage, line]);
  return null;
}

function LiveControl({ play, streamId, tokenId, author, own, accent, onFocus }: { play: ActivityPlay; streamId: string; tokenId: number; author: StoryAuthor; own: boolean; accent: string; onFocus: OnFocus }) {
  const { t } = useTranslation();
  const user = useUser();
  const { requireAuth } = useAuthActions();
  const queryClient = useQueryClient();
  const [inRoom, setInRoom] = useState(false);
  const [tipping, setTipping] = useState(false);
  const [tipUsed, setTipUsed] = useState(false);
  const line = useRef<SendLine | null>(null);
  const name = personName(author);
  const say = async (content: string) => {
    if (!(await line.current?.({ content, messageType: "text" }))) return false;
    // Straight into the lines floating over the picture; the next read replaces it.
    queryClient.setQueryData<LiveChatMessageData[]>(["story-live-chat", streamId], rows => [{
      _id: "mine-" + Date.now(), roomId: `stream:${tokenId}`, content, messageType: "text", senderAddress: user?.walletAddress || user?.address || "",
      sender: { username: user?.username, displayName: user?.displayName, avatarUrl: user?.avatarImageUrl },
    } as unknown as LiveChatMessageData, ...(rows ?? [])]);
    return true;
  };
  return (
    <>
      {inRoom ? <ChatRoom tokenId={tokenId} line={line} /> : null}
      <SayField accent={accent} placeholder={t("stories.do.sayTo", { name, defaultValue: "Say something to {{name}}" })}
        onTyping={typing => { if (typing) setInRoom(true); onFocus(typing ? "typing" : null); }} onSend={say}>
        {own ? null : (
          <Key label={t("stories.do.gift", { defaultValue: "Send a gift" })} onPress={() => requireAuth(() => { setTipUsed(true); setTipping(true); onFocus("sheet"); })}>
            <Icon name="Gift" size={22} color="#fff" />
          </Key>
        )}
        {play.heart ? <HeartKey tokenId={play.heart} /> : null}
      </SayField>
      {tipUsed ? (
        <Suspense fallback={null}>
          <GlassTipSheet visible={tipping} onClose={() => { setTipping(false); onFocus(null); }} toAddress={author.address}
            tokenId={play.heart ? Number(play.heart) : undefined} recipientName={name} tipContext={play.heart ? "content" : "user"} giftTiers giftOnStage
            onSuccess={(amount, _txHash, paid) => playSentGift({ amount: paid?.giftAmount ?? amount, message: paid?.message })} />
        </Suspense>
      ) : null}
    </>
  );
}

/** Joins the stage in place, then puts the hand up. */
function StageControl({ spaceId, play, onFocus }: { spaceId: string; play: ActivityPlay; onFocus: OnFocus }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const { currentSpace, myRole, hasRaisedHand, joinSpace, raiseHand, lowerHand } = useStages();
  const [asking, setAsking] = useState(false);
  const here = currentSpace?.id === spaceId;
  const speaking = here && !!myRole && myRole !== "listener";
  const up = here && hasRaisedHand;
  useEffect(() => {
    if (!asking || !here || !myRole) return;
    setAsking(false);
    if (myRole === "listener") void raiseHand();
  }, [asking, here, myRole, raiseHand]);
  // The page waits with whoever joined from it.
  const focus = useRef(onFocus);
  focus.current = onFocus;
  useEffect(() => { focus.current(asking || here ? "hold" : null); }, [asking, here]);
  const press = () => requireAuth(() => {
    if (speaking) return play.main.run();
    if (up) return void lowerHand();
    setAsking(true);
    if (!here) void joinSpace(spaceId).then(joined => { if (!joined) setAsking(false); }).catch(() => setAsking(false));
  });
  return (
    <>
      <FieldButton icon={up ? "Check" : "Hand"} on={up} disabled={asking} onPress={press}
        label={speaking ? t("stories.do.onStage", { defaultValue: "You're on stage" })
          : up ? t("stories.do.handUp", { defaultValue: "Hand is up" })
          : t("stories.do.askToSpeak", { defaultValue: "Ask to speak" })} />
      {play.share ? <ShareKey path={play.share} /> : null}
    </>
  );
}

const MAX_SEATS = 8;

/** The seats of the lobby: the next free one is yours. */
function LobbyControl({ show, play, face }: { show: Extract<ActivityShow, { type: "lobby" }>; play: ActivityPlay; face: string | null }) {
  const { t } = useTranslation();
  const seats = Math.min(MAX_SEATS, Math.max(1, show.max));
  const taken = Math.min(seats, show.players);
  const full = show.players >= show.max;
  const label = full ? t("stories.do.lobbyFull", { defaultValue: "Lobby full" }) : show.enter ?? t("stories.do.takeSeat", { defaultValue: "Take a seat" });
  return (
    <Pressable onPress={show.seat ?? play.main.run} disabled={full} style={({ pressed }) => [styles.column, pressed && styles.pressed]}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: full }}>
      <View style={styles.line}>
        <Text style={styles.lineTitle}>{label}</Text>
        <Text style={styles.lineText}>{t("stories.do.seats", { n: show.players, max: show.max, defaultValue: "{{n}} of {{max}}" })}</Text>
      </View>
      <View style={styles.seats}>
        {Array.from({ length: seats }, (_, i) => (
          <View key={i} style={[styles.seat, i < taken ? styles.seatTaken : i === taken ? styles.seatNext : null]}>
            {i === 0 && taken > 0 && face ? <Image source={{ uri: face }} style={StyleSheet.absoluteFill} contentFit="cover" />
              : i < taken ? <Icon name="User" size={20} color="#fff" />
              : i === taken ? <Icon name="Plus" size={20} color={INK} /> : null}
          </View>
        ))}
      </View>
    </Pressable>
  );
}

const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const rest = `${String(s % 60).padStart(2, "0")}`;
  return h ? `${h}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${rest}` : `${Math.floor(s / 60)}:${rest}`;
};

const DOT = 12;

/** The replay's own timeline: slide to any moment of it. */
function ReplayControl({ url, onFocus }: { url: string; onFocus: OnFocus }) {
  const { t } = useTranslation();
  const [pos, setPos] = useState({ at: 0, of: 0 });
  const [drag, setDrag] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const now = useRef({ width, of: 0, from: 0, to: 0, moved: false, onFocus });
  now.current.width = width;
  now.current.of = pos.of;
  now.current.onFocus = onFocus;
  useEffect(() => {
    // The page's preview owns the player; this only reads and moves it.
    const id = setInterval(() => {
      const player = sharedLivePlayer(url);
      if (!player) return;
      try {
        const of = Number.isFinite(player.duration) ? player.duration : 0;
        const at = player.currentTime;
        setPos(p => (Math.floor(p.at) === Math.floor(at) && p.of === of ? p : { at, of }));
        // Watched to the end: the page may move on again.
        if (now.current.moved && of > 0 && at >= of - 0.5) { now.current.moved = false; now.current.onFocus(null); }
      } catch { /* released with its view */ }
    }, 250);
    return () => clearInterval(id);
  }, [url]);
  const seek = useRef((to: number) => {
    const player = sharedLivePlayer(url);
    try {
      if (player) { player.currentTime = to; player.play(); }
    } catch { /* released with its view */ }
    setPos(p => ({ ...p, at: to }));
  }).current;
  const [pan] = useState(() => {
    const place = (x: number) => {
      const s = now.current;
      const rel = Math.min(1, Math.max(0, x / Math.max(1, s.width)));
      s.to = (I18nManager.isRTL ? 1 - rel : rel) * s.of;
      setDrag(s.to);
    };
    const done = () => { setDrag(null); seek(now.current.to); };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => now.current.of > 0,
      onMoveShouldSetPanResponder: () => now.current.of > 0,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => {
        // Whoever picks a moment is watching: the page stays until it ends.
        now.current.moved = true;
        now.current.onFocus("hold");
        now.current.from = e.nativeEvent.locationX;
        place(now.current.from);
      },
      onPanResponderMove: (_e, g) => place(now.current.from + g.dx),
      onPanResponderRelease: done,
      onPanResponderTerminate: done,
    });
  });
  const at = drag ?? pos.at;
  const part = pos.of ? Math.min(1, at / pos.of) : 0;
  const step = (by: number) => { now.current.moved = true; onFocus("hold"); seek(Math.min(pos.of, Math.max(0, pos.at + by))); };
  return (
    <View style={styles.scrub}>
      <View {...pan.panHandlers} onLayout={e => setWidth(e.nativeEvent.layout.width)} style={styles.track} testID="activity-replay-track"
        accessible accessibilityRole="adjustable" accessibilityLabel={t("stories.do.slideMoment", { defaultValue: "Slide to any moment" })}
        accessibilityValue={{ text: clock(at) }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={e => step(e.nativeEvent.actionName === "increment" ? 15 : -15)}>
        <View pointerEvents="none" style={styles.rail}><View style={[styles.railDone, { width: `${part * 100}%` }]} /></View>
        <View pointerEvents="none" style={[styles.playhead, { start: Math.max(0, part * (width - DOT)) }]} />
      </View>
      <View style={[styles.line, styles.scrubTimes]} pointerEvents="none">
        <Text style={styles.scrubTime}>{clock(at)}</Text>
        <Text style={styles.scrubTime}>{pos.of ? clock(pos.of) : ""}</Text>
      </View>
    </View>
  );
}

const DONE_AT = 0.86;
const GRIP = 50;

/** Slide across to collect; the page that opens asks before anything is paid. */
function MintControl({ price, onDone, onFocus }: { price?: string | null; onDone: () => void; onFocus: OnFocus }) {
  const { t } = useTranslation();
  const slide = t("stories.do.slideCollect", { defaultValue: "Slide to collect" });
  const label = price ? `${slide} · ${price}` : slide;
  const x = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  const now = useRef({ room: 1, onDone, onFocus });
  now.current = { room: Math.max(1, width - GRIP), onDone, onFocus };
  const [reader, setReader] = useState(false);
  useEffect(() => { AccessibilityInfo.isScreenReaderEnabled().then(setReader).catch(() => {}); }, []);
  const [pan] = useState(() => {
    const reach = (dx: number) => Math.min(now.current.room, Math.max(0, I18nManager.isRTL ? -dx : dx));
    const back = () => Animated.timing(x, { toValue: 0, duration: 220, useNativeDriver: false }).start();
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => now.current.onFocus("hold"),
      onPanResponderMove: (_e, g) => x.setValue(reach(g.dx)),
      onPanResponderRelease: (_e, g) => {
        back();
        now.current.onFocus(null);
        if (reach(g.dx) >= now.current.room * DONE_AT) now.current.onDone();
      },
      onPanResponderTerminate: () => { back(); now.current.onFocus(null); },
    });
  });
  if (reader) return <FieldButton label={label} onPress={onDone} />;
  return (
    <View style={styles.slide} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <ChromeFill glass radius={12} />
      <Animated.View pointerEvents="none" style={[styles.slideFill, { width: Animated.add(x, new Animated.Value(12)), opacity: x.interpolate({ inputRange: [0, 12], outputRange: [0, 1], extrapolate: "clamp" }) }]} />
      <Text style={styles.slideText} numberOfLines={1} pointerEvents="none">{label}</Text>
      <Animated.View {...pan.panHandlers} testID="activity-slide-grip" style={[styles.grip, { start: Animated.add(x, new Animated.Value(3)) }]}>
        <Icon name="ChevronRight" size={22} color={INK} />
      </Animated.View>
    </View>
  );
}

type Answer = "going" | "maybe" | "no";

function EventControl({ eventId }: { eventId: string }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const user = useUser();
  const wallet = (user?.walletAddress || user?.address || "").toLowerCase();
  const queryClient = useQueryClient();
  const mine = useQuery({ queryKey: ["my-rsvps", wallet], queryFn: () => getMyRsvps(wallet), enabled: !!wallet, staleTime: 60_000 });
  const [picked, setPicked] = useState<Answer | null>(null);
  const busy = useRef(false);
  const status = mine.data?.[eventId];
  const answer = picked ?? (status === "going" || status === "approved" ? "going" : status === "interested" ? "maybe" : null);
  const pick = (next: Answer) => requireAuth(async () => {
    if (!wallet || busy.current || next === answer) return;
    busy.current = true;
    const before = picked;
    setPicked(next);
    try {
      await toggleRsvp(eventId, next === "going" ? "going" : next === "maybe" ? "interested" : "remove", wallet);
      void queryClient.invalidateQueries({ queryKey: ["my-rsvps", wallet] });
      void queryClient.invalidateQueries({ queryKey: ["event-rsvps", eventId] });
    } catch {
      setPicked(before);
      toastError(t("events.rsvpFailed", { defaultValue: "Could not update your RSVP" }));
    } finally {
      busy.current = false;
    }
  });
  const options: [Answer, string][] = [
    ["going", t("stories.do.going", { defaultValue: "Going" })],
    ["maybe", t("stories.do.maybe", { defaultValue: "Maybe" })],
    ["no", t("stories.do.cant", { defaultValue: "Can't" })],
  ];
  return (
    <View style={styles.answer}>
      <ChromeFill glass radius={12} />
      {options.map(([key, label]) => {
        const on = answer === key;
        return (
          <Pressable key={key} onPress={() => pick(key)} style={styles.option} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }}>
            <View style={[styles.optionInner, on && styles.optionOn]}>
              {on ? <Icon name="Check" size={16} color={INK} /> : null}
              <Text style={[styles.optionText, on && { color: INK }]} numberOfLines={1}>{label}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function RemindRow({ on, busy, detail, onPress }: { on: boolean; busy?: boolean; detail: string; onPress: () => void }) {
  const { t } = useTranslation();
  const label = t("stories.play.remindMe", { defaultValue: "Remind me" });
  return (
    <Pressable onPress={onPress} disabled={busy} style={({ pressed }) => [styles.remind, pressed && styles.pressed]}
      accessibilityRole="switch" accessibilityLabel={`${label}, ${detail}`} accessibilityState={{ checked: on, disabled: !!busy }}>
      <ChromeFill glass radius={12} />
      <Icon name="Bell" size={22} color="#fff" />
      <View style={styles.remindWords}>
        <Text style={styles.remindTitle} numberOfLines={1}>{label}</Text>
        <Text style={styles.remindDetail} numberOfLines={1}>{detail}</Text>
      </View>
      <View style={[styles.switch, on && { backgroundColor: WHITE }]}>
        <View style={[styles.knob, on ? { start: 23, backgroundColor: INK } : null]} />
      </View>
    </Pressable>
  );
}

function StageReminder({ spaceId }: { spaceId: string }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const { hasReminder, toggleReminder, isToggling } = useStageReminder(spaceId);
  return <RemindRow on={hasReminder} busy={isToggling} detail={t("stories.do.beforeStart", { defaultValue: "10 minutes before it starts" })} onPress={() => requireAuth(toggleReminder)} />;
}

function PostControl({ tokenId, share, accent, onFocus }: { tokenId: string; share?: string; accent: string; onFocus: OnFocus }) {
  const { t } = useTranslation();
  const say = async (content: string) => {
    try {
      await postComment({ streamTokenId: tokenId, content });
      toastSuccess(t("stories.do.commented", { defaultValue: "Comment posted" }));
      return true;
    } catch (error) {
      toastError(error, t("stories.do.commentFailed", { defaultValue: "Your comment didn't go up. Try again." }));
      return false;
    }
  };
  return (
    <SayField accent={accent} placeholder={t("stories.do.comment", { defaultValue: "Add a comment" })} onTyping={typing => onFocus(typing ? "typing" : null)} onSend={say}>
      <HeartKey tokenId={tokenId} />
      {share ? <ShareKey path={share} /> : null}
    </SayField>
  );
}

const SHADOW = { textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 3, textShadowOffset: { width: 0, height: 0 } };

const styles = StyleSheet.create({
  fill: { flex: 1 },
  field: { flex: 1, height: 44, borderRadius: 12, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10, overflow: "hidden", borderWidth: 1, borderColor: CHROME_HAIRLINE },
  fieldOn: { borderColor: "rgba(255,255,255,0.8)" },
  fieldText: { flex: 1, color: "#fff", fontSize: 15, fontWeight: "600" },
  placeholder: { flex: 1, color: "rgba(255,255,255,0.8)", fontSize: 15 },
  input: { position: "relative", flex: 1, alignSelf: "stretch", height: "100%", color: "#fff", fontSize: 15, paddingTop: 0, paddingBottom: 0, textAlignVertical: "center", includeFontPadding: false },
  key: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  round: { borderRadius: 12 },
  pressed: { opacity: 0.85 },
  off: { opacity: 0.45 },
  column: { flex: 1, gap: 8 },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  lineTitle: { color: "#fff", fontSize: 14, lineHeight: 18, fontWeight: "700", ...SHADOW },
  lineText: { color: "rgba(255,255,255,0.84)", fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"], ...SHADOW },
  seats: { flexDirection: "row", gap: 8 },
  seat: { flex: 1, maxWidth: 48, aspectRatio: 1, borderRadius: 9, overflow: "hidden", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.4)", backgroundColor: "rgba(0,0,0,0.3)" },
  seatTaken: { borderWidth: 0, backgroundColor: "rgba(255,255,255,0.22)" },
  seatNext: { borderWidth: 0, backgroundColor: WHITE },
  scrub: { flex: 1 },
  track: { height: 44, justifyContent: "center" },
  rail: { height: 3, borderRadius: 1.5, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.36)" },
  railDone: { height: "100%", backgroundColor: WHITE },
  playhead: { position: "absolute", top: (44 - DOT) / 2, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: WHITE },
  // The thin line keeps its 44pt touch height; the times tuck up under it.
  scrubTimes: { marginTop: -12 },
  scrubTime: { color: "rgba(255,255,255,0.84)", fontSize: 11, lineHeight: 14, fontVariant: ["tabular-nums"], ...SHADOW },
  slide: { flex: 1, height: 52, borderRadius: 12, overflow: "hidden", justifyContent: "center", borderWidth: 1, borderColor: CHROME_HAIRLINE },
  slideFill: { position: "absolute", top: 0, bottom: 0, start: 0, backgroundColor: "rgba(255,209,92,0.45)" },
  slideText: { color: "#fff", fontSize: 15, fontWeight: "600", textAlign: "center", paddingStart: 56, paddingEnd: 12 },
  grip: { position: "absolute", top: 3, width: 44, height: 44, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: WHITE },
  answer: { flex: 1, height: 52, padding: 3, borderRadius: 12, overflow: "hidden", flexDirection: "row", gap: 4, borderWidth: 1, borderColor: CHROME_HAIRLINE },
  option: { flex: 1 },
  optionInner: { flex: 1, borderRadius: 9, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  optionOn: { backgroundColor: WHITE },
  optionText: { color: "#fff", fontSize: 14, fontWeight: "600" },
  remind: { flex: 1, minHeight: 56, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 12, overflow: "hidden", borderWidth: 1, borderColor: CHROME_HAIRLINE },
  remindWords: { flex: 1, gap: 2 },
  remindTitle: { color: "#fff", fontSize: 15, lineHeight: 20, fontWeight: "700" },
  remindDetail: { color: "rgba(255,255,255,0.8)", fontSize: 12, lineHeight: 16 },
  switch: { width: 48, height: 28, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.26)" },
  knob: { position: "absolute", top: 3, start: 3, width: 22, height: 22, borderRadius: 11, backgroundColor: WHITE },
});
