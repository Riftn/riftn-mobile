/**
 * DebatesScreen
 * =============
 * Native port of web's DebatesPage (riftn.com/debates). Each debate is a topic
 * with two sides; people put their face on the side they will argue (or offer
 * to moderate). Tap someone on the other side to challenge them; when they
 * accept, a Stage is set up with both as speakers, now or at a picked time.
 * Each debate picks its own options: moderator, time limit, audience votes.
 * The start form is on the page with a card showing how the debate will look;
 * topic ideas fill it in, and until there is a debate it is open from the start.
 * `debate` param (riftn.com/debates?debate=<id>) opens one debate.
 *
 * Data and rules: libs/debates.ts, riftn-web supabase/migrations/20261130200000_debates_board.sql.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import CustomSwitch from '../components/ui/CustomSwitch';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import PersonAvatar from '../components/common/PersonAvatar';
import ScreenHeader from '../components/ScreenHeader';
import { KitButton, PageEmpty, PageSection, useKitColors, useTileGlass } from '../components/page/PageKit';
import Icon, { type IconName } from '../components/ui/Icon';
import { ScreenNames } from '../navigation/ScreenNames';
import { useAuthActions, useUser } from '../context/AuthContext';
import { useStages } from '../context/StageContext';
import { useRouteBusy } from '../context/RouteBusyContext';
import { emitStageDeepLink } from '../libs/deeplink.events';
import { toastError, toastSuccess } from '../libs/toast';
import { shareWithRef } from '../libs/shareRef';
import { formatCount } from '../libs/format-count';
import { persistableAvatar, storedAvatarSources } from '../libs/misc';
import { WEBSITE_LINK } from '../config/links';
import { moveLineToDebate } from '../services/livechat.service';
import {
  TIME_LIMITS, answerChallenge, cancelChallenge, challengeDebater, createDebate, loadDebateBoard,
  removeDebate, setDebateSide, voteDebate,
  type Debate, type DebateBoard, type DebateMatch, type DebateSide, type DebateVolunteer, type Me, type VolunteerSide,
} from '../libs/debates';
import { topicsForPage } from '../libs/debate-topics';
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { personHandle, someone } from "../libs/person-name";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { pollLoaded } from "../libs/poll-loaded";

const PAGE_URL = `${WEBSITE_LINK}/debates`;
type Person = { wallet: string; username: string | null; avatar: string | null };

const nameOf = (p: Person) => personHandle(p, someone());
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** `open`: a tap opens their profile. Off where the tap challenges them. */
function Face({ person, size = 36, open }: { person: Person; size?: number; open?: boolean }) {
  return <PersonAvatar person={open ? { username: person.username, address: person.wallet } : null} {...storedAvatarSources(person.avatar, person.wallet, size)} size={size} name={nameOf(person).replace('@', '')} />;
}

/** The whole line flips its switch; a screen reader meets only the switch. */
function SwitchRow({ label, value, onChange }: { label: string; value: boolean; onChange: (on: boolean) => void }) {
  return (
    <Pressable accessible={false} onPress={() => onChange(!value)} style={styles.switchRow}>
      <Text className="text-theme-neutrals-100" style={[styles.rowText, { flex: 1 }]}>{label}</Text>
      <CustomSwitch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </Pressable>
  );
}

/** A small kit chip: fill on an inner View so the press repaint keeps it. */
function Chip({ label, active, onPress, disabled, trailing }: { label: string; active?: boolean; onPress?: () => void; disabled?: boolean; trailing?: string }) {
  const c = useKitColors();
  const { pane, frost } = useTileGlass(8);
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={trailing ? `${label} ${trailing}` : label}
      style={({ pressed }) => ({ opacity: disabled ? 0.45 : pressed ? 0.85 : 1, flexShrink: 1, alignSelf: 'flex-start' })}>
      <View style={[styles.chip, { backgroundColor: active ? c.activeBg : c.chipBg }, !active && c.isMinimal && { borderWidth: 1, borderColor: c.hairline }, !active && pane]}>
        {active ? null : frost}
        <Text numberOfLines={1} style={[styles.chipLabel, { color: active ? c.activeInk : c.chipInk }]}>{label}</Text>
        {trailing ? <Text style={[styles.chipLabel, { color: active ? c.activeInk : c.chipInk, opacity: 0.6 }]}>{trailing}</Text> : null}
      </View>
    </Pressable>
  );
}

