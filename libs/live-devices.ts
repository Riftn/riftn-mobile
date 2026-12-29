import type { LiveSettingsState } from "../components/Upload/LiveSettingsPanel";

/** Going live now from this phone: the devices are picked before Go Live. */
export const picksLiveDevices = (settings: LiveSettingsState, game?: unknown): boolean =>
  !game && !settings.useEncoder && settings.externalHls === undefined &&
  !(settings.scheduleEnabled && settings.scheduledDate);

/** Going live now with the phone's screen instead of a camera. */
export const sharesScreen = (settings: LiveSettingsState): boolean => !!settings.screenOn && picksLiveDevices(settings);
