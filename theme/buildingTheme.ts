/** Themes that carry the Preview badge in the pickers. */
export function isBuildingTheme(value: string): boolean {
  return value === 'colourful' || value === 'scroller' || value === 'scroller-light' || value === 'immersive' || value === 'immersive-light';
}

/** First-run setup offers all three families. Only Colourful waits in Settings. */
export function isSetupTheme(value: string): boolean {
  return value !== 'colourful';
}
