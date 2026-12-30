/**
 * Supabase-side notifications, on mobile
 * ======================================
 * Some of Riftn's notifications are not written by the Riftn API at all. Bounty
 * applications and submissions, store orders, fraction offers, community joins
 * and stage alerts are all fanned into the Supabase `custom_notifications`
 * table by database triggers. Web's bell reads both sources and merges them.
 * This app has only ever paged the API, so a mobile-only account was never told
 * about any of them — see the header of `hooks/useStageAlerts.ts`, which worked
 * around the same gap for one type by watching `audio_spaces` instead.
 *
 * ── Why a plain fetch and not realtime ──
 *
 * The table's SELECT policy is
 * `lower(recipient_address) = get_request_wallet_address()`, and that function
 * reads a request header. A websocket cannot send one, so a realtime
 * subscription reports itself SUBSCRIBED and silently emits nothing. A REST
 * read can send the header, which is what `withWalletHeader` is for, so these
 * rows arrive on refresh and on focus rather than live. That is the same trade
 * web makes.
 *
 * ── The `custom_` id prefix ──
 *
 * Merged rows carry `custom_<uuid>` as their `_id`, exactly as web does. It is
 * load-bearing: the bell's mark-read and clear paths route on that prefix to
 * decide whether to PATCH the Riftn API or update Supabase, and an id that is
 * ambiguous between the two sources would send the write to the wrong place.
 */

import i18n from "../i18n";
import { notificationCelebration } from "./notification-content";
import { supabase } from "../services/supabase";
import { getAccountSummaries } from "../services/user.service";
import { withWalletHeader } from "./supabase-wallet-client";
import type { NotificationItem } from "../services/user.service";
import { stageLiveSentence, stageReminderSentence } from "./stage-notifications";
import { personName } from "../libs/person-name";

/** Rows older than this are not worth merging into a bell that pages 30 at a time. */
const CUSTOM_NOTIFICATION_LIMIT = 30;

/** One-tap reactions, read apart from the rows that say something. */
export const CUSTOM_LIKE_TYPES = [
  "feature_request_like", "feature_request_comment_like",
  "generation_like", "generation_comment_like",
  "governance_like", "governance_comment_like",
];

export const CUSTOM_ID_PREFIX = "custom_";

export const isCustomNotificationId = (id: string): boolean =>
  id.startsWith(CUSTOM_ID_PREFIX);

/** Strip the prefix back off to get the Supabase row's uuid. */
export const customRowId = (id: string): string =>
  id.slice(CUSTOM_ID_PREFIX.length);

interface CustomNotificationRow {
  id: string;
  recipient_address: string;
  actor_address: string;
  actor_username: string | null;
  actor_avatar: string | null;
  type: string;
  content: string;
  reference_id: string | null;
  reference_title: string | null;
  /** The comment a row is about, where its type has one. */
  reference_comment_id: string | null;
  read: boolean;
  created_at: string;
}

/**
 * A merged row, plus the two reference fields the API shape has no home for.
 * Kept as extra properties rather than shoehorned into `tokenId`/`tokenTitle`,
 * which mean something specific (a post) that these rows are not.
 */
export type CustomNotificationItem = NotificationItem & {
  customReferenceId?: string;
  customReferenceTitle?: string;
  /** The comment inside the referenced thing, for rows that name one. */
  customCommentId?: string;
  /** A private community join request (not a finished join): Accept / Decline on the row. */
  customJoinRequest?: boolean;
};


/**
 * Address → profile, resolved once per session.
 *
 * The rows a database trigger writes — community joins, feature-request
 * likes, governance votes, bounty applications — carry an actor ADDRESS and
 * nothing else. Postgres holds no profile table, so there is no handle for
 * the trigger to put in `actor_username` and no avatar path for
 * `actor_avatar`. Left alone the row reads "0x9324…1937 requested to join
 * your community" beside an empty circle, which names nobody the recipient
 * can act on.
 *
 * One batch lookup fills both. The cache avoids re-asking for the same wallet
 * on every focus without a throttle-exhausting request fan-out.
 */
