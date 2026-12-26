/**
 * Team
 * ====
 * People who help run an account without its login. The owner invites by
 * username and sets switches per person; members accept and switch into the
 * account from their own sign-in. Money stays off unless the owner turns it on.
 *
 * Mirrors web's src/lib/api/dehub/team.ts (paths here drop the `/api` prefix,
 * as every service in this app does). The server enforces every switch.
 */
import { apiClient } from '../libs/api.client';

export const TEAM_PERMS = ['post', 'drafts', 'approve', 'edit', 'delete', 'engage', 'dms', 'live', 'profile', 'money'] as const;
export type TeamPerm = (typeof TEAM_PERMS)[number];
export type TeamPerms = Record<TeamPerm, boolean>;
export type TeamRole = 'admin' | 'editor' | 'contributor' | 'custom';

export interface TeamPerson {
  address: string;
  username: string | null;
  displayName: string | null;
  avatarImageUrl: string | null;
}

export interface TeamMemberRow extends TeamPerson {
  status: 'invited' | 'active';
  role: TeamRole;
  perms: TeamPerms;
  invitedAt: string;
  acceptedAt: string | null;
}

export interface TeamMembershipRow {
  owner: TeamPerson;
  status: 'invited' | 'active';
  role: TeamRole;
  perms: TeamPerms;
  invitedAt: string;
  acceptedAt: string | null;
}

export interface TeamOverview {
  perms: TeamPerm[];
  presets: Record<'admin' | 'editor' | 'contributor', TeamPerms>;
  maxMembers: number;
  acting: { owner: TeamPerson; actor: TeamPerson; perms: TeamPerms | null } | null;
  members: TeamMemberRow[];
  teams: TeamMembershipRow[];
  pendingDrafts: number;
}

export interface TeamDraft {
  id: string;
  text: string;
  status: 'pending' | 'published' | 'declined' | 'withdrawn';
  author: TeamPerson;
  decidedBy: TeamPerson | null;
  decidedAt: string | null;
  tokenId: number | null;
  note: string | null;
  createdAt: string;
}

export interface TeamSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  address: string;
  actor: string;
  perms: TeamPerms;
  account: TeamPerson & { coverImageUrl?: string | null };
}

export interface TeamActivityItem {
  actor: TeamPerson;
  perm: TeamPerm;
  method: string;
  path: string;
  at: string;
}

export const getTeam = () => apiClient.fetch<TeamOverview>('/team', { quiet: true });

export const inviteTeamMember = (input: { username: string; role: TeamRole; perms?: Partial<TeamPerms> }) =>
  apiClient.fetch<TeamOverview>('/team/invite', { method: 'POST', body: input });

export const updateTeamMember = (member: string, input: { role?: TeamRole; perms?: Partial<TeamPerms> }) =>
  apiClient.fetch<TeamOverview>(`/team/members/${member}`, { method: 'PATCH', body: input });

export const removeTeamMember = (member: string) =>
  apiClient.fetch<TeamOverview>(`/team/members/${member}`, { method: 'DELETE' });

export const respondTeamInvite = (owner: string, accept: boolean) =>
  apiClient.fetch<TeamOverview>(`/team/invites/${owner}/${accept ? 'accept' : 'decline'}`, { method: 'POST' });

export const leaveTeam = (owner: string) =>
  apiClient.fetch<TeamOverview>(`/team/teams/${owner}`, { method: 'DELETE' });

export const startTeamSession = (owner: string) =>
  apiClient.fetch<TeamSession>('/team/session', { method: 'POST', body: { owner } });

export const getTeamActivity = () => apiClient.fetch<{ items: TeamActivityItem[] }>('/team/activity', { quiet: true });

export const getTeamDrafts = (status: 'pending' | 'published' | 'declined' = 'pending') =>
  apiClient.fetch<{ canApprove: boolean; items: TeamDraft[] }>('/team/drafts', { params: { status }, quiet: true });

export const createTeamDraft = (text: string) =>
  apiClient.fetch<{ id: string; status: string }>('/team/drafts', { method: 'POST', body: { text } });

export const publishTeamDraft = (id: string) =>
  apiClient.fetch<{ id: string; status: string; tokenId?: number | null }>(`/team/drafts/${id}/publish`, { method: 'POST' });

export const declineTeamDraft = (id: string, note?: string) =>
  apiClient.fetch<{ id: string; status: string }>(`/team/drafts/${id}/decline`, { method: 'POST', body: note ? { note } : {} });

export const withdrawTeamDraft = (id: string) =>
  apiClient.fetch<{ id: string; status: string }>(`/team/drafts/${id}`, { method: 'DELETE' });
