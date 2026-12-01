/**
 * Each voice room's own colour pair, used by the Colourful theme to frame its
 * card. Picked from the room id so a room keeps the same colour everywhere and
 * on web and app alike (riftn-web src/lib/stage-room-colour.ts holds the same
 * list and hash).
 */
export const STAGE_ROOM_COLOURS: readonly (readonly [string, string])[] = [
  ['#7b4dff', '#ff4fa3'],
  ['#ff7a2f', '#ffc83d'],
  ['#1fa8ff', '#2ee6b0'],
  ['#ff3d6e', '#a44dff'],
  ['#2fd06f', '#1fb6ff'],
  ['#ff4fa3', '#ff9a3c'],
];

export function stageRoomColours(id: string | number | null | undefined): readonly [string, string] {
  const key = String(id ?? '');
  let h = 0;
  for (let i = 0; i < key.length; i += 1) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return STAGE_ROOM_COLOURS[h % STAGE_ROOM_COLOURS.length];
}
