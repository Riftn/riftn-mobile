import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { ActivityIndicator, I18nManager, PanResponder, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import { BarGlass, INK, OpenKey, ROW_HEIGHT, WHITE, WhiteKey, footStyles } from "./CardFoot";
import { MomentHeart } from "./MomentIcons";
import { tagWord } from "./activity";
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

const JackpotControl = lazy(() => import("../Jackpot/JackpotControl"));
const GlassTipSheet = lazy(() => import("../Tip/GlassTipSheet"));

/** What the reader is doing at the foot of an activity page. The viewer stops its clock for all of them. */
export type ActivityFocus = "typing" | "sheet" | "hold" | null;
type OnFocus = (focus: ActivityFocus) => void;

/**
 * The foot of an activity page, the same row on every kind: a glass bar with
 * the quick thing you would do there, done in place, and a white key that
 * opens the real page. Same as web.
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
    case "replay": return <ReplayControl play={play} url={show.url} onFocus={onFocus} />;
    case "mint": return <MintControl price={show.price} play={play} />;
    case "jackpot": return <Suspense fallback={<View style={styles.fill} />}><JackpotControl onPress={play.main.run} label={play.main.label} /></Suspense>;
    case "post": if (play.heart) return <PostControl play={play} tokenId={play.heart} accent={accent} onFocus={onFocus} />;
  }
  if (play.toggle?.type === "rsvp") return <EventControl play={play} eventId={play.toggle.eventId} />;
  if (play.toggle?.type === "stageReminder") return <StageReminder play={play} spaceId={play.toggle.spaceId} />;
  if (play.toggle?.type === "notifyLive") {
    return <RemindRow play={play} on={following} detail={t("stories.do.whenLive", { defaultValue: "When it goes live" })} onPress={() => { if (!following) onFollow(); }} />;
  }
  // Nothing to do in place: the key takes the whole row, with its full words.
  return <WhiteKey wide word={play.main.label} onPress={play.main.run} />;
}

/** A quick key inside the bar. */
function Key({ label, on, onPress, children }: { label: string; on?: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} hitSlop={{ left: 5, right: 5 }} style={footStyles.barKey} accessibilityRole="button" accessibilityLabel={label} accessibilityState={on == null ? undefined : { selected: on }}>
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

/** The whole bar as one button. */
function BarButton({ label, icon, on, disabled, onPress }: { label: string; icon?: string; on?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [footStyles.bar, on && footStyles.barOn, pressed && footStyles.pressed, disabled && footStyles.off]}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled: !!disabled }}>
      <BarGlass />
      {icon ? <Icon name={icon as never} size={20} color={WHITE} /> : null}
      <Text style={footStyles.barText} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** One line to say something, with a send key while it is in use. */
function SayField({ placeholder, label = placeholder, accent, onTyping, onSend, open, children }: {
  placeholder: string;
  label?: string;
  accent: string;
  onTyping: (typing: boolean) => void;
  /** False when the words did not go out; they stay in the field then. */
  onSend: (text: string) => Promise<boolean>;
  /** The key beside the bar; it makes room for the send key while the bar is in use. */
  open: React.ReactNode;
  /** Quick keys inside the bar. */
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
  const using = focused || sending || !!text;
  if (!user) {
    return (
      <>
        <View style={footStyles.bar}>
          <BarGlass />
          <Pressable onPress={() => requireAuth(() => {})} style={styles.say} accessibilityRole="button" accessibilityLabel={label}>
            <Text style={styles.placeholder} numberOfLines={1}>{placeholder}</Text>
          </Pressable>
          {children}
        </View>
        {open}
      </>
    );
  }
  return (
    <>
      <View style={[footStyles.bar, focused && footStyles.barOn]}>
        <BarGlass />
        <TextInput
          ref={input}
          value={text}
          editable={!sending}
          onChangeText={setText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          accessibilityLabel={label}
          placeholderTextColor="rgba(255,255,255,0.8)"
          style={styles.input}
          keyboardAppearance="dark"
          returnKeyType="send"
          submitBehavior="submit"
          onSubmitEditing={() => void send()}
          maxLength={500}
        />
        {using ? null : children}
      </View>
      {using ? (
        <Pressable onPress={() => void send()} disabled={sending || !text.trim()} style={[styles.send, !sending && !text.trim() && styles.off]}
          accessibilityRole="button" accessibilityLabel={t("stories.do.send", { defaultValue: "Send" })} accessibilityState={{ disabled: sending || !text.trim(), busy: sending }}>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.round, { backgroundColor: accent }]} />
          <View pointerEvents="none">{sending ? <ActivityIndicator color={INK} /> : <Icon name="Send" size={20} color={INK} />}</View>
        </Pressable>
      ) : open}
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
      <SayField accent={accent} placeholder={t("stories.do.say", { defaultValue: "Say something" })}
        label={t("stories.do.sayTo", { name, defaultValue: "Say something to {{name}}" })} open={<OpenKey play={play} />}
        onTyping={typing => { if (typing) setInRoom(true); onFocus(typing ? "typing" : null); }} onSend={say}>
        {own ? null : (
          <Key label={t("stories.do.gift", { defaultValue: "Send a gift" })} onPress={() => requireAuth(() => { setTipUsed(true); setTipping(true); onFocus("sheet"); })}>
            <Icon name="Gift" size={22} color={WHITE} />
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
      <BarButton icon={up ? "Check" : "Hand"} on={up} disabled={asking} onPress={press}
        label={speaking ? t("stories.do.onStage", { defaultValue: "You're on stage" })
          : up ? t("stories.do.handUp", { defaultValue: "Hand is up" })
          : t("stories.do.askToSpeak", { defaultValue: "Ask to speak" })} />
      <OpenKey play={play} />
    </>
  );
}

const MAX_SEATS = 6;

/** The seats of the lobby; Join takes the next free one. */
function LobbyControl({ show, play, face }: { show: Extract<ActivityShow, { type: "lobby" }>; play: ActivityPlay; face: string | null }) {
  const { t } = useTranslation();
  const seats = Math.min(MAX_SEATS, Math.max(1, show.max));
  const taken = Math.min(seats, show.players);
  const full = show.players >= show.max;
  return (
    <>
      <View style={[footStyles.bar, !full && styles.seats]} accessible accessibilityLabel={t("stories.do.seats", { n: show.players, max: show.max, defaultValue: "{{n}} of {{max}}" })}>
        <BarGlass />
        {full ? <Text style={footStyles.barText} numberOfLines={1}>{t("stories.do.lobbyFull", { defaultValue: "Lobby full" })}</Text> : Array.from({ length: seats }, (_, i) => (
          <View key={i} style={[styles.seat, i < taken && styles.seatTaken]}>
            {i === 0 && taken > 0 && face ? <Image source={{ uri: face }} style={StyleSheet.absoluteFill} contentFit="cover" />
              : i < taken ? <Icon name="User" size={18} color={WHITE} /> : null}
          </View>
        ))}
      </View>
      <OpenKey play={play} disabled={full} onPress={show.seat} />
    </>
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
function ReplayControl({ play, url, onFocus }: { play: ActivityPlay; url: string; onFocus: OnFocus }) {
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
    <>
      <View style={footStyles.bar}>
        <BarGlass />
        <Text style={styles.scrubTime}>{clock(at)}</Text>
        <View {...pan.panHandlers} onLayout={e => setWidth(e.nativeEvent.layout.width)} style={styles.track} testID="activity-replay-track"
          accessible accessibilityRole="adjustable" accessibilityLabel={t("stories.do.slideMoment", { defaultValue: "Slide to any moment" })}
          accessibilityValue={{ text: clock(at) }} accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={e => step(e.nativeEvent.actionName === "increment" ? 15 : -15)}>
          <View pointerEvents="none" style={styles.rail}><View style={[styles.railDone, { width: `${part * 100}%` }]} /></View>
          <View pointerEvents="none" style={[styles.playhead, { start: Math.max(0, part * (width - DOT)) }]} />
        </View>
        {pos.of ? <Text style={styles.scrubTime}>{clock(pos.of)}</Text> : null}
      </View>
      <OpenKey play={play} />
    </>
  );
}

/** The price beside Collect; the page that opens asks before anything is paid. */
function MintControl({ price, play }: { price?: string | null; play: ActivityPlay }) {
  const { t } = useTranslation();
  return (
    <>
      {price || !play.second ? (
        <View style={footStyles.bar}>
          <BarGlass />
          <Text style={footStyles.barText} numberOfLines={1}>{price ?? tagWord("mint", t)}</Text>
        </View>
      ) : <BarButton label={play.second.label} onPress={play.second.run} />}
      <OpenKey play={play} />
    </>
  );
}

type Answer = "going" | "maybe" | "no";

function EventControl({ play, eventId }: { play: ActivityPlay; eventId: string }) {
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
    <>
      <View style={[footStyles.bar, styles.answer]}>
        <BarGlass />
        {options.map(([key, label]) => {
          const on = answer === key;
          return (
            <Pressable key={key} onPress={() => pick(key)} style={styles.option} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }}>
              <View style={[styles.optionInner, on && styles.optionOn]}>
                <Text style={[styles.optionText, on && styles.optionTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <OpenKey play={play} />
    </>
  );
}

function RemindRow({ play, on, busy, detail, onPress }: { play: ActivityPlay; on: boolean; busy?: boolean; detail: string; onPress: () => void }) {
  const { t } = useTranslation();
  const label = t("stories.play.remindMe", { defaultValue: "Remind me" });
  return (
    <>
      <Pressable onPress={onPress} disabled={busy} style={({ pressed }) => [footStyles.bar, pressed && footStyles.pressed]}
        accessibilityRole="switch" accessibilityLabel={`${label}, ${detail}`} accessibilityState={{ checked: on, disabled: !!busy }}>
        <BarGlass />
        <Icon name="Bell" size={20} color={WHITE} />
        <Text style={[footStyles.barText, styles.fill]} numberOfLines={1}>{label}</Text>
        <View style={[styles.switch, on && { backgroundColor: WHITE }]}>
          <View style={[styles.knob, on ? { start: 21, backgroundColor: INK } : null]} />
        </View>
      </Pressable>
      <OpenKey play={play} />
    </>
  );
}

function StageReminder({ play, spaceId }: { play: ActivityPlay; spaceId: string }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const { hasReminder, toggleReminder, isToggling } = useStageReminder(spaceId);
  return <RemindRow play={play} on={hasReminder} busy={isToggling} detail={t("stories.do.beforeStart", { defaultValue: "10 minutes before it starts" })} onPress={() => requireAuth(toggleReminder)} />;
}

function PostControl({ play, tokenId, accent, onFocus }: { play: ActivityPlay; tokenId: string; accent: string; onFocus: OnFocus }) {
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
    <SayField accent={accent} placeholder={t("stories.do.comment", { defaultValue: "Add a comment" })} open={<OpenKey play={play} />} onTyping={typing => onFocus(typing ? "typing" : null)} onSend={say}>
      <HeartKey tokenId={tokenId} />
    </SayField>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  say: { flex: 1, minWidth: 0, alignSelf: "stretch", justifyContent: "center" },
  placeholder: { color: "rgba(255,255,255,0.8)", fontSize: 15 },
  input: { position: "relative", flex: 1, minWidth: 0, alignSelf: "stretch", height: "100%", color: WHITE, fontSize: 15, paddingTop: 0, paddingBottom: 0, paddingHorizontal: 0, textAlignVertical: "center", includeFontPadding: false },
  send: { width: ROW_HEIGHT, height: ROW_HEIGHT, alignItems: "center", justifyContent: "center" },
  round: { borderRadius: 12 },
  off: { opacity: 0.45 },
  seats: { justifyContent: "space-between", gap: 6 },
  seat: { flexShrink: 1, width: 30, aspectRatio: 1, borderRadius: 6, overflow: "hidden", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.45)" },
  seatTaken: { borderWidth: 0, backgroundColor: "rgba(255,255,255,0.22)" },
  track: { flex: 1, height: 46, justifyContent: "center" },
  rail: { height: 3, borderRadius: 1.5, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.36)" },
  railDone: { height: "100%", backgroundColor: WHITE },
  playhead: { position: "absolute", top: (46 - DOT) / 2, width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: WHITE },
  scrubTime: { color: WHITE, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  answer: { paddingHorizontal: 3, gap: 2 },
  option: { flex: 1, alignSelf: "stretch", paddingVertical: 3 },
  optionInner: { flex: 1, borderRadius: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" },
  optionOn: { backgroundColor: "rgba(255,255,255,0.26)" },
  optionText: { color: WHITE, fontSize: 14, fontWeight: "600" },
  optionTextOn: { fontWeight: "700" },
  switch: { width: 44, height: 26, borderRadius: 13, backgroundColor: "rgba(255,255,255,0.28)" },
  knob: { position: "absolute", top: 3, start: 3, width: 20, height: 20, borderRadius: 10, backgroundColor: WHITE },
});
