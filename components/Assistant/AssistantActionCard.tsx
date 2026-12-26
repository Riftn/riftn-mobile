/**
 * The assistant's confirm card (same as the web one). The assistant never
 * acts on its own: for "react ❤️ to every post by @jules", "follow @x" or
 * reading your chats it offers this card, and one tap does it as you.
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import PageContentSkeleton from '../common/PageContentSkeleton';
import { useTranslation } from 'react-i18next';
import { QueryClientContext } from '@tanstack/react-query';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getAvatarUrl } from '../../libs/misc';
import { openInApp } from '../../libs/links.utils';
import { POST_REACTIONS, reactionMeta, type PostReaction } from '../../libs/reactions';
import { lockedMediaUri } from '../../libs/dmLocked';
import { gapLabel } from '../../libs/post-spacing';
import { appLocale } from '../../libs/date.util';
import { NavigationContext } from '@react-navigation/native';
import { ScreenNames } from '../../navigation/ScreenNames';
import {
  cancelAssistantAction,
  confirmAssistantAction,
  getAssistantAction,
  type AssistantAction,
  type AssistantActionPerson,
} from '../../services/assistantActions.service';
import { avatarRadius } from "../../libs/avatar-shape";
import { personName, personHandle } from "../../libs/person-name";
import { errorLine } from "../../libs/friendly-error";

type Choice = PostReaction | 'fitting';

const REQUEST_CATEGORY_KEYS = {
  ui_ux: 'features.uiUx',
  performance: 'features.performance',
  new_feature: 'features.newFeature',
  bug_fix: 'features.bugFix',
  integration: 'features.integration',
  other: 'features.other',
} as const;

function Person({ person }: { person: AssistantActionPerson }) {
  const url = person.avatar ? getAvatarUrl(person.avatar, 64) : undefined;
  return (
    <View style={s.person}>
      {url ? (
        <Image source={{ uri: url }} style={s.avatar} />
      ) : (
        <View style={[s.avatar, s.avatarEmpty]}>
          <Text style={s.avatarText}>{(person.username || '?').slice(0, 2).toUpperCase()}</Text>
        </View>
      )}
      <Text style={s.name} numberOfLines={1}>{personHandle(person, personName(person))}</Text>
    </View>
  );
}

const PLAN_DATE_OPTIONS = { weekday: 'short', day: 'numeric', month: 'short' } as const;
const PLAN_TIME_OPTIONS = { hour: 'numeric', minute: '2-digit' } as const;
const PLAN_TEXT_STYLE = { flex: 1, minWidth: 0 } as const;

/** "Wed, Nov 26, 3:00 PM" in the phone's own time zone, or "Straight away". */
function planTime(at: string | null, t: (k: string, o?: Record<string, unknown>) => string): string {
  if (!at) return t('assistantCards.straightAway', { defaultValue: 'Straight away' });
  const d = new Date(at);
  const locale = appLocale() ?? undefined;
  return `${d.toLocaleDateString(locale, PLAN_DATE_OPTIONS)}, ${d.toLocaleTimeString(locale, PLAN_TIME_OPTIONS)}`;
}