const actorProfileCache = new Map<string, { username: string | null; avatar: string | null }>();

/** Fill the cache for every actor on this page the trigger left anonymous. Never throws. */
async function resolveMissingActors(rows: CustomNotificationRow[]): Promise<void> {
  const pending = [
    ...new Set(
      rows
        .filter((row) => !row.actor_username?.trim() && !!row.actor_address)
        .map((row) => row.actor_address.toLowerCase())
        .filter((address) => !actorProfileCache.has(address)),
    ),
  ];
  if (pending.length === 0) return;

  try {
    const users = await getAccountSummaries(pending);
    const byAddress = new Map(users.map((user) => [user.address.toLowerCase(), user]));
    for (const address of pending) {
      const user = byAddress.get(address);
      actorProfileCache.set(address, {
        username: user?.username || null,
        avatar: user?.avatarImageUrl || null,
      });
    }
  } catch {
    // Leave misses uncached after a request failure so a focus refresh retries.
  }
}

/**
 * The sentence a community row renders, matching web's
 * `lib/community-notifications` word for word.
 *
 * A join stores the predicate ("joined your community"), so the actor's name
 * in front of it is enough. A mention or an @here stores the chat message
 * instead, which prefixed with a name read as "alice hey @bob" — the message
 * belongs under the sentence, not in place of it.
 */
const composeCommunityContent = (row: CustomNotificationRow, actor: string): string => {
  const community = row.reference_title?.trim();
  const named = !!community;
  const values = { name: actor, community };
  const line = (key: string, fallback: string): string => {
    const translated = i18n.t(key, { ...values, defaultValue: fallback });
    const text = translated && translated !== key ? translated : fallback;
    return text.replace(/\{\{(\w+)\}\}/g, (_m: string, name: string) => (values as Record<string, string | undefined>)[name] ?? "");
  };

  if (row.type === "community_join") {
    const requested = row.content?.trim().toLowerCase() === "requested to join your community";
    if (requested) {
      return named
        ? line("notifications.community.requestedNamed", "{{name}} asked to join “{{community}}”")
        : line("notifications.community.requested", "{{name}} asked to join your community");
    }
    return named
      ? line("notifications.community.joinedNamed", "{{name}} joined “{{community}}”")
      : line("notifications.community.joined", "{{name}} joined your community");
  }

  const headline = row.type === "community_here"
    ? (named
        ? line("notifications.community.hereNamed", "{{name}} messaged everyone in “{{community}}”")
        : line("notifications.community.here", "{{name}} messaged everyone in the community"))
    : (named
        ? line("notifications.community.mentionedNamed", "{{name}} mentioned you in “{{community}}”")
        : line("notifications.community.mentioned", "{{name}} mentioned you in a community"));

  const message = row.content?.trim();
  return message ? `${headline}\n“${message}”` : headline;
};

const COMMUNITY_TYPES = new Set(["community_join", "community_mention", "community_here"]);
/**
 * Compose the sentence the row renders.
 *
 * These rows store a bare predicate ("applied to your bounty") because web
 * renders the actor's name beside it. This screen prints `content` verbatim, so
 * an unprefixed row would read as though it had no subject. Naming the bounty
 * matters too: a poster with several open ones cannot act on "someone applied".
 */
/**
 * Rows whose `content` is not a predicate.
 *
 * The fallback below prints `${actor} ${content}`, which only reads as English
 * for the rows that store a bare verb phrase. A feature-request like stores an
 * empty string (rendering a lone name), a comment stores the comment text
 * (rendering "alice for sure, should be this week"), and a stage stores nothing
 * at all. These carry the sentence instead, matching web word for word.
 */
