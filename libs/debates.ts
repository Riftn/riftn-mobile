/**
 * Debates board data (riftn.com/debates). Same as web src/lib/debates.ts.
 *
 * Tables and rules live in riftn-web supabase/migrations/20261130200000_debates_board.sql.
 * Reads are public; every write is an RPC that takes the caller from the
 * signed wallet header, so each call goes through withWalletHeader.
 */
import { supabase } from '../services/supabase';
import { withWalletHeader } from './supabase-wallet-client';

export type DebateSide = 'a' | 'b';
export type VolunteerSide = DebateSide | 'mod';

export interface Debate {
  id: string;
  title: string;
  side_a: string;
  side_b: string;
  creator_wallet: string;
  creator_username: string | null;
  moderator: boolean;
  time_limit_minutes: number | null;
  audience_votes: boolean;
  created_at: string;
  active_at: string;
}

export interface DebateVolunteer {
  debate_id: string;
  wallet: string;
  username: string | null;
  avatar: string | null;
  side: VolunteerSide;
  created_at: string;
}

export interface DebateMatch {
  id: string;
  debate_id: string;
  a_wallet: string;
  a_username: string | null;
  a_avatar: string | null;
  b_wallet: string;
  b_username: string | null;
  b_avatar: string | null;
  mod_wallet: string | null;
  mod_username: string | null;
  mod_avatar: string | null;
  challenger_wallet: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  space_id: string | null;
  starts_at: string | null;
  created_at: string;
}

export interface DebateVote { match_id: string; wallet: string; side: DebateSide }

export interface DebateBoard {
  debates: Debate[];
  volunteers: DebateVolunteer[];
  matches: DebateMatch[];
  votes: DebateVote[];
  /** Stage status per space id, so a card can say live / upcoming / ended. */
  stages: Record<string, { status: string; scheduled_at: string | null }>;
}

export const TIME_LIMITS = [5, 10, 15, 20, 30, 45, 60] as const;

// The debate tables are newer than the generated Supabase types.
const db = supabase as unknown as {
  from: (table: string) => any;
  rpc: (fn: string, args: Record<string, unknown>) => any;
};

/** Newest activity first, or one debate when `id` is given. */
export async function loadDebateBoard(id?: string | null): Promise<DebateBoard> {
  let debatesQuery = db.from('debates')
    .select('id,title,side_a,side_b,creator_wallet,creator_username,moderator,time_limit_minutes,audience_votes,created_at,active_at');
  debatesQuery = id ? debatesQuery.eq('id', id) : debatesQuery.order('active_at', { ascending: false }).limit(60);
  const { data: debates, error } = await debatesQuery;
  if (error) throw error;
  const ids = ((debates ?? []) as Debate[]).map(d => d.id);
  if (!ids.length) return { debates: [], volunteers: [], matches: [], votes: [], stages: {} };

  const [vol, mat] = await Promise.all([
    db.from('debate_volunteers').select('*').in('debate_id', ids).order('created_at', { ascending: true }),
    db.from('debate_matches').select('*').in('debate_id', ids).in('status', ['pending', 'accepted'])
      .order('created_at', { ascending: false }).limit(300),
  ]);
  if (vol.error) throw vol.error;
  if (mat.error) throw mat.error;
  const matches = (mat.data ?? []) as DebateMatch[];
  const accepted = matches.filter(m => m.status === 'accepted');
  const spaceIds = accepted.map(m => m.space_id).filter(Boolean) as string[];
  const [votesRes, stagesRes] = await Promise.all([
    accepted.length ? db.from('debate_votes').select('match_id,wallet,side').in('match_id', accepted.map(m => m.id)) : { data: [] },
    spaceIds.length ? db.from('audio_spaces').select('id,status,scheduled_at').in('id', spaceIds) : { data: [] },
  ]);
  const stages: DebateBoard['stages'] = {};
  for (const s of (stagesRes.data ?? []) as { id: string; status: string; scheduled_at: string | null }[]) {
    stages[s.id] = { status: s.status, scheduled_at: s.scheduled_at };
  }
  return {
    debates: (debates ?? []) as Debate[],
    volunteers: (vol.data ?? []) as DebateVolunteer[],
    matches,
    votes: (votesRes.data ?? []) as DebateVote[],
    stages,
  };
}

async function call<T>(wallet: string, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await withWalletHeader(db.rpc(fn, args), wallet);
  if (error) throw new Error(error.message || 'Something went wrong');
  return data as T;
}

export interface Me { wallet: string; username: string | null; avatar: string | null }

const who = (me: Me) => ({ p_username: me.username, p_avatar: me.avatar });

export const createDebate = (me: Me, input: {
  title: string; sideA: string; sideB: string; moderator: boolean; timeLimit: number | null; votes: boolean; mySide: VolunteerSide | null;
}) => call<string>(me.wallet, 'debate_create', {
  p_title: input.title, p_side_a: input.sideA, p_side_b: input.sideB, p_moderator: input.moderator,
  p_time_limit: input.timeLimit, p_votes: input.votes, p_my_side: input.mySide, ...who(me),
});

export const setDebateSide = (me: Me, debateId: string, side: VolunteerSide | null) =>
  call<void>(me.wallet, 'debate_set_side', { p_debate_id: debateId, p_side: side, ...who(me) });

export const challengeDebater = (me: Me, debateId: string, opponent: string) =>
  call<string>(me.wallet, 'debate_challenge', { p_debate_id: debateId, p_opponent: opponent, ...who(me) });

/** Returns the Stage id on accept. */
export const answerChallenge = (me: Me, matchId: string, accept: boolean, startsAt: Date | null) =>
  call<string | null>(me.wallet, 'debate_respond', {
    p_match_id: matchId, p_accept: accept, p_starts_at: startsAt ? startsAt.toISOString() : null, ...who(me),
  });

export const cancelChallenge = (me: Me, matchId: string) => call<void>(me.wallet, 'debate_cancel', { p_match_id: matchId });

export const voteDebate = (me: Me, matchId: string, side: DebateSide) =>
  call<void>(me.wallet, 'debate_vote', { p_match_id: matchId, p_side: side });

export const removeDebate = (me: Me, debateId: string) => call<void>(me.wallet, 'debate_remove', { p_debate_id: debateId });
