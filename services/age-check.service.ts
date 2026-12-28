/**
 * Age check: a face check first, a photo ID when that isn't enough.
 *
 * Mirrors web's `src/lib/api/dehub/age-check.ts`. The server answers one word,
 * never an age. Face photos are read once and not saved; ID photos are deleted
 * once the team has decided.
 *
 * @module services/age-check.service
 */
import { apiClient } from '../libs/api.client';

export type AgeMove = 'smile' | 'open_mouth' | 'close_eyes' | 'look_up' | 'raise_hand';

export interface AgeCheckStatus {
  status: 'none' | 'review' | 'passed' | 'rejected';
  reason: 'under_age' | 'unreadable' | 'no_match' | 'not_accepted' | null;
  submittedAt: string | null;
  /** Whether the face check may still be used, and how many tries are left today. */
  face: { open: boolean; left: number };
}

export type AgeFaceAnswer =
  | { result: 'passed' }
  | { result: 'id_needed' }
  | { result: 'retry'; hint: 'face' | 'live' | 'moves' };

const photo = (uri: string, name: string) => ({ uri, name, type: 'image/jpeg' }) as any;

export const AgeCheckService = {
  async status(): Promise<AgeCheckStatus> {
    return (await apiClient.get('/age-check')).result;
  },
  async startFace(): Promise<{ id: string; moves: AgeMove[]; seconds: number }> {
    return (await apiClient.post('/age-check/face/start', {})).result;
  },
  async sendFace(id: string, [front, first, second]: string[]): Promise<AgeFaceAnswer> {
    const form = new FormData();
    form.append('id', id);
    form.append('front', photo(front, 'front.jpg'));
    form.append('first', photo(first, 'first.jpg'));
    form.append('second', photo(second, 'second.jpg'));
    return (await apiClient.post('/age-check/face', form)).result;
  },
  async sendId(front: string, selfie: string): Promise<AgeCheckStatus> {
    const form = new FormData();
    form.append('front', photo(front, 'id.jpg'));
    form.append('selfie', photo(selfie, 'selfie.jpg'));
    return (await apiClient.post('/age-check/id', form)).result;
  },
  async withdrawId(): Promise<AgeCheckStatus> {
    return (await apiClient.delete('/age-check/id')).result;
  },
};
