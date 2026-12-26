import { apiClient, ApiError } from '../lib/api.client';

/** What is being reported: the post on screen, or one comment under it. */
export type ReportTarget =
  | { kind: 'content'; id: number | string }
  | { kind: 'comment'; id: string };

export type ReportResult = 'sent' | 'already' | 'failed';

/** Goes to the same moderators as a report from the site or the phone. */
export async function sendReport(target: ReportTarget, reason: string): Promise<ReportResult> {
  try {
    if (target.kind === 'comment') {
      await apiClient.post('/report/comment', { commentId: target.id, reason, additionalInfo: '' });
    } else {
      await apiClient.post('/report/content', { tokenId: Number(target.id), reason, additionalInfo: '' });
    }
    return 'sent';
  } catch (error) {
    if (error instanceof ApiError && /already reported/i.test(error.message)) return 'already';
    return 'failed';
  }
}