/** The posts a schedule card will make, in order, each with its time. */
const PlanList = React.memo(function PlanList({ items }: { items: NonNullable<AssistantAction['preview']['items']> }) {
  const { t } = useTranslation();
  // Date formatting is slow on Hermes and a card can list dozens of posts, so
  // the labels are worked out once per plan, not on every render of the card.
  const times = useMemo(() => items.map((item) => planTime(item.at, t)), [items, t]);
  return (
    <View style={s.plan}>
      {items.map((item, i) => {
        const uri = item.photo ? lockedMediaUri(item.photo) : undefined;
        return (
          <View key={i} style={s.planRow}>
            {uri ? <Image source={{ uri }} style={s.planThumb} /> : (
              <View style={[s.planThumb, s.planNum]}><Text style={s.avatarText}>{i + 1}</Text></View>
            )}
            <View style={PLAN_TEXT_STYLE}>
              <Text style={s.planWhen}>{times[i]}</Text>
              <Text style={s.muted} numberOfLines={1}>{item.text || t('assistantCards.photoOnly', { defaultValue: 'Photo, no text' })}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
});

export default function AssistantActionCard({ actionId, initial }: { actionId: string; initial?: AssistantAction }) {
  const { t } = useTranslation();
  const [action, setAction] = useState<AssistantAction | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const navigation = useContext(NavigationContext);
  const openPlanned = () => navigation?.navigate(ScreenNames.Planned as never);
  const poll = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A request that lands after the card is gone must not start the next poll:
  // the cleanup below has already run, so nothing would ever stop that chain.
  const alive = useRef(true);
  // Bare renders (state gallery, tests) have no query client.
  const queryClient = useContext(QueryClientContext);
  const ranHere = useRef(false);

  // Once a card this screen confirmed has finished, the posts and profiles
  // behind it still hold their old likes and follows. Refetch them so the
  // hearts fill in, instead of looking like nothing happened.
  const settle = useCallback((next: AssistantAction | null) => {
    if (!ranHere.current || next?.status !== 'done') return;
    ranHere.current = false;
    if (next.kind === 'react' || next.kind === 'follow' || next.kind === 'unfollow') {
      void queryClient?.invalidateQueries();
    }
  }, [queryClient]);

  const load = useCallback(async () => {
    try {
      const next = await getAssistantAction(actionId);
      if (!alive.current) return;
      setAction(next);
      settle(next);
      setError(null);
      if (next?.status === 'running') poll.current = setTimeout(load, 1200);
    } catch {
      if (!alive.current) return;
      setError(t('assistantCards.loadFailed', { defaultValue: 'This card could not be loaded. Sign in, or ask again.' }));
    }
  }, [actionId, t, settle]);

  useEffect(() => {
    alive.current = true;
    if (!initial) load();
    return () => {
      alive.current = false;
      if (poll.current) clearTimeout(poll.current);
    };
  }, [load, initial]);

  if (error && !action) return <View style={s.card}><Text style={s.muted}>{error}</Text></View>;
  if (!action) return <View style={s.card}><PageContentSkeleton section count={2} style={{ paddingHorizontal: 0, paddingVertical: 0 }} /></View>;

  const { kind, status, preview, result } = action;
  const draft = kind === 'request_post' ? preview.draft : undefined;
  const postedRequestId = result?.requestId;
  const count = preview.count ?? 0;
  const picked: Choice = choice || ((preview.choice as Choice) ?? 'like');

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await confirmAssistantAction(
        action.id,
        kind === 'request_post' ? { requestPost: true } : kind === 'react' ? { reaction: picked } : {},
      );
      ranHere.current = true;
      setAction(next);
      settle(next);
      if (next?.status === 'running' && alive.current) poll.current = setTimeout(load, 1200);
    } catch (e: any) {
      setError(errorLine(e, t('assistantCards.failed', { defaultValue: 'That did not work. Try again.' })));
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    setBusy(true);
    try {
      setAction(await cancelAssistantAction(action.id));
    } catch {
      // Leave the card as it was.
    } finally {
      setBusy(false);
    }
  };

  const title =
    kind === 'react'
      ? count === 1
        ? t('assistantCards.reactOne', { defaultValue: 'React to 1 post' })
        : t('assistantCards.reactMany', { count, defaultValue: 'React to {{count}} posts' })
      : kind === 'follow'
        ? t('assistantCards.follow', { count, defaultValue: 'Follow {{count}}' })
        : kind === 'unfollow'
          ? t('assistantCards.unfollow', { count, defaultValue: 'Unfollow {{count}}' })
          : kind === 'request_post'
            ? t('assistantCards.requestDraft', { defaultValue: 'Public request draft' })
            : kind === 'schedule_posts'
            ? count === 1
              ? t('assistantCards.planOne', { defaultValue: 'Plan 1 post' })
              : t('assistantCards.planMany', { count, defaultValue: 'Plan {{count}} posts' })
            : kind === 'post_spacing'
            ? preview.gapMinutes
              ? t('assistantCards.spacingOn', { gap: gapLabel(preview.gapMinutes, t), defaultValue: 'Space out my posts: {{gap}} apart' })
              : t('assistantCards.spacingOff', { defaultValue: 'Stop spacing out my posts?' })
            : preview.allow
            ? t('assistantCards.allowChats', { defaultValue: 'Let the assistant read your chats?' })
            : t('assistantCards.stopChats', { defaultValue: 'Stop the assistant reading your chats?' });
  const confirmLabel =
    kind === 'react'
      ? t('assistantCards.confirmReact', { defaultValue: 'React' })
      : kind === 'follow'
        ? t('assistantCards.confirmFollow', { defaultValue: 'Follow' })
        : kind === 'unfollow'
          ? t('assistantCards.confirmUnfollow', { defaultValue: 'Unfollow' })
          : kind === 'request_post'
            ? t('assistantCards.postRequest', { defaultValue: 'Post to Build' })
            : kind === 'schedule_posts'
            ? t('assistantCards.confirmPlan', { defaultValue: 'Plan them' })
            : kind === 'post_spacing'
            ? preview.gapMinutes
              ? t('assistantCards.confirmSpacingOn', { defaultValue: 'Turn on' })
              : t('assistantCards.confirmSpacingOff', { defaultValue: 'Turn off' })
            : preview.allow
            ? t('assistantCards.confirmAllow', { defaultValue: 'Allow' })
            : t('assistantCards.confirmStop', { defaultValue: 'Stop' });
  const total = result?.total ?? count;
  const done = result?.done ?? 0;

  return (
    <View style={s.card} testID={`assistant-card-${kind}`}>
      <Text style={s.title}>{title}</Text>

      {draft && (
        <View style={s.draft}>
          <Text style={s.muted}>{t(REQUEST_CATEGORY_KEYS[draft.category])}</Text>
          <Text style={s.name}>{draft.title}</Text>
          <Text style={s.body}>{draft.description}</Text>
          {!!preview.duplicates?.length && status === 'pending' && (
            <View style={s.draft}>
              <Text style={s.muted}>{t('assistantCards.possibleDuplicates', { defaultValue: 'Possible duplicates' })}</Text>
              {preview.duplicates.map((request) => (
                <Text key={request.id} accessibilityRole="link" style={s.link}
                  onPress={() => void openInApp(`https://riftn.com/build?request=${encodeURIComponent(request.id)}`)}>
                  {request.title}
                </Text>
              ))}
            </View>
          )}
        </View>
      )}

      {kind === 'react' && !!preview.author && <Person person={preview.author} />}
      {kind === 'react' && !!preview.alreadyReacted && (
        <Text style={s.muted}>
          {t('assistantCards.skipsAlready', { count: preview.alreadyReacted, defaultValue: 'Skips {{count}} you already reacted to' })}
        </Text>
      )}
      {(kind === 'follow' || kind === 'unfollow') && (preview.people || []).map((p) => <Person key={p.address} person={p} />)}
      {kind === 'schedule_posts' && !!preview.items?.length && <PlanList items={preview.items} />}
      {kind === 'schedule_posts' && status === 'pending' && (
        <Text style={s.body}>{t('assistantCards.planWhy', { defaultValue: 'Each one waits in Planned, where you can move or cancel it.' })}</Text>
      )}
      {kind === 'post_spacing' && status === 'pending' && (
        <Text style={s.body}>
          {preview.gapMinutes
            ? t('assistantCards.spacingWhy', { gap: gapLabel(preview.gapMinutes, t), defaultValue: 'Every post you make without a time waits {{gap}} after your last one.' })
            : t('assistantCards.spacingOffWhy', { defaultValue: 'Posts go out as soon as you send them again.' })}
        </Text>
      )}
      {kind === 'chat_access' && preview.allow && (
        <Text style={s.body}>
          {t('assistantCards.allowChatsWhy', {
            defaultValue: 'Only you see what it reads. Direct chats only, and end-to-end encrypted ones stay private. Ask it to stop any time.',
          })}
        </Text>
      )}

      {kind === 'react' && status === 'pending' && (
        <View style={s.chips} accessibilityRole="radiogroup" accessibilityLabel={t('assistantCards.pickReaction', { defaultValue: 'Pick a reaction' })}>
          {[...POST_REACTIONS, 'fitting' as const].map((c) => {
            const selected = picked === c;
            const label = c === 'fitting' ? t('assistantCards.fitting', { defaultValue: 'Fitting' }) : reactionMeta(c).label;
            return (
              <TouchableOpacity
                key={c}
                onPress={() => setChoice(c)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={label}
                style={[s.chip, selected ? s.chipOn : s.chipIdle]}
              >
                <Text style={c === 'fitting' ? s.chipWord : s.chipEmoji}>{c === 'fitting' ? label : reactionMeta(c).emoji}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {status === 'running' && (
        <View style={{ gap: 6 }}>
          <View style={s.track}>
            <View style={[s.fill, { width: `${total ? Math.round((done / total) * 100) : 10}%` }]} />
          </View>
          <Text style={s.muted}>{t('assistantCards.progress', { done, total, defaultValue: '{{done}} of {{total}}' })}</Text>
        </View>
      )}
      {status === 'done' && kind === 'request_post' && postedRequestId && (
        <View style={s.doneRow}>
          <Ionicons name="checkmark" size={14} color="rgba(255,255,255,0.85)" />
          <Text accessibilityRole="link" style={s.link}
            onPress={() => void openInApp(`https://riftn.com/build?request=${encodeURIComponent(postedRequestId)}`)}>
            {t('assistantCards.viewPostedRequest', { defaultValue: 'View posted request' })}
          </Text>
        </View>
      )}
      {status === 'done' && kind === 'schedule_posts' && (
        <View style={s.doneRow}>
          <Ionicons name="checkmark" size={14} color="rgba(255,255,255,0.85)" />
          <Text accessibilityRole="link" style={s.link} onPress={openPlanned}>
            {result?.failed
              ? t('assistantCards.donePlanSome', { count: result?.ok ?? 0, failed: result.failed, defaultValue: 'Planned {{count}}, {{failed}} could not be made. See Planned' })
              : t('assistantCards.donePlan', { count: result?.ok ?? 0, defaultValue: 'Planned {{count}}. See Planned' })}
          </Text>
        </View>
      )}
      {status === 'done' && kind !== 'request_post' && kind !== 'schedule_posts' && (
        <View style={s.doneRow}>
          <Ionicons name="checkmark" size={14} color="rgba(255,255,255,0.85)" />
          <Text style={s.body}>
            {kind === 'react'
              ? t('assistantCards.doneReact', { count: result?.added ?? 0, defaultValue: 'Reacted to {{count}} posts' })
              : kind === 'post_spacing'
                ? result?.gapMinutes
                  ? t('assistantCards.doneSpacingOn', { defaultValue: 'Your posts are now spaced out' })
                  : t('assistantCards.doneSpacingOff', { defaultValue: 'Your posts go out right away again' })
              : kind === 'chat_access'
                ? result?.allowed
                  ? t('assistantCards.doneAllow', { defaultValue: 'Allowed. Ask your question again.' })
                  : t('assistantCards.doneStop', { defaultValue: 'Stopped. It can no longer read your chats.' })
                : t('assistantCards.doneFollow', { count: result?.ok ?? 0, defaultValue: 'Done for {{count}}' })}
            {kind === 'react' && result?.used ? ` ${Object.keys(result.used).map((r) => reactionMeta(r as PostReaction)?.emoji).join(' ')}` : ''}
          </Text>
        </View>
      )}
      {status === 'expired' && <Text style={s.muted}>{t('assistantCards.expired', { defaultValue: 'This card expired. Ask again.' })}</Text>}
      {status === 'cancelled' && <Text style={s.muted}>{t('assistantCards.cancelled', { defaultValue: 'Cancelled' })}</Text>}
      {status === 'done' && kind === 'react' && (result?.added ?? 0) < total && (
        <Text style={s.muted}>{t('assistantCards.progress', { done: result?.added ?? 0, total })}{!!result?.failed && ' · ' + t('assistantCards.failed')}</Text>
      )}
      {status === 'failed' && <Text style={s.muted}>{t('assistantCards.failed', { defaultValue: 'That did not work. Try again.' })}</Text>}
      {!!error && status === 'pending' && <Text style={s.muted}>{error}</Text>}

      {status === 'pending' && (
        <View style={s.row}>
          <TouchableOpacity onPress={confirm} disabled={busy} style={[s.btn, s.primary, busy && { opacity: 0.6 }]} accessibilityRole="button">
            {busy ? <ActivityIndicator color="#000" /> : <Text style={s.primaryText}>{confirmLabel}</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={cancel} disabled={busy} style={[s.btn, s.ghost]} accessibilityRole="button">
            <Text style={s.ghostText}>{t('assistantCards.cancel', { defaultValue: 'Not now' })}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { marginTop: 8, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', backgroundColor: 'rgba(255,255,255,0.06)', padding: 12, gap: 10, alignSelf: 'stretch' },
  title: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  body: { color: 'rgba(255,255,255,0.75)', fontSize: 12, lineHeight: 17, flexShrink: 1 },
  draft: { gap: 6 },
  link: { color: '#FFFFFF', fontSize: 12, textDecorationLine: 'underline' },
  muted: { color: 'rgba(255,255,255,0.55)', fontSize: 12 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 28, height: 28, borderRadius: avatarRadius(28)},
  avatarEmpty: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: 'rgba(255,255,255,0.7)', fontSize: 10 },
  name: { color: 'rgba(255,255,255,0.92)', fontSize: 14, flexShrink: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minWidth: 36, height: 36, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center' },
  chipOn: { borderColor: 'rgba(255,255,255,0.92)', borderWidth: 2, backgroundColor: 'rgba(255,255,255,0.22)', transform: [{ scale: 1.08 }] },
  // Opacity carries the pick: theme colour remapping can flatten a border.
  chipIdle: { opacity: 0.5 },
  chipEmoji: { fontSize: 17 },
  chipWord: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.8)' },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  row: { flexDirection: 'row', gap: 8 },
  btn: { alignItems: 'center', justifyContent: 'center', height: 38, borderRadius: 10, paddingHorizontal: 16 },
  primary: { flex: 1, backgroundColor: '#FFFFFF' },
  primaryText: { color: '#000000', fontSize: 14, fontWeight: '600' },
  ghost: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  ghostText: { color: 'rgba(255,255,255,0.85)', fontSize: 14 },
  plan: { gap: 8 },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  planThumb: { width: 40, height: 40, borderRadius: 8 },
  planNum: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  planWhen: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
});