const composeReferenceContent = (row: CustomNotificationRow, actor: string): string | null => {
  const title = row.reference_title?.trim();
  const sentence = (named: string, unnamed: string): string =>
    String(i18n.t(title ? `notifications.custom.${named}` : `notifications.custom.${unnamed}`, { name: actor, title }));
  if (row.type.startsWith('generation_')) {
    const fallback = row.type === 'generation_like' ? '{{name}} reacted to your generation' : row.type === 'generation_comment_like' ? '{{name}} reacted to your comment' : row.type === 'generation_reply' ? '{{name}} replied to your comment' : '{{name}} commented on your generation';
    return String(i18n.t(`creator.gallery.notifications.${row.type}`, { name: actor, defaultValue: fallback }));
  }
  switch (row.type) {
    case "feature_request_like":
      return sentence('featureLikeNamed', 'featureLike');
    case "feature_request_comment":
      return sentence('featureCommentNamed', 'featureComment');
    case "feature_request_reply":
      return sentence('featureReplyNamed', 'featureReply');
    case "feature_request_mention":
      return sentence('featureMentionNamed', 'featureMention');
    case "feature_request_new":
      return sentence('featureNewNamed', 'featureNew');
    case "feature_request_activity":
      return sentence('featureActivityNamed', 'featureActivity');
    case "governance_vote":
      return sentence('governanceVoteNamed', 'governanceVote');
    case "governance_comment":
      return sentence('governanceCommentNamed', 'governanceComment');
    case "governance_reply":
      return sentence('governanceReplyNamed', 'governanceReply');
    case "stage_live":
      return stageLiveSentence(actor, title);
    case "stage_reminder":
      return stageReminderSentence(title);
    case "debate_challenge":
      return String(i18n.t('notifications.custom.debateChallenge', { name: actor, title, defaultValue: '{{name}} challenged you to a debate: “{{title}}”' }));
    case "debate_accepted":
      return String(i18n.t('notifications.custom.debateAccepted', { name: actor, title, defaultValue: '{{name}} accepted your debate: “{{title}}”. Open the Stage.' }));
    // An app's own words, under its name. reference_title is the page it
    // opens, not a title, so it is never quoted.
    case "miniapp":
      return `${actor}: ${row.content}`;
    case "store_order":
      return sentence('storeOrderNamed', 'storeOrder');
    case "feature_request_comment_like":
      return String(i18n.t(title ? 'notifications.custom.featureCommentLikeNamed' : 'notifications.custom.featureCommentLike', {
        name: actor, title,
        defaultValue: title ? '{{name}} liked your comment on “{{title}}”' : '{{name}} liked your comment on a request',
      }));
    case "governance_comment_like":
      return String(i18n.t(title ? 'notifications.custom.governanceCommentLikeNamed' : 'notifications.custom.governanceCommentLike', {
        name: actor, title,
        defaultValue: title ? '{{name}} liked your comment on “{{title}}”' : '{{name}} liked your comment on a proposal',
      }));
    case "feature_request_status": {
      const state = row.content?.trim();
      if (state === 'shipped') return notificationCelebration(i18n.t, 'notifications.custom.featureShipped', { title: title ?? '', defaultValue: 'Your request “{{title}}” shipped' });
      if (state === 'shipped_liked') return notificationCelebration(i18n.t, 'notifications.custom.featureShippedLiked', { title: title ?? '', defaultValue: 'A request you liked shipped: “{{title}}”' });
      return String(i18n.t('notifications.custom.featureQueued', { title: title ?? '', defaultValue: 'Your request “{{title}}” is queued to be built' }));
    }
    case "governance_result": {
      const state = row.content?.trim() ?? '';
      const passed = state.startsWith('passed');
      if (state.endsWith('_voted')) {
        return passed
          ? String(i18n.t('notifications.custom.governanceVotedPassed', { title: title ?? '', defaultValue: 'A proposal you voted on passed: “{{title}}”' }))
          : String(i18n.t('notifications.custom.governanceVotedRejected', { title: title ?? '', defaultValue: 'A proposal you voted on did not pass: “{{title}}”' }));
      }
      return passed
        ? notificationCelebration(i18n.t, 'notifications.custom.governancePassed', { title: title ?? '', defaultValue: 'Your proposal “{{title}}” passed' })
        : String(i18n.t('notifications.custom.governanceRejected', { title: title ?? '', defaultValue: 'Your proposal “{{title}}” did not pass' }));
    }
    default:
      // DAO rows store a whole sentence ("Your DAO proposal was not
      // accepted."), so a name in front of it read as nonsense. The proposal's
      // title goes after it, as web shows it.
      if (row.type.startsWith('dao_') && row.content?.trim()) {
        return title ? `${row.content.trim()}\n“${title}”` : row.content.trim();
      }
      return null;
  }
};

