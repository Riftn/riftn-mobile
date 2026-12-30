/** The little a client needs to know before it loads the engine. */
import type { OverlayWidget } from '../types';

export const FX_KIND = 'studio_fx';

/** A widget wearing a pack. The engine draws it, once loaded. */
export const isDressed = (w: Pick<OverlayWidget, 'kind' | 'settings'>) => w.kind === 'media' || (typeof w.settings?.fxPack === 'string' && (w.kind !== 'tip_alert' || w.settings.style === 'banner'));

/** Whether an overlay has anything on it the engine is needed for. */
export const usesFx = (widgets: readonly OverlayWidget[] | undefined) => !!widgets?.some((w) => w.kind === FX_KIND || (w.enabled && isDressed(w)));

export const isAlert = (kind: string) => /_alert$/.test(kind) || kind === 'spin_wheel';

/** How long a wheel's result stays up after it lands. */
export const WHEEL_HOLD_MS = 4000;