function useStageLabel() {
  const { t, i18n } = useTranslation();
  return (match: DebateMatch, board: DebateBoard) => {
    const stage = match.space_id ? board.stages[match.space_id] : undefined;
    if (stage?.status === 'live') return { state: 'live' as const, text: t('debates.liveNow') };
    if (!stage || stage.status === 'ended') return { state: 'ended' as const, text: t('debates.ended') };
    const at = new Date(stage.scheduled_at || match.starts_at || Date.now());
    const when = at.toLocaleString(i18n.language, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    return { state: 'upcoming' as const, text: t('debates.startsAt', { when }) };
  };
}

/** Times offered for "Pick a time": in 1 hour, tonight 8 PM, tomorrow 8 PM, in 3 days 8 PM. */
function timeChoices(t: (k: string, o?: Record<string, unknown>) => string): { label: string; at: Date }[] {
  const now = new Date();
  const at8 = (days: number) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(20, 0, 0, 0); return d; };
  const list = [{ label: t('debates.inAnHour'), at: new Date(now.getTime() + 3_600_000) }];
  if (at8(0).getTime() > now.getTime() + 15 * 60_000) list.push({ label: t('debates.tonight'), at: at8(0) });
  list.push({ label: t('debates.tomorrow'), at: at8(1) });
  list.push({ label: t('debates.inThreeDays'), at: at8(3) });
  return list;
}

// ------------------------------------------------------------ start a debate

/** A chat line as a debate topic: one line, at most 140 characters. */
function debateTopicFrom(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 140 ? `${flat.slice(0, 139).trimEnd()}…` : flat;
}

type Topic = { title: string; a: string; b: string };