const composeContent = (row: CustomNotificationRow, resolvedUsername?: string | null): string => {
  const actor =
    personName({ username: row.actor_username }, '') || personName({ username: resolvedUsername });
  if (COMMUNITY_TYPES.has(row.type)) return composeCommunityContent(row, actor);
  const composed = composeReferenceContent(row, actor);
  if (composed) return composed;
  // Someone signed up through the reader's invite link.
  if (row.type === 'affiliate_joined') return String(i18n.t('notifications.custom.affiliateJoined', { name: actor }));
  const bounty = row.type === 'work_application' ? 'bountyApplied'
    : row.type === 'work_submission' ? 'bountySubmitted'
    : row.type === 'work_application_reply' ? 'bountyReply' : null;
  if (bounty) {
    const title = row.reference_title?.trim();
    return String(i18n.t(`notifications.custom.${bounty}${title ? 'Named' : ''}`, { name: actor, title }));
  }
  const predicate = row.content?.trim();
  if (!predicate) return String(i18n.t('notifications.custom.sentNotification', { name: actor }));
  const sentence = `${actor} ${predicate}`;
  return sentence;
};

/** Fraction and remix notifications link to a post by its numeric ID. */
const referencedPost = (row: Pick<CustomNotificationRow, 'type' | 'reference_id'>): number | undefined =>
  (row.type === 'remix' || row.type?.startsWith('fraction_')) && /^[1-9]\d{0,14}$/.test(row.reference_id ?? '')
    ? Number(row.reference_id)
    : undefined;

export async function countCustomUnread(wallet: string): Promise<number> {
  const { count, error } = await withWalletHeader(
    supabase.from("custom_notifications").select("id", { count: "exact", head: true })
      .eq("recipient_address", wallet.toLowerCase()).eq("read", false),
    wallet,
  );
  if (error || count == null) throw error ?? new Error("Missing unread count");
  return count;
}

const toNotificationItem = (row: CustomNotificationRow): CustomNotificationItem => {
  const resolved = actorProfileCache.get(row.actor_address?.toLowerCase() || "");
  return {
    _id: `${CUSTOM_ID_PREFIX}${row.id}`,
    address: row.recipient_address,
    type: row.type as NotificationItem["type"],
    category: "engagement" as NotificationItem["category"],
    content: composeContent(row, resolved?.username),
    read: row.read,
    createdAt: row.created_at,
    updatedAt: row.created_at,
    actorAddress: row.actor_address,
    actorUsername: row.actor_username || resolved?.username || undefined,
    actorAvatar: row.actor_avatar || resolved?.avatar || undefined,
    ...(referencedPost(row) ? { tokenId: referencedPost(row) } : {}),
    ...(row.reference_id ? { customReferenceId: row.reference_id } : {}),
    ...(row.reference_title ? { customReferenceTitle: row.reference_title } : {}),
    ...(row.reference_comment_id ? { customCommentId: row.reference_comment_id } : {}),
    ...(row.type === "community_join" && row.content?.trim().toLowerCase() === "requested to join your community" ? { customJoinRequest: true } : {}),
  };
};

/**
 * The most recent Supabase-side notifications for this wallet.
 *
 * Never throws: the bell's own rows are the important ones, and a failure here
 * must not empty a list that the API answered perfectly well.
 */
