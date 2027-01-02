import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { ActivityIndicator, I18nManager, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import Icon from "../ui/Icon";
import { ConfirmTick } from "../ui/ConfirmTick";
import { BarGlass, INK, OpenKey, REACTIONS_HEIGHT, ROW_HEIGHT, WHITE, WhiteKey, footStyles } from "./CardFoot";
import { MomentHeart } from "./MomentIcons";
import { tagWord } from "./activity";
import type { ActivityPlay, ActivityShow } from "./activity-play";
import type { StoryAuthor } from "../../services/stories.service";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { useStages } from "../../context/StageContext";
import { useStageReminder } from "../../hooks/useStageReminder";
import { useLiveChat } from "../../hooks/useLiveChat";
import { getMyRsvps, toggleRsvp } from "../../services/events.service";
import { getPostReactions, postComment, reactToNFT, voteOnNFT } from "../../services/nft.service";
import { TRAY_REACTION_LIST, settledReaction, type PostReaction } from "../../libs/reactions";
import { ReactionEmoji } from "../Home/ReactionEmoji";
import type { LiveChatMessageData, SendMessagePayload } from "../../services/livechat.service";
import { haptic } from "../../libs/haptics";
import { showRsvp } from "../../libs/rsvp-cache";
import { personName } from "../../libs/person-name";
import { playSentGift } from "../../libs/sent-gifts";
import { toastError, toastSuccess } from "../../libs/toast";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { priceNow } from "../../libs/market/seaport";
import { ppvTokenLabel } from "../../libs/token-label";
import { isBuyable, nftMarket, type NftTarget } from "../../services/nft-market.service";
import { formatPrice } from "../NftMarket/NftTile";

const EventDetailSheet = lazy(() => import("../Events/EventDetailSheet"));
const WalletNftSheet = lazy(() => import("../NftMarket/WalletNftSheet"));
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
    case "replay": if (play.heart) return <PostControl play={play} tokenId={play.heart} giftTo={own ? undefined : author} accent={accent} onFocus={onFocus} />; break;
    case "event": return <EventControl show={show} play={play} onFocus={onFocus} />;
    case "mint": return <MintControl show={show} play={play} own={own} onFocus={onFocus} />;
    case "post": if (play.heart) return <PostControl play={play} tokenId={play.heart} accent={accent} onFocus={onFocus} />;
  }
  if (play.toggle?.type === "rsvp") return <EventAnswers eventId={play.toggle.eventId} onFocus={onFocus} open={<OpenKey play={play} />} />;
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

const FACES = TRAY_REACTION_LIST.filter(reaction => reaction.positive);

/** One tap on a face reacts to the post behind the page, a second tap takes it back. */
function QuickReactions({ tokenId }: { tokenId: string }) {
  const { t } = useTranslation();
  const user = useUser();
  const { requireAuth } = useAuthActions();
  // What you hold already: the server takes a reaction off when it is sent twice.
  const mine = useQuery({ queryKey: ["story-my-reaction", tokenId], queryFn: async () => (await getPostReactions(tokenId)) ?? null, enabled: !!user, staleTime: 30_000, retry: false });
  const [picked, setPicked] = useState<PostReaction | null | undefined>(undefined);
  const busy = useRef(false);
  const held = picked === undefined ? mine.data?.myReaction ?? null : picked;
  const pick = (reaction: PostReaction) => requireAuth(async () => {
    if (busy.current) return;
    busy.current = true;
    const before = picked;
    setPicked(held === reaction ? null : reaction);
    try {
      const answer = await reactToNFT({ streamTokenId: tokenId, reaction });
      if (answer?.error) throw new Error(answer.error);
      const settled = settledReaction(answer, reaction);
      if (settled !== undefined) setPicked(settled);
    } catch (error) {
      setPicked(before);
      toastError(error, t("feedCard.reactionFailed", { defaultValue: "Couldn't update reaction" }));
    } finally {
      busy.current = false;
    }
  });
  return (
    <View style={styles.faces} accessibilityLabel={t("reactionInfo.title", { defaultValue: "Reactions" })}>
      {FACES.map(({ key, label }) => (
        <Pressable key={key} onPress={() => pick(key)} style={({ pressed }) => [styles.faceKey, pressed && styles.facePressed]}
          accessibilityRole="button" accessibilityLabel={t(`reactionInfo.labels.${key}`, { defaultValue: label })} accessibilityState={{ selected: held === key }}>
          {held === key ? <View pointerEvents="none" style={styles.faceOn} /> : null}
          <ReactionEmoji reaction={key} animate={held === key} size={30} textStyle={styles.faceText} />
        </Pressable>
      ))}
    </View>
  );
}