function CreateForm({ me, onDone, onSignIn, onType, topic, preview, hideCancel, initialTitle, heading, body, submitLabel }: {
  /** Signed-out people can fill the form in; posting asks them to sign in. */
  me: Me | null;
  /** Called with no id for Cancel. */
  onDone: (id: string | null, title?: string) => void | Promise<void>;
  onSignIn?: () => void;
  /** The page keeps the form open once something is typed. */
  onType?: () => void;
  /** A topic idea to fill in. A new object fills the form again. */
  topic?: Topic | null;
  /** Show the card with how the debate will look. */
  preview?: boolean;
  hideCancel?: boolean;
  /** Set when a Public Chat moderator starts a debate from a chat line. */
  initialTitle?: string;
  heading?: string;
  body?: string;
  submitLabel?: string;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const [title, setTitle] = useState(initialTitle ?? topic?.title ?? '');
  const [sideA, setSideA] = useState(topic?.a ?? '');
  const [sideB, setSideB] = useState(topic?.b ?? '');
  const [filled, setFilled] = useState(topic);
  if (topic && topic !== filled) {
    setFilled(topic);
    setTitle(topic.title); setSideA(topic.a); setSideB(topic.b);
  }
  const [mySide, setMySide] = useState<VolunteerSide | null>('a');
  const [moderator, setModerator] = useState(false);
  const [timeLimit, setTimeLimit] = useState<number | null>(null);
  const [votes, setVotes] = useState(true);
  const [busy, setBusy] = useState(false);
  const ready = title.trim().length >= 4 && !!sideA.trim() && !!sideB.trim();
  const input = [styles.input, { borderColor: c.hairline }];

  const type = (set: (v: string) => void) => (v: string) => { set(v); onType?.(); };
  const side = mySide === 'mod' && !moderator ? null : mySide;

  const submit = async () => {
    if (!ready) return;
    if (!me) { onSignIn?.(); return; }
    setBusy(true);
    try {
      const topic = title.trim();
      const id = await createDebate(me, {
        title: topic, sideA: sideA.trim(), sideB: sideB.trim(), moderator, timeLimit, votes,
        mySide: side,
      });
      if (initialTitle === undefined) toastSuccess(t('debates.posted'));
      await onDone(id, topic);
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageSection title={heading ?? t('debates.startTitle')}>
      {body ? <Text className="text-theme-neutrals-400" style={styles.body}>{body}</Text> : null}
      <Text className="text-theme-neutrals-100" style={styles.label}>{t('debates.topic')}</Text>
      <TextInput className="text-theme-neutrals-100" style={input} value={title} maxLength={140} onChangeText={type(setTitle)}
        placeholder={t('debates.topicHint')} placeholderTextColor="rgba(255,255,255,0.4)" />
      <View style={styles.row2}>
        <View style={{ flex: 1 }}>
          <Text className="text-theme-neutrals-100" style={styles.label}>{t('debates.sideA')}</Text>
          <TextInput className="text-theme-neutrals-100" style={input} value={sideA} maxLength={80} onChangeText={type(setSideA)}
            placeholder={t('debates.sideAHint')} placeholderTextColor="rgba(255,255,255,0.4)" />
        </View>
        <View style={{ flex: 1 }}>
          <Text className="text-theme-neutrals-100" style={styles.label}>{t('debates.sideB')}</Text>
          <TextInput className="text-theme-neutrals-100" style={input} value={sideB} maxLength={80} onChangeText={type(setSideB)}
            placeholder={t('debates.sideBHint')} placeholderTextColor="rgba(255,255,255,0.4)" />
        </View>
      </View>
      <Text className="text-theme-neutrals-100" style={styles.label}>{t('debates.options')}</Text>
      <SwitchRow label={t('debates.optModerator')} value={moderator} onChange={setModerator} />
      <SwitchRow label={t('debates.optVotes')} value={votes} onChange={setVotes} />
      <Text className="text-theme-neutrals-100" style={styles.label}>{t('debates.optTime')}</Text>
      <View style={styles.wrap}>
        <Chip label={t('debates.noLimit')} active={timeLimit === null} onPress={() => setTimeLimit(null)} />
        {TIME_LIMITS.map(m => <Chip key={m} label={t('debates.minutes', { n: m })} active={timeLimit === m} onPress={() => setTimeLimit(m)} />)}
      </View>
      <Text className="text-theme-neutrals-100" style={styles.label}>{t('debates.yourSide')}</Text>
      <View style={styles.wrap}>
        <Chip label={sideA.trim() || t('debates.sideA')} active={mySide === 'a'} onPress={() => setMySide('a')} />
        <Chip label={sideB.trim() || t('debates.sideB')} active={mySide === 'b'} onPress={() => setMySide('b')} />
        {moderator ? <Chip label={t('debates.moderate')} active={mySide === 'mod'} onPress={() => setMySide('mod')} /> : null}
        <Chip label={t('debates.justWatch')} active={side === null} onPress={() => setMySide(null)} />
      </View>
      {preview ? <Preview me={me} title={title} a={sideA} b={sideB} side={side} moderator={moderator} timeLimit={timeLimit} votes={votes} /> : null}
      <View style={[styles.wrap, { marginTop: 16 }]}>
        <KitButton label={submitLabel ?? t('debates.post')} disabled={!ready || busy} onPress={() => void submit()} />
        {hideCancel ? null : <KitButton label={t('common.cancel', { defaultValue: 'Cancel' })} variant="quiet" onPress={() => onDone(null)} />}
      </View>
    </PageSection>
  );
}

/** The debate as others will see it, changing as the fields do. */
function Preview({ me, title, a, b, side, moderator, timeLimit, votes }: {
  me: Me | null; title: string; a: string; b: string; side: VolunteerSide | null;
  moderator: boolean; timeLimit: number | null; votes: boolean;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const meta = [
    me?.username ? t('debates.by', { name: me.username }) : null,
    moderator ? t('debates.optModerator') : null,
    timeLimit ? t('debates.minutes', { n: timeLimit }) : null,
    votes ? t('debates.optVotes') : null,
  ].filter(Boolean).join(' · ');
  const seat = (s: DebateSide, name: string) => (
    <View style={[styles.side, { borderColor: c.hairline, alignItems: 'center' }]}>
      <Text numberOfLines={2} className="text-theme-neutrals-100" style={[styles.sideName, { textAlign: 'center' }]}>{name}</Text>
      {side === s && me
        ? <Face person={me} size={48} />
        : <View style={styles.openSeat}><Icon name="Plus" size={20} color="#A1A1AA" /></View>}
      <Text className="text-theme-neutrals-400" style={styles.small}>{side === s ? t('debates.you') : t('debates.openSeat')}</Text>
    </View>
  );
  return (
    <View style={[styles.match, { borderTopColor: c.hairline, marginTop: 16 }]}>
      <Text className="text-theme-neutrals-100" style={[styles.label, { marginTop: 0 }]}>{t('debates.preview')}</Text>
      <Text className="text-theme-neutrals-100" style={styles.title}>{title.trim() || t('debates.topic')}</Text>
      {meta ? <Text className="text-theme-neutrals-400" style={[styles.small, { marginTop: 4 }]}>{meta}</Text> : null}
      <View style={[styles.row2, { gap: 8, alignItems: 'center', marginTop: 12 }]}>
        {seat('a', a.trim() || t('debates.sideA'))}
        <Text className="text-theme-neutrals-100" style={styles.label2}>{t('debates.vs')}</Text>
        {seat('b', b.trim() || t('debates.sideB'))}
      </View>
    </View>
  );
}

// ----------------------------------------------------- ideas and how it works

/** Topics to tap. Never shown as if someone had started them. */
function Ideas({ onPick }: { onPick: (topic: Topic) => void }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const [page, setPage] = useState(0);
  const box = (name: string) => (
    <View style={[styles.ideaSide, { borderColor: c.hairline }]}>
      <Text numberOfLines={1} className="text-theme-neutrals-100" style={styles.label2}>{name}</Text>
    </View>
  );
  return (
    <PageSection rows title={t('debates.ideasTitle')} action={<Chip label={t('debates.ideasMore')} onPress={() => setPage(p => p + 1)} />}>
      {topicsForPage(page).map((idea, i) => {
        const topic = {
          title: t(`debates.ideas.${idea.id}.title`, { defaultValue: idea.title }),
          a: t(`debates.ideas.${idea.id}.a`, { defaultValue: idea.a }),
          b: t(`debates.ideas.${idea.id}.b`, { defaultValue: idea.b }),
        };
        return (
          <Pressable key={idea.id} accessibilityRole="button" onPress={() => onPick(topic)}
            style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
            <View style={[styles.listRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }]}>
              <Text className="text-theme-neutrals-100" style={styles.sideName}>{topic.title}</Text>
              <View style={[styles.row2, { gap: 8, alignItems: 'center', marginTop: 8 }]}>
                {box(topic.a)}
                <Text className="text-theme-neutrals-400" style={styles.small}>{t('debates.vs')}</Text>
                {box(topic.b)}
              </View>
            </View>
          </Pressable>
        );
      })}
    </PageSection>
  );
}

function HowItWorks() {
  const { t } = useTranslation();
  const c = useKitColors();
  const steps: { icon: IconName; title: string; body: string }[] = [
    { icon: 'MessageCircle', title: t('debates.how1'), body: t('debates.how1Body') },
    { icon: 'Users', title: t('debates.how2'), body: t('debates.how2Body') },
    { icon: 'Mic', title: t('debates.how3'), body: t('debates.how3Body') },
  ];
  return (
    <PageSection rows title={t('debates.howTitle')}>
      {steps.map((step, i) => (
        <View key={step.icon} style={[styles.listRow, styles.stepRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }]}>
          <View style={[styles.stepIcon, { borderColor: c.hairline }]}><Icon name={step.icon} size={20} color="#FFFFFF" /></View>
          <View style={{ flex: 1 }}>
            <Text className="text-theme-neutrals-100" style={styles.sideName}>{step.title}</Text>
            <Text className="text-theme-neutrals-400" style={[styles.small, { marginTop: 2 }]}>{step.body}</Text>
          </View>
        </View>
      ))}
    </PageSection>
  );
}

// ------------------------------------------------------------- one debate card

function DebateCard({ debate, board, me, run, onChallenge, single, openOne }: {
  debate: Debate; board: DebateBoard; me: Me | null; single: boolean;
  run: (fn: (me: Me) => Promise<unknown>, done?: string) => void;
  onChallenge: (debate: Debate, person: DebateVolunteer) => void;
  openOne: (id: string) => void;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const stageLabel = useStageLabel();
  const vols = board.volunteers.filter(v => v.debate_id === debate.id);
  const mine = me ? vols.find(v => v.wallet === me.wallet) : undefined;
  const live = board.matches.filter(m => m.debate_id === debate.id && m.status === 'accepted');
  const shown = single ? live : live.slice(0, 3);
  const sideName = (s: DebateSide) => (s === 'a' ? debate.side_a : debate.side_b);
  const meta = [
    debate.creator_username ? t('debates.by', { name: debate.creator_username }) : null,
    debate.moderator ? t('debates.optModerator') : null,
    debate.time_limit_minutes ? t('debates.minutes', { n: debate.time_limit_minutes }) : null,
    debate.audience_votes ? t('debates.optVotes') : null,
  ].filter(Boolean).join(' · ');

  const side = (s: DebateSide) => {
    const people = vols.filter(v => v.side === s);
    const onThis = mine?.side === s;
    return (
      <View key={s} style={[styles.side, { borderColor: c.hairline }]}>
        <Text numberOfLines={2} className="text-theme-neutrals-100" style={styles.sideName}>{sideName(s)}</Text>
        <Text className="text-theme-neutrals-400" style={styles.small}>{t('debates.ready', { n: formatCount(people.length) })}</Text>
        <View style={[styles.wrap, { minHeight: 36 }]}>
          {people.slice(0, 8).map(p => (
            <Pressable key={p.wallet} accessibilityRole="button" accessibilityLabel={t('debates.challengeWho', { name: nameOf(p) })}
              onPress={() => (!me || p.wallet !== me.wallet) && onChallenge(debate, p)}
              style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
              <Face person={p} />
            </Pressable>
          ))}
          {people.length > 8 ? <Text className="text-theme-neutrals-400" style={[styles.small, { alignSelf: 'center' }]}>+{formatCount(people.length - 8)}</Text> : null}
        </View>
        {onThis
          ? <Chip label={t('debates.leaveSide')} active onPress={() => run(m => setDebateSide(m, debate.id, null))} />
          : <Chip label={t('debates.argueThis')} onPress={() => run(m => setDebateSide(m, debate.id, s), t('debates.joined'))} />}
      </View>
    );
  };

  const mods = vols.filter(v => v.side === 'mod');
  return (
    <PageSection>
      <Text className="text-theme-neutrals-100" style={styles.title}>{debate.title}</Text>
      {meta ? <Text className="text-theme-neutrals-400" style={[styles.small, { marginTop: 4 }]}>{meta}</Text> : null}
      <View style={[styles.row2, { marginTop: 12 }]}>
        {side('a')}
        {side('b')}
      </View>
      {debate.moderator ? (
        <View style={[styles.wrap, { marginTop: 12, alignItems: 'center' }]}>
          <Text className="text-theme-neutrals-100" style={styles.rowText}>{t('debates.moderators')}</Text>
          {mods.slice(0, 6).map(p => <Face key={p.wallet} person={p} size={28} open />)}
          {mine?.side === 'mod'
            ? <Chip label={t('debates.leaveModerate')} active onPress={() => run(m => setDebateSide(m, debate.id, null))} />
            : <Chip label={t('debates.moderateThis')} onPress={() => run(m => setDebateSide(m, debate.id, 'mod'))} />}
        </View>
      ) : null}
      {shown.map(match => {
        const label = stageLabel(match, board);
        const a: Person = { wallet: match.a_wallet, username: match.a_username, avatar: match.a_avatar };
        const b: Person = { wallet: match.b_wallet, username: match.b_username, avatar: match.b_avatar };
        const votes = board.votes.filter(v => v.match_id === match.id);
        const myVote = me ? votes.find(v => v.wallet === me.wallet)?.side : undefined;
        const onStage = !!me && [match.a_wallet, match.b_wallet, match.mod_wallet].includes(me.wallet);
        const count = (s: DebateSide) => formatCount(votes.filter(v => v.side === s).length);
        return (
          <View key={match.id} style={[styles.match, { borderTopColor: c.hairline }]}>
            <View style={[styles.wrap, { alignItems: 'center', flexWrap: 'nowrap' }]}>
              <Face person={a} size={28} open />
              <Text numberOfLines={1} className="text-theme-neutrals-100" style={[styles.rowText, { flexShrink: 1 }]}>{nameOf(a)}</Text>
              <Text className="text-theme-neutrals-400" style={styles.small}>{t('debates.vs')}</Text>
              <Text numberOfLines={1} className="text-theme-neutrals-100" style={[styles.rowText, { flexShrink: 1 }]}>{nameOf(b)}</Text>
              <Face person={b} size={28} open />
              <Text className="text-theme-neutrals-100" style={[styles.small, { marginLeft: 'auto', fontWeight: '600' }]}>{label.text}</Text>
            </View>
            <View style={[styles.wrap, { marginTop: 8 }]}>
              {match.space_id && label.state !== 'ended'
                ? <Chip label={label.state === 'live' ? t('debates.listen') : t('debates.open')} active={label.state === 'live'} onPress={() => emitStageDeepLink({ id: match.space_id! })} />
                : null}
              {debate.audience_votes && !onStage ? (
                <>
                  <Chip label={nameOf(a)} trailing={count('a')} active={myVote === 'a'} onPress={() => run(m => voteDebate(m, match.id, 'a'))} />
                  <Chip label={nameOf(b)} trailing={count('b')} active={myVote === 'b'} onPress={() => run(m => voteDebate(m, match.id, 'b'))} />
                </>
              ) : debate.audience_votes ? (
                <Text className="text-theme-neutrals-400" style={[styles.small, { alignSelf: 'center' }]}>{t('debates.tally', { a: count('a'), b: count('b') })}</Text>
              ) : null}
            </View>
          </View>
        );
      })}
      <View style={[styles.wrap, { marginTop: 12 }]}>
        <Chip label={t('debates.share')} onPress={() => void shareWithRef({ url: `${PAGE_URL}?debate=${debate.id}`, message: `${debate.title} ${PAGE_URL}?debate=${debate.id}` }).catch(() => undefined)} />
        {!single && live.length > shown.length ? <Chip label={t('debates.seeAll')} onPress={() => openOne(debate.id)} /> : null}
        {me && me.wallet === debate.creator_wallet ? <Chip label={t('debates.remove')} onPress={() => run(m => removeDebate(m, debate.id), t('debates.removed'))} /> : null}
      </View>
    </PageSection>
  );
}

// ------------------------------------------------------------------ the screen

export default function DebatesScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const single: string | null = route.params?.debate ?? null;
  // A Public Chat moderator moving a chat line here: the form opens with the
  // line as its topic, and posting marks the line in chat with a link.
  const moveLine: string | null = route.params?.moveLine ?? null;
  const moveTopic: string = typeof route.params?.topic === 'string' ? debateTopicFrom(route.params.topic) : '';
  const queryClient = useQueryClient();
  const user = useUser() as { walletAddress?: string; address?: string; username?: string; avatarImageUrl?: string } | null;
  const { requireAuth } = useAuthActions();
  const stages = useStages();
  const wallet = (user?.walletAddress || user?.address)?.toLowerCase() ?? null;
  const me: Me | null = useMemo(() => (wallet
    ? { wallet, username: user?.username || null, avatar: persistableAvatar(user?.avatarImageUrl) }
    : null), [wallet, user?.username, user?.avatarImageUrl]);
  const [creating, setCreating] = useState(!!moveLine);
  const [timing, setTiming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const query = useQuery({
    queryKey: ['debates', single ?? 'all'],
    queryFn: () => loadDebateBoard(single),
    refetchInterval: pollLoaded(20_000),
  });
  useRouteBusy(query.isLoading);
  const board = query.data;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['debates'] });

  const run = (fn: (m: Me) => Promise<unknown>, done?: string) => {
    if (!me) { requireAuth(() => undefined); return; }
    setBusy(true);
    fn(me)
      .then(() => { if (done) toastSuccess(done); return refresh(); })
      .catch(e => toastError(errorText(e)))
      .finally(() => setBusy(false));
  };

  const accept = (match: DebateMatch, at: Date | null) => {
    if (!me) return;
    setBusy(true);
    answerChallenge(me, match.id, true, at)
      .then(async spaceId => {
        setTiming(null);
        void refresh();
        if (!spaceId) return;
        if (at) { toastSuccess(t('debates.scheduled')); return; }
        if (await stages.startScheduledSpace(spaceId)) stages.openModal('live');
      })
      .catch(e => toastError(errorText(e)))
      .finally(() => setBusy(false));
  };

  const challenge = (debate: Debate, person: DebateVolunteer) => {
    if (!me) { requireAuth(() => undefined); return; }
    const theirs = person.side === 'a' ? debate.side_a : debate.side_b;
    const yours = person.side === 'a' ? debate.side_b : debate.side_a;
    Alert.alert(t('debates.challengeWho', { name: nameOf(person) }), t('debates.challengeBody', { theirs, yours }), [
      { text: t('common.cancel', { defaultValue: 'Cancel' }), style: 'cancel' },
      { text: t('debates.sendChallenge'), onPress: () => run(m => challengeDebater(m, debate.id, person.wallet), t('debates.challengeSent')) },
    ]);
  };

  const debatesById = useMemo(() => new Map((board?.debates ?? []).map(d => [d.id, d])), [board]);
  const waitingOnMe = (board?.matches ?? []).filter(m => me && m.status === 'pending' && m.challenger_wallet !== me.wallet && [m.a_wallet, m.b_wallet].includes(me.wallet));
  const sentByMe = (board?.matches ?? []).filter(m => me && m.status === 'pending' && m.challenger_wallet === me.wallet);
  const empty = !single && !moveLine && !query.isLoading && !board?.debates.length;
  const scroll = useRef<ScrollView>(null);
  const formTop = useRef<number | null>(null);
  const wantForm = useRef(false);
  const [topic, setTopic] = useState<Topic | null>(null);
  const toForm = () => {
    if (formTop.current === null) return;
    wantForm.current = false;
    scroll.current?.scrollTo({ y: Math.max(0, formTop.current - 8), animated: true });
  };
  const openForm = (picked?: Topic) => {
    setTopic(picked ? { ...picked } : null);
    setCreating(true);
    // Not on the page yet: it scrolls once it has its place (onLayout).
    wantForm.current = true;
    toForm();
  };
  const closeForm = () => { formTop.current = null; setTopic(null); setCreating(false); };
  const openOne = (id: string) => navigation.push(ScreenNames.Debates, { debate: id });

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={t('debates.title')} icon="debates" />
      <ScrollView ref={scroll} contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }} keyboardShouldPersistTaps="handled">
        {moveLine && creating && me ? (
        <CreateForm me={me} initialTitle={moveTopic}
          heading={t('publicChat.moveToDebate')} body={t('publicChat.moveToDebateBody')} submitLabel={t('publicChat.moveToDebateSubmit')}
          onDone={async (id, title) => {
            setCreating(false);
            if (!id) { navigation.goBack(); return; }
            void refresh();
            try {
              await moveLineToDebate(moveLine, id, title ?? '');
              toastSuccess(t('publicChat.movedToDebate'));
            } catch {
              // The debate is up either way; only the link in chat failed.
              toastError(t('publicChat.moveToDebateFailed'));
            }
            navigation.goBack();
          }} />
        ) : single || empty || creating || query.isLoading ? null : (
          <View style={styles.intro}>
            <KitButton label={t('debates.startTitle')} onPress={() => openForm()} />
          </View>
        )}

        {empty ? <Ideas onPick={openForm} /> : null}

        {!single && !moveLine && (empty || creating) ? (
          <View onLayout={e => { formTop.current = e.nativeEvent.layout.y; if (wantForm.current) toForm(); }}>
            <CreateForm me={me} topic={topic} preview hideCancel={empty}
              onSignIn={() => requireAuth(() => undefined)} onType={() => setCreating(true)}
              onDone={id => { closeForm(); void refresh(); if (id) openOne(id); }} />
          </View>
        ) : null}

        {waitingOnMe.length ? (
          <PageSection title={t('debates.waitingOnYou')}>
            {waitingOnMe.map(m => {
              const d = debatesById.get(m.debate_id);
              const challenger: Person = m.challenger_wallet === m.a_wallet
                ? { wallet: m.a_wallet, username: m.a_username, avatar: m.a_avatar }
                : { wallet: m.b_wallet, username: m.b_username, avatar: m.b_avatar };
              return (
                <View key={m.id} style={{ marginBottom: 12 }}>
                  <View style={[styles.wrap, { alignItems: 'center', flexWrap: 'nowrap' }]}>
                    <Face person={challenger} open />
                    <Text className="text-theme-neutrals-100" style={[styles.rowText, { flexShrink: 1, fontWeight: '400' }]}>
                      {t('debates.challengedYou', { name: nameOf(challenger), title: d?.title ?? '' })}
                    </Text>
                  </View>
                  {timing === m.id ? (
                    <View style={[styles.wrap, { marginTop: 8 }]}>
                      {timeChoices(t).map(choice => <Chip key={choice.label} label={choice.label} disabled={busy} onPress={() => accept(m, choice.at)} />)}
                    </View>
                  ) : (
                    <View style={[styles.wrap, { marginTop: 8 }]}>
                      <KitButton label={t('debates.acceptNow')} disabled={busy} onPress={() => accept(m, null)} />
                      <KitButton label={t('debates.pickTime')} variant="quiet" disabled={busy} onPress={() => setTiming(m.id)} />
                      <KitButton label={t('debates.decline')} variant="quiet" disabled={busy} onPress={() => run(me2 => answerChallenge(me2, m.id, false, null))} />
                    </View>
                  )}
                </View>
              );
            })}
          </PageSection>
        ) : null}

        {sentByMe.length ? (
          <PageSection title={t('debates.sent')}>
            {sentByMe.map(m => {
              const d = debatesById.get(m.debate_id);
              const other: Person = m.challenger_wallet === m.a_wallet
                ? { wallet: m.b_wallet, username: m.b_username, avatar: m.b_avatar }
                : { wallet: m.a_wallet, username: m.a_username, avatar: m.a_avatar };
              return (
                <View key={m.id} style={[styles.wrap, { alignItems: 'center', flexWrap: 'nowrap', marginBottom: 8 }]}>
                  <Face person={other} size={32} open />
                  <Text numberOfLines={1} className="text-theme-neutrals-100" style={[styles.small, { flex: 1 }]}>
                    {t('debates.waitingFor', { name: nameOf(other), title: d?.title ?? '' })}
                  </Text>
                  <Chip label={t('debates.takeBack')} disabled={busy} onPress={() => run(me2 => cancelChallenge(me2, m.id))} />
                </View>
              );
            })}
          </PageSection>
        ) : null}

        {query.isLoading ? (
          <PageSection><PageContentSkeleton section shape="article" count={3} style={{ paddingHorizontal: 0 }} /></PageSection>
        ) : single && !board?.debates.length ? (
          <PageEmpty
            icon="debates"
            title={t('debates.gone')}
            body={t('debates.noneBody')}
            action={<KitButton label={t('debates.startTitle')} onPress={() => navigation.navigate(ScreenNames.Debates, { debate: undefined })} />}
          />
        ) : (
          board?.debates.map(d => (
            <DebateCard key={d.id} debate={d} board={board} me={me} run={run} single={!!single}
              onChallenge={challenge} openOne={openOne} />
          ))
        )}

        {single || moveLine || query.isLoading ? null : (
          <>
            {empty ? null : <Ideas onPick={openForm} />}
            <HowItWorks />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '600', lineHeight: 21 },
  body: { fontSize: 14, lineHeight: 19 },
  label: { fontSize: 13, fontWeight: '600', marginTop: 12, marginBottom: 6 },
  rowText: { fontSize: 14, fontWeight: '600' },
  small: { fontSize: 12, lineHeight: 16 },
  intro: { paddingHorizontal: 16, paddingBottom: 14 },
  input: { height: 44, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 15, backgroundColor: 'rgba(255,255,255,0.05)' },
  row2: { flexDirection: 'row', gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  chip: { height: 32, borderRadius: 8, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipLabel: { fontSize: 12, fontWeight: '600' },
  side: { flex: 1, minWidth: 0, gap: 8, padding: 12, borderRadius: 10, borderWidth: 1 },
  sideName: { fontSize: 14, fontWeight: '600', lineHeight: 18 },
  label2: { fontSize: 13, fontWeight: '600' },
  openSeat: { width: 48, height: 48, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.4)', alignItems: 'center', justifyContent: 'center' },
  ideaSide: { flex: 1, minWidth: 0, alignItems: 'center', borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  listRow: { paddingVertical: 12 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepIcon: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  match: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 12, paddingTop: 12 },
});
