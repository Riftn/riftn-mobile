/**
 * React's view of the resume shelf.
 *
 * Kept apart from `lib/resume` so the player can read and write positions
 * without pulling React into a module the store does not need — and so the
 * home screen gets a plain subscription rather than a query.
 */

import { useEffect, useSyncExternalStore } from 'react';
import { loadResumeShelf, resumeEntries, subscribeResume, type ResumeEntry } from './resume';

export function useResumeShelf(): ResumeEntry[] {
  // Home can display the last local position while network rows load.
  useEffect(() => {
    void loadResumeShelf();
  }, []);

  return useSyncExternalStore(subscribeResume, resumeEntries, resumeEntries);
}