/** Opens the gifts for whoever made it. */
function GiftKey({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  return <Key label={t("stories.do.gift", { defaultValue: "Send a gift" })} onPress={() => requireAuth(onOpen)}><Icon name="Gift" size={22} color={WHITE} /></Key>;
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
        {own ? null : <GiftKey onOpen={() => { setTipUsed(true); setTipping(true); onFocus("sheet"); }} />}
        {play.heart ? <HeartKey tokenId={play.heart} /> : null}
      </SayField>
      {tipUsed ? (
        <Suspense fallback={null}>
          <GlassTipSheet visible={tipping} onClose={() => { setTipping(false); onFocus(null); }} toAddress={author.address}
            tokenId={play.heart ? Number(play.heart) : undefined} recipientName={name} tipContext={play.heart ? "content" : "user"} giftTiers giftOnStage
            onSuccess={(amount, _txHash, paid) => playSentGift({ amount: paid?.giftAmount ?? amount, selectedTier: paid?.selectedTier, message: paid?.message })} />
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
  const [joining, setJoining] = useState(false);
  const join = () => requireAuth(() => {
    setJoining(true);
    void joinSpace(spaceId).catch(() => false).then(() => setJoining(false));
  });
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
      {here ? <OpenKey play={play} word={t("stories.do.open", { defaultValue: "Open" })} />
        : <OpenKey play={play} disabled={joining || asking} onPress={join} />}
    </>
  );
}

const MAX_SEATS = 6;

/** The seats of the lobby; Join takes the next free one. */
function LobbyControl({ show, play, face }: { show: Extract<ActivityShow, { type: "lobby" }>; play: ActivityPlay; face: string | null }) {
  const { t } = useTranslation();
  const seats = Math.min(MAX_SEATS, Math.max(1, show.max));
  if (play.kind === "square") return <WhiteKey wide word={play.main.label} onPress={show.seat ?? play.main.run} />;
  const taken = Math.min(seats, show.players);
  const full = show.players >= show.max;
  const seated = (i: number) => show.faces ? show.faces[i] : i === 0 && face ? face : undefined;
  return (
    <>
      <View style={[footStyles.bar, !full && styles.seats]} accessible accessibilityLabel={Number.isFinite(show.max) ? t("stories.do.seats", { n: show.players, max: show.max, defaultValue: "{{n}} of {{max}}" }) : play.detail ?? undefined}>
        <BarGlass />
        {full ? <Text style={footStyles.barText} numberOfLines={1}>{t("stories.do.lobbyFull", { defaultValue: "Lobby full" })}</Text> : Array.from({ length: seats }, (_, i) => (
          <View key={i} style={[styles.seat, i < taken && styles.seatTaken]}>
            {i < taken && seated(i) ? <Image source={{ uri: seated(i) }} style={StyleSheet.absoluteFill} contentFit="cover" />
              : i < taken ? <Icon name="User" size={18} color={WHITE} /> : null}
          </View>
        ))}
      </View>
      <OpenKey play={play} disabled={full} onPress={show.seat} />
    </>
  );
}

/**
 * For sale: the price beside Collect. Not for sale: the key says what you can do
 * instead, make an offer. The App Store build can't trade, so there it opens the page.
 */
function MintControl({ show, play, own, onFocus }: { show: Extract<ActivityShow, { type: "mint" }>; play: ActivityPlay; own: boolean; onFocus: OnFocus }) {
  const { t } = useTranslation();
  const [target, setTarget] = useState<NftTarget | null>(null);
  const [opened, setOpened] = useState(false);
  const nft = DIGITAL_PURCHASES_ENABLED ? show.nft : undefined;
  // Same key as the sheet, so it opens on what is already here.
  const detail = useQuery({
    queryKey: ["nft-market", "nft", nft ? `${nft.chainId}:${nft.contract}:${nft.tokenId}` : ""],
    queryFn: () => nftMarket.nft(nft!.chainId, nft!.contract, nft!.tokenId),
    enabled: !!nft,
    staleTime: 15_000,
  });
  const listing = detail.data?.listings.find((o) => isBuyable(o));
  const price = listing ? `${formatPrice(priceNow(listing), listing.currencyDecimals)} ${ppvTokenLabel(listing.currencySymbol)}` : show.price;
  const word = own ? t("stories.do.open", { defaultValue: "Open" })
    : nft && !listing && !detail.isError ? t("nftMarket.makeOffer", { defaultValue: "Make an offer" }) : undefined;
  const collect = nft ? () => {
    setOpened(true);
    setTarget({ ...nft, standard: "erc1155", name: play.title, image: show.image, postTokenId: show.postId, start: "offerUnlisted" });
    onFocus("sheet");
  } : undefined;
  return (
    <>
      {price || !play.second ? (
        <View style={footStyles.bar}>
          <BarGlass />
          <Text style={footStyles.barText} numberOfLines={1}>{price ?? tagWord("mint", t)}</Text>
        </View>
      ) : <BarButton label={play.second.label} onPress={play.second.run} />}
      <OpenKey play={play} onPress={collect} word={word} />
      {opened ? (
        <Suspense fallback={null}>
          <WalletNftSheet target={target} onClose={() => { setTarget(null); onFocus(null); }} />
        </Suspense>
      ) : null}
    </>
  );
}

type Answer = "going" | "maybe" | "no";
const ANSWERS: Answer[] = ["going", "maybe", "no"];
const RSVP = { going: "going", maybe: "interested", no: "remove" } as const;
/** How long the page waits after Going, so the tick and the new number are seen. */
const CHEER_MS = 1600;

/** Answer in the bar, or the entry fee when there is one; Open shows the whole event over the page. */
function EventControl({ show, play, onFocus }: { show: Extract<ActivityShow, { type: "event" }>; play: ActivityPlay; onFocus: OnFocus }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const { event } = show;
  const view = event ? () => { setOpened(true); setOpen(true); onFocus("sheet"); } : undefined;
  const key = <OpenKey play={play} onPress={view} />;
  return (
    <>
      {play.toggle?.type === "rsvp" ? <EventAnswers eventId={show.eventId} onFocus={onFocus} open={key} /> : (
        <>
          <View style={footStyles.bar}>
            <BarGlass />
            <Text style={footStyles.barText} numberOfLines={1}>
              {DIGITAL_PURCHASES_ENABLED && event && event.gate_fee > 0 ? `${t("tokenEntry.fee")} · ${event.gate_fee.toLocaleString(undefined, { maximumFractionDigits: 3 })}` : tagWord("event", t)}
            </Text>
          </View>
          {key}
        </>
      )}
      {opened && event ? (
        <Suspense fallback={null}>
          <EventDetailSheet event={event} visible={open} onClose={() => { setOpen(false); onFocus(null); }} />
        </Suspense>
      ) : null}
    </>
  );
}

function EventAnswers({ eventId, onFocus, open }: { eventId: string; onFocus: OnFocus; /** The key beside the bar. */ open: React.ReactNode }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const user = useUser();
  const wallet = (user?.walletAddress || user?.address || "").toLowerCase();
  const queryClient = useQueryClient();
  const mine = useQuery({ queryKey: ["my-rsvps", wallet], queryFn: () => getMyRsvps(wallet), enabled: !!wallet, staleTime: 60_000 });
  const [picked, setPicked] = useState<Answer | "none" | null>(null);
  const [cheer, setCheer] = useState(0);
  const busy = useRef(false);
  const waiting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(waiting.current), []);
  const status = mine.data?.[eventId];
  const answer = picked === "none" ? null : picked ?? (status === "going" || status === "approved" ? "going" : status === "interested" ? "maybe" : null);
  const pick = (next: Answer) => requireAuth(async () => {
    if (!wallet || busy.current) return;
    const before = picked;
    // Tapping your answer again takes it back.
    const undo = next === answer;
    haptic.tap();
    setPicked(undo ? "none" : next);
    if (undo && next === "no") return;
    if (next === "going" && !undo) {
      setCheer(taps => taps + 1);
      onFocus("hold");
      clearTimeout(waiting.current);
      waiting.current = setTimeout(() => onFocus(null), CHEER_MS);
    }
    busy.current = true;
    const change = { eventId, status: undo ? "remove" as const : RSVP[next], wallet };
    const putBack = await showRsvp(queryClient, change);
    try {
      await toggleRsvp(eventId, change.status, wallet);
      void queryClient.invalidateQueries({ queryKey: ["my-rsvps", wallet] });
      void queryClient.invalidateQueries({ queryKey: ["event-rsvps", eventId] });
      void queryClient.invalidateQueries({ queryKey: ["events"], refetchType: "none" });
    } catch {
      putBack();
      setPicked(before);
      toastError(t("events.rsvpFailed", { defaultValue: "Could not update your RSVP" }));
    } finally {
      busy.current = false;
    }
  });
  const words: Record<Answer, string> = {
    going: t("stories.do.going", { defaultValue: "Going" }),
    maybe: t("stories.do.maybe", { defaultValue: "Maybe" }),
    no: t("stories.do.cant", { defaultValue: "Can't" }),
  };
  return (
    <>
      <View style={[footStyles.bar, styles.answer]}>
        <BarGlass />
        <AnswerPill at={answer ? ANSWERS.indexOf(answer) : -1} />
        {ANSWERS.map(key => {
          const on = answer === key;
          return (
            <Pressable key={key} onPress={() => pick(key)} style={styles.option} accessibilityRole="button" accessibilityLabel={words[key]} accessibilityState={{ selected: on }}>
              {key === "going" && on ? <ConfirmTick cheer={cheer} color={WHITE} /> : null}
              <Text style={[styles.optionText, on && styles.optionTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{words[key]}</Text>
            </Pressable>
          );
        })}
      </View>
      {open}
    </>
  );
}

/** The answer you gave fills its end of the bar, corners and all, and slides when you change it. */
function AnswerPill({ at }: { at: number }) {
  const still = useReducedMotion();
  const [width, setWidth] = useState(0);
  const seat = useSharedValue(Math.max(0, at));
  const shown = useSharedValue(at < 0 ? 0 : 1);
  useEffect(() => {
    const slide = { duration: still ? 0 : 280, easing: Easing.bezier(0.45, 0, 0.1, 1) };
    // It appears where you tapped, and only slides from one answer to another.
    if (at >= 0) seat.value = shown.value > 0.5 ? withTiming(at, slide) : at;
    shown.value = withTiming(at < 0 ? 0 : 1, { duration: still ? 0 : 160 });
  }, [at, seat, shown, still]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: seat.value * width * (I18nManager.isRTL ? -1 : 1) }],
  }), [width]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={e => setWidth(e.nativeEvent.layout.width / 3)}>
      <Animated.View style={[styles.pill, { width }, style]} />
    </View>
  );
}

