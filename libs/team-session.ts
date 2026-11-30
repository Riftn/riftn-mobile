/**
 * Team sessions on this phone.
 * ============================
 * A team member opens someone's account from their own sign-in. The server
 * hands back a session for that account limited to the owner's switches; it is
 * saved as one more profile row (libs/profiles) and opened with the ordinary
 * profile switch, so token refresh, the switcher and switching back all work
 * the way they already do for saved accounts.
 */
import { useEffect, useState } from 'react';
import { startTeamSession, type TeamPerm } from '../services/team.service';
import {
  listProfiles,
  readLiveTeamSession,
  stageTeamProfile,
  subscribeProfilesChanged,
  type LiveTeamSession,
} from './profiles';

type SwitchToProfile = (id: string) => Promise<boolean>;

/** Open the owner's account as a team member. */
export async function switchIntoTeam(
  owner: string,
  me: { username?: string | null },
  switchToProfile: SwitchToProfile,
): Promise<boolean> {
  const session = await startTeamSession(owner);
  const id = await stageTeamProfile({
    owner: session.address,
    actor: session.actor,
    actorUsername: me.username ?? null,
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresIn: session.expiresIn,
    perms: session.perms,
    account: session.account,
  });
  return switchToProfile(id);
}

/** Go back to the member's own account from a team session. */
export async function switchBackFromTeam(switchToProfile: SwitchToProfile): Promise<boolean> {
  const live = await readLiveTeamSession();
  if (!live) return false;
  const own = (await listProfiles()).find((p) => !p.team && p.address.toLowerCase() === live.actor);
  if (!own) return false;
  return switchToProfile(own.id);
}

/** The live team session, kept current across switches. */
export function useLiveTeamSession(watch?: unknown): LiveTeamSession | null {
  const [session, setSession] = useState<LiveTeamSession | null>(null);
  useEffect(() => {
    let cancelled = false;
    const sync = () => {
      readLiveTeamSession().then((next) => {
        if (!cancelled) setSession(next);
      }).catch(() => undefined);
    };
    sync();
    const unsub = subscribeProfilesChanged(sync);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [watch]);
  return session;
}

/** Whether the live team session may do something (always true outside one). */
export function teamCan(session: LiveTeamSession | null, perm: TeamPerm): boolean {
  if (!session) return true;
  return session.perms?.[perm] === true;
}
