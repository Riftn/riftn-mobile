import { storage } from '../../libs/storage';

const DECLINED_AT = 'push.softAskDeclinedAt';
const COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

export function androidPushEnabled(preferences: unknown): boolean | undefined {
  // A partial profile can arrive before its settings. Wait for the field.
  if (preferences === undefined) return undefined;
  try {
    const prefs = typeof preferences === 'string' ? JSON.parse(preferences) : preferences;
    if (prefs === null) return true;
    if (typeof prefs !== 'object' || Array.isArray(prefs)) return undefined;
    return prefs.pushEnabled !== false;
  } catch {
    return undefined;
  }
}

type Permission = { granted: boolean; canAskAgain: boolean; status: string; lookupFailed?: boolean };

export function pushLaunchAction(platform: string, enabled: boolean | undefined, permission: Permission) {
  if (permission.granted) return 'register';
  if (platform === 'android') {
    // Android can report denied while still allowing a second request.
    if (permission.lookupFailed || permission.status !== 'undetermined' || !permission.canAskAgain) return 'skip';
    if (enabled === undefined) return 'wait';
    if (!enabled) return 'skip';
  }
  if (!permission.canAskAgain) return 'blocked';
  const declinedAt = storage.getNumber(DECLINED_AT);
  return declinedAt !== undefined && Date.now() - declinedAt < COOLDOWN_MS ? 'skip' : 'ask';
}

export function recordPushChoice(platform: string, allow: boolean) {
  // Swiping away Android's system dialog after Allow can leave it undetermined.
  if (allow && platform !== 'android') storage.delete(DECLINED_AT);
  else storage.set(DECLINED_AT, Date.now());
}
