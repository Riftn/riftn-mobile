import { apiClient } from '../lib/api.client';
import { createLogger } from '../lib/logger';

const log = createLogger('tvNow');

/**
 * Telling the owner's phone what this television is showing.
 *
 * Only the post id leaves the TV. The phone reads the creator and the title
 * from the server, so a television can never choose who gets paid.
 */
export interface PhoneTip {
  amount: number;
  recipientName: string | null;
}

/** Report the post on screen, and collect tips the phone made since last time. */
export async function reportNowPlaying(tokenId: number | string): Promise<PhoneTip[]> {
  try {
    const res = await apiClient.post<{ tips?: PhoneTip[] }>('/tv/now', { tokenId: Number(tokenId) });
    return Array.isArray(res?.tips) ? res.tips : [];
  } catch (error) {
    // Nobody watching needs to hear about this. The next report is seconds away.
    log.warn('report failed', error);
    return [];
  }
}

export function reportStopped(tokenId: number | string): void {
  void apiClient.post('/tv/now', { tokenId: null, stopped: Number(tokenId) }).catch(() => {});
}
