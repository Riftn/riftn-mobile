/** "maya is live": the title a live gets when nobody wrote one. It says nothing the row does not. */
export function isAutoLiveTitle(title: string | null | undefined, ...names: (string | null | undefined)[]): boolean {
  const said = title?.trim().toLowerCase();
  if (!said) return true;
  return names.some((name) => {
    const who = name?.trim().replace(/^@/, "").toLowerCase();
    return !!who && (said === who || said === `${who} is live`);
  });
}
