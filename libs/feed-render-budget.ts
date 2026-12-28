// Every mounted row keeps its bitmaps resident on the GPU, on screen or not.
// At 11 windows (five screens either side) a long home session outgrew
// Android's ~121MB texture budget on a Galaxy S24+: the third pass down the
// feed evicted and re-uploaded on nearly every frame (22% janky, 150 slow
// bitmap uploads, against 1.3% on the first pass). FlatList counts windows,
// while FlashList takes a distance in layout units beyond the viewport.
import { isLowEndDevice } from './deviceTier';

const DEFAULT_BUDGET = { windowSize: 7, initialRows: 3 };
const GALLERY_BUDGET = { windowSize: 5, initialRows: 2 };
// Old and low-memory phones (libs/deviceTier): about one screen of runway each
// way, so a long scroll keeps a third of the pictures resident.
const LOW_END_BUDGET = { windowSize: 4, initialRows: 2 };
const LOW_END_GALLERY_BUDGET = { windowSize: 3, initialRows: 1 };

/** Gallery-heavy channels need a smaller bitmap working set on scrollback. */
export function feedRenderBudget(items: readonly unknown[]) {
  const galleries = items.filter(item => typeof item === 'object' && item !== null && 'imageUrls' in item && Array.isArray(item.imageUrls) && item.imageUrls.length > 1).length;
  const galleryHeavy = galleries >= 4 && galleries * 2 >= items.length;
  if (isLowEndDevice()) return galleryHeavy ? LOW_END_GALLERY_BUDGET : LOW_END_BUDGET;
  return galleryHeavy ? GALLERY_BUDGET : DEFAULT_BUDGET;
}

// Home keeps multiple lists mounted. Covered pages need their visible rows
// for the return gesture, but their offscreen media competes with the new
// page for Android's texture cache. Keep one screen ahead on active lists
// and a quarter on covered ones. Never widen a low-memory device's buffer.
export function feedDrawDistance(height: number, windowSize: number, android: boolean, active: boolean) {
  const screens = (windowSize - 1) / 4;
  const distance = android ? Math.min(screens, active ? 1 : 0.25) : screens;
  return Math.round(height * distance);
}
