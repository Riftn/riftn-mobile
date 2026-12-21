/** Settings can preview unfinished themes. First-run setup offers released themes only. */
export function isBuildingTheme(value: string): boolean {
  return value === 'colourful' || value === 'scroller' || value === 'scroller-light' || value === 'immersive' || value === 'immersive-light';
}

export const SCROLLER_NAME = 'Scroller';
