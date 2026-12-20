export function shouldSkipPushPrompt(
  platform: string,
  status: string,
  declinedAt: number | undefined,
): boolean {
  // Android may still allow a second request after the user declined the first.
  if (platform === 'android') return status === 'denied' || declinedAt !== undefined;
  return !!declinedAt && Date.now() - declinedAt < 30 * 24 * 60 * 60 * 1000;
}
