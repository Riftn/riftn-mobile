/**
 * The style for a part of a page that is kept built but not shown.
 *
 * `display: "none"` alone comes back for a moment on Android: while a page
 * closes, the system draws every part of it one last time, hidden ones too, so
 * going Back showed two tabs on top of each other. Zero opacity keeps it away.
 * Give the View `collapsable={false}` as well, so its children stay where they
 * are when the style comes and goes.
 */
export const PUT_AWAY = { display: "none", opacity: 0 } as const;
