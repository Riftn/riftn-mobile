import { WEBSITE_LINK } from '../config/links';
import { isColourful, isLightTone } from './colors';

/** Shared artwork revision used by the website and the native disk cache. */
export const THEME_ICON_REVISION = '16';
const RASTER_THEMES = new Set([
  'system', 'minimal', 'light', 'cosmic', 'hazy', 'swarms', 'lavalamp', 'winter', 'osaka', 'jungle',
  'war', 'hacker', 'island', 'horror',
]);
const PNG_KEYS = new Set([
  'boost', 'second-wind', 'comment-anchor', 'trend-jacker', 'timeline-bomber',
  'signal-flare', 'flak-jacket', 'precision-strike', 'harpoon', 'team-up', 'front-row', 'deep-current',
]);
export const THEME_ICON_KEYS = [
  'accounts', 'ads', 'arcade', 'assistant', 'audio', 'bookmarks', 'books', 'boost', 'botcheck', 'bounties',
  'bridge', 'buy', 'careers', 'command', 'comment-anchor', 'communities', 'dao',
  'debates', 'deep-current', 'email', 'events', 'features', 'files', 'flak-jacket', 'fractions', 'front-row',
  'glossary', 'governance', 'harpoon', 'home', 'images', 'jackpot', 'live', 'lock', 'market', 'messages', 'moderation', 'nftmarket', 'nfts',
  'notifications', 'paint', 'pinned', 'podcasters', 'posts', 'precision-strike', 'profile', 'search',
  'second-wind', 'settings', 'signal-flare', 'stages', 'staking', 'stats', 'stores',
  'subscriptions', 'superpowers', 'team-up', 'timeline-bomber', 'trend-jacker',
  'trophy', 'tv', 'usernames', 'videos', 'wallet', 'wand',
] as const;
export type ThemeIconKey = (typeof THEME_ICON_KEYS)[number];
const PUBLISHED_KEYS = new Set<string>(THEME_ICON_KEYS);
/** Colourful's glossy group-coloured pack (web public/theme-icons/colourful). Others use System's. */
const COLOURFUL_KEYS = new Set<string>([
  'accounts', 'ads', 'arcade', 'assistant', 'audio', 'bookmarks', 'botcheck', 'bounties', 'bridge',
  'buy', 'careers', 'command', 'communities', 'dao', 'debates', 'email', 'events',
  'features', 'fractions', 'glossary', 'governance', 'home', 'images', 'live', 'lock',
  'market', 'messages', 'moderation', 'nftmarket', 'nfts', 'notifications', 'paint', 'pinned', 'podcasters', 'posts', 'profile', 'search',
  'settings', 'stages', 'staking', 'stats', 'stores', 'subscriptions', 'superpowers', 'trophy',
  'tv', 'usernames', 'videos', 'wallet', 'wand',
]);
const ICON_ALIASES: Record<string, ThemeIconKey> = { creator: 'wand' };

/** Every supported theme owns a complete custom artwork family. */
export function themeIconUrl(theme: string, key: string): string | undefined {
  if (theme === 'system' && isColourful()) theme = 'colourful';
  if (theme === 'colourful') {
    const k = ICON_ALIASES[key] ?? key;
    if (COLOURFUL_KEYS.has(k)) return `${WEBSITE_LINK}/theme-icons/colourful/${k}.webp?v=${THEME_ICON_REVISION}`;
    theme = 'system';
  }
  if (theme === 'scroller-light' || theme === 'minimal-light' || ((theme === 'scroller' || theme === 'minimal') && isLightTone())) theme = 'light';
  if (theme === 'scroller') theme = 'minimal';
  if (theme === 'immersive' || theme === 'immersive-light' || theme === 'system-light') theme = 'system';
  key = ICON_ALIASES[key] ?? key;
  if (!PUBLISHED_KEYS.has(key)) return undefined;
  if (theme === 'glass') return `${WEBSITE_LINK}/theme-icons/glass/${key}.svg?v=${THEME_ICON_REVISION}`;
  if (!RASTER_THEMES.has(theme)) return undefined;
  const extension = PNG_KEYS.has(key) ? 'png' : 'webp';
  return `${WEBSITE_LINK}/theme-icons/${theme}/${key}.${extension}?v=${THEME_ICON_REVISION}`;
}