export async function fetchCustomNotifications(
  walletAddress: string | null | undefined,
  unreadOnly = false,
): Promise<CustomNotificationItem[]> {
  if (!walletAddress) return [];
  try {
    // Likes come in bursts: dozens on one evening filled the whole page and
    // every reply and status change dropped off the bell. They get a page of
    // their own, so they can only push out other likes.
    const page = (likes: boolean) => {
      const query = supabase
        .from("custom_notifications")
        .select("*")
        // The header drives RLS; this filter is belt-and-braces alongside it.
        .eq("recipient_address", walletAddress.toLowerCase());
      const kind = likes ? query.in("type", CUSTOM_LIKE_TYPES) : query.not("type", "in", `(${CUSTOM_LIKE_TYPES.join(",")})`);
      return withWalletHeader(
        (unreadOnly ? kind.eq("read", false) : kind)
          .order("created_at", { ascending: false })
          .limit(CUSTOM_NOTIFICATION_LIMIT),
        walletAddress,
      );
    };
    const answers = await Promise.all([page(false), page(true)]);
    const failed = answers.find((answer) => answer.error);
    if (failed) throw failed.error;
    const rows = answers
      .flatMap((answer) => (answer.data as CustomNotificationRow[] | null) || [])
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    await resolveMissingActors(rows);
    return rows.map(toNotificationItem);
  } catch (e) {
    console.warn("[custom-notifications] fetch failed", e);
    if (unreadOnly) throw e;
    return [];
  }
}

export async function fetchRequestNotificationPage(
  walletAddress: string | null | undefined,
  types: readonly string[],
  size: number,
  before?: Pick<NotificationItem, "_id" | "createdAt">,
): Promise<CustomNotificationItem[]> {
  if (!walletAddress) return [];
  const query = supabase
    .from("custom_notifications")
    .select("*")
    .eq("recipient_address", walletAddress.toLowerCase())
    .in("type", types)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(size);
  if (before) {
    const id = customRowId(before._id);
    const createdAt = before.createdAt;
    query.or(`created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.lt.${id})`);
  }
  const { data, error } = await withWalletHeader(query, walletAddress);
  if (error) throw error;
  const rows = (data as CustomNotificationRow[] | null) || [];
  await resolveMissingActors(rows);
  return rows.map(toNotificationItem);
}

/** Chosen rows, however old, by their `custom_` ids: the ones put aside for later. */
export async function fetchCustomNotificationsById(
  walletAddress: string | null | undefined,
  ids: readonly string[],
): Promise<CustomNotificationItem[]> {
  if (!walletAddress || ids.length === 0) return [];
  const { data, error } = await withWalletHeader(
    supabase
      .from("custom_notifications")
      .select("*")
      .eq("recipient_address", walletAddress.toLowerCase())
      .in("id", ids.map(customRowId)),
    walletAddress,
  );
  if (error) throw error;
  const rows = (data as CustomNotificationRow[] | null) || [];
  await resolveMissingActors(rows);
  return rows.map(toNotificationItem);
}

/** Mark one Supabase-side notification read. Fire-and-forget, like the API twin. */
export async function markCustomNotificationRead(
  notificationId: string,
  walletAddress: string | null | undefined,
): Promise<void> {
  if (!walletAddress) return;
  const { error } = await withWalletHeader(
    supabase
      .from("custom_notifications")
      .update({ read: true })
      .eq("id", customRowId(notificationId))
      .eq("recipient_address", walletAddress.toLowerCase()),
    walletAddress,
  );
  if (error) throw error;
}

/**
 * Mark every unread Supabase-side row read for this wallet.
 *
 * The bell's "Mark all read" used to reach only the Riftn API, so these rows
 * stayed unread in the table and came back lit on the next app open, which
 * read as some notifications flipping back to unread at random. Web's bell
 * does both writes; this is the second one.
 */
export async function markAllCustomNotificationsRead(
  walletAddress: string | null | undefined,
): Promise<void> {
  if (!walletAddress) return;
  const { error } = await withWalletHeader(
    supabase
      .from("custom_notifications")
      .update({ read: true })
      .eq("recipient_address", walletAddress.toLowerCase())
      .eq("read", false),
    walletAddress,
  );
  if (error) throw error;
}
