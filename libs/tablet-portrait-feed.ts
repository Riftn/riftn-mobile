/** Keep the full feed width in portrait. Only split the card in landscape. */
export function isTabletPortraitFeed(width: number, height: number, columnWidth: number, hasSidePanels: boolean): boolean {
  return width > height && width >= 560 && width <= 1366 && columnWidth >= 500 && !hasSidePanels;
}

/** Short titles earn a headline; long titles settle back to ordinary post type. */
export function tabletPortraitTitleSize(title: string, normalSize = 17): number {
  const text = title.trim().replace(/\s+/g, ' ');
  const length = Array.from(text).length;
  if (!length || /\r|\n/.test(title) || text.split(' ').some(word => Array.from(word).length > 24)) return normalSize;
  return Math.round(Math.max(normalSize, 26 - Math.max(0, length - 32) * (26 - normalSize) / 32) * 10) / 10;
}