function RemindRow({ play, on, detail, onPress }: { play: ActivityPlay; on: boolean; detail: string; onPress: () => void }) {
  const { t } = useTranslation();
  const [cheer, setCheer] = useState(0);
  const label = t("stories.play.remindMe", { defaultValue: "Remind me" });
  return (
    <>
      <Pressable onPress={() => { haptic.tap(); if (!on) setCheer(taps => taps + 1); onPress(); }} style={({ pressed }) => [footStyles.bar, pressed && footStyles.pressed]}
        accessibilityRole="switch" accessibilityLabel={`${label}, ${detail}`} accessibilityState={{ checked: on }}>
        <BarGlass />
        {on ? <ConfirmTick cheer={cheer} color={WHITE} size={20} /> : <Icon name="Bell" size={20} color={WHITE} />}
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
  const { hasReminder, toggleReminder } = useStageReminder(spaceId);
  return <RemindRow play={play} on={hasReminder} detail={t("stories.do.beforeStart", { defaultValue: "10 minutes before it starts" })} onPress={() => requireAuth(toggleReminder)} />;
}

/** Quick reactions, a reply and a gift for the post behind the page: a post, or the replay of a live. */
function PostControl({ play, tokenId, giftTo, accent, onFocus }: { play: ActivityPlay; tokenId: string; giftTo?: StoryAuthor; accent: string; onFocus: OnFocus }) {
  const { t } = useTranslation();
  const [tipping, setTipping] = useState(false);
  const [tipUsed, setTipUsed] = useState(false);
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
    <View style={styles.stack}>
      <QuickReactions tokenId={tokenId} />
      <View style={styles.row}>
        <SayField accent={accent} placeholder={t("stories.do.comment", { defaultValue: "Add a comment" })} open={<OpenKey play={play} />} onTyping={typing => onFocus(typing ? "typing" : null)} onSend={say}>
          {giftTo ? <GiftKey onOpen={() => { setTipUsed(true); setTipping(true); onFocus("sheet"); }} /> : null}
        </SayField>
      </View>
      {giftTo && tipUsed ? (
        <Suspense fallback={null}>
          <GlassTipSheet visible={tipping} onClose={() => { setTipping(false); onFocus(null); }} toAddress={giftTo.address}
            tokenId={Number(tokenId)} recipientName={personName(giftTo)} tipContext="content" />
        </Suspense>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  stack: { flex: 1, gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  faces: { height: REACTIONS_HEIGHT, flexDirection: "row", gap: 2 },
  faceKey: { flex: 1, height: REACTIONS_HEIGHT, alignItems: "center", justifyContent: "center" },
  facePressed: { transform: [{ scale: 0.9 }] },
  faceOn: { ...StyleSheet.absoluteFillObject, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.2)" },
  // Android cuts an emoji off in a box of its own size.
  faceText: { fontSize: 26, height: 36, lineHeight: 34, textAlignVertical: "center", includeFontPadding: false },
  say: { flex: 1, minWidth: 0, alignSelf: "stretch", justifyContent: "center" },
  placeholder: { color: "rgba(255,255,255,0.8)", fontSize: 15 },
  input: { position: "relative", flex: 1, minWidth: 0, alignSelf: "stretch", height: "100%", color: WHITE, fontSize: 15, paddingTop: 0, paddingBottom: 0, paddingHorizontal: 0, textAlignVertical: "center", includeFontPadding: false },
  send: { width: ROW_HEIGHT, height: ROW_HEIGHT, alignItems: "center", justifyContent: "center" },
  round: { borderRadius: 12 },
  off: { opacity: 0.45 },
  seats: { justifyContent: "space-between", gap: 6 },
  seat: { flexShrink: 1, width: 30, aspectRatio: 1, borderRadius: 6, overflow: "hidden", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.45)" },
  seatTaken: { borderWidth: 0, backgroundColor: "rgba(255,255,255,0.22)" },
  answer: { paddingHorizontal: 0, gap: 0 },
  // The bar's 12 less its hairline, so the two curves run together.
  pill: { position: "absolute", top: 0, bottom: 0, start: 0, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.28)" },
  option: { flex: 1, alignSelf: "stretch", flexDirection: "row", gap: 5, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  optionText: { flexShrink: 1, color: WHITE, fontSize: 14, fontWeight: "600" },
  optionTextOn: { fontWeight: "700" },
  switch: { width: 44, height: 26, borderRadius: 13, backgroundColor: "rgba(255,255,255,0.28)" },
  knob: { position: "absolute", top: 3, start: 3, width: 20, height: 20, borderRadius: 10, backgroundColor: WHITE },
});
