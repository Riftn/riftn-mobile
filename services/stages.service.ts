import { supabase } from './supabase';

/**
 * Stages (live audio rooms) and the Debates board, read straight from the
 * public tables the site and the app read (`audio_spaces`, `debates`,
 * `debate_matches`, `debate_votes`) with the anon key.
 *
 * A live Stage runs on Agora's real-time voice, which has no TV build, so a TV
 * shows live Stages as "join on your phone" and plays the recordings of the
 * finished ones. Recordings are AAC in an MP4 (`recording.m4a`), which the
 * TV's player plays like any other file.
 */

export interface Stage {
  id: string;
  title: string;
  description?: string | null;
  status: 'scheduled' | 'live' | 'ended';
  host_wallet_address: string;
  host_username?: string | null;
  host_avatar?: string | null;
  listener_count?: number | null;
  started_at?: string | null;
  ended_at?: string | null;
  scheduled_at?: string | null;
  created_at?: string | null;
  recording_url?: string | null;
  cover_image_url?: string | null;
  short_id?: number | null;
}

const STAGE_COLUMNS =
  'id,title,description,status,host_wallet_address,host_username,host_avatar,listener_count,' +
  'started_at,ended_at,scheduled_at,created_at,recording_url,cover_image_url,short_id';

export interface StageBuckets {
  live: Stage[];
  upcoming: Stage[];
  replays: Stage[];
}

export async function getStageBuckets(): Promise<StageBuckets> {
  const now = Date.now();
  const [live, upcoming, replays] = await Promise.all([
    supabase.from('audio_spaces').select(STAGE_COLUMNS).eq('status', 'live').order('started_at', { ascending: false }).limit(30),
    supabase.from('audio_spaces').select(STAGE_COLUMNS).eq('status', 'scheduled').order('scheduled_at', { ascending: true }).limit(30),
    supabase
      .from('audio_spaces')
      .select(STAGE_COLUMNS)
      .eq('status', 'ended')
      .not('recording_url', 'is', null)
      .order('ended_at', { ascending: false, nullsFirst: false })
      .limit(40),
  ]);
  if (live.error && upcoming.error && replays.error) throw live.error;
  return {
    live: (live.data ?? []) as unknown as Stage[],
    upcoming: ((upcoming.data ?? []) as unknown as Stage[]).filter(
      (s) => (Date.parse(s.scheduled_at || '') || 0) > now - 60 * 60 * 1000,
    ),
    replays: (replays.data ?? []) as unknown as Stage[],
  };
}

/** Where a phone joins this Stage. */
export function stageLink(origin: string, stage: Pick<Stage, 'id' | 'short_id'>): string {
  return `${origin.replace(/\/+$/, '')}/stages/${stage.short_id ?? stage.id}`;
}

export interface Debate {
  id: string;
  title: string;
  side_a: string;
  side_b: string;
  creator_username: string | null;
  active_at: string;
  audience_votes: boolean;
}

export interface DebateCard {
  debate: Debate;
  /** The accepted match with a Stage, newest first, when there is one. */
  stage: Stage | null;
  aName: string | null;
  bName: string | null;
  votesA: number;
  votesB: number;
  /** People who picked a side and are waiting for a match. */
  volunteers: number;
}

const db = supabase as unknown as { from: (table: string) => any };

export async function getDebateCards(): Promise<DebateCard[]> {
  const { data: debates, error } = await db
    .from('debates')
    .select('id,title,side_a,side_b,creator_username,active_at,audience_votes')
    .order('active_at', { ascending: false })
    .limit(30);
  if (error) throw error;
  const list = (debates ?? []) as Debate[];
  if (!list.length) return [];
  const ids = list.map((d) => d.id);

  const [vol, mat] = await Promise.all([
    db.from('debate_volunteers').select('debate_id').in('debate_id', ids),
    db
      .from('debate_matches')
      .select('id,debate_id,a_username,b_username,space_id,status,created_at')
      .in('debate_id', ids)
      .eq('status', 'accepted')
      .order('created_at', { ascending: false })
      .limit(200),
  ]);
  const matches = (mat.data ?? []) as {
    id: string;
    debate_id: string;
    a_username: string | null;
    b_username: string | null;
    space_id: string | null;
  }[];
  const spaceIds = matches.map((m) => m.space_id).filter(Boolean) as string[];
  const [votes, stages] = await Promise.all([
    matches.length
      ? db.from('debate_votes').select('match_id,side').in('match_id', matches.map((m) => m.id))
      : { data: [] },
    spaceIds.length ? db.from('audio_spaces').select(STAGE_COLUMNS).in('id', spaceIds) : { data: [] },
  ]);
  const stageById = new Map<string, Stage>(((stages.data ?? []) as Stage[]).map((s) => [s.id, s]));
  const volunteers = new Map<string, number>();
  for (const v of (vol.data ?? []) as { debate_id: string }[]) {
    volunteers.set(v.debate_id, (volunteers.get(v.debate_id) ?? 0) + 1);
  }

  return list.map((debate) => {
    const match = matches.find((m) => m.debate_id === debate.id && m.space_id && stageById.has(m.space_id));
    const tally = ((votes.data ?? []) as { match_id: string; side: 'a' | 'b' }[]).filter(
      (v) => v.match_id === match?.id,
    );
    return {
      debate,
      stage: match?.space_id ? stageById.get(match.space_id) ?? null : null,
      aName: match?.a_username ?? null,
      bName: match?.b_username ?? null,
      votesA: tally.filter((v) => v.side === 'a').length,
      votesB: tally.filter((v) => v.side === 'b').length,
      volunteers: volunteers.get(debate.id) ?? 0,
    };
  });
}
