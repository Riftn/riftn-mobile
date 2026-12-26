/** Where the pet's card opens: above the pet, or beside it when a big pet leaves no room, so it never runs off the live or over the chat. */
export const CARD_WIDTH = 220;
const GAP = 8;
/** The narrowest the card still reads well. */
const NARROW = 184;

export interface CardSpot {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

export function petCardSpot(area: { width: number; height: number }, pet: { x: number; y: number; size: number }, cardHeight: number): CardSpot {
  "worklet";
  const above = pet.y - GAP;
  const below = area.height - pet.y - pet.size - GAP;
  const toLeft = pet.x - GAP;
  const toRight = area.width - pet.x - pet.size - GAP;
  const side = Math.max(toLeft, toRight);
  if (above < cardHeight && side >= NARROW) {
    const width = Math.min(CARD_WIDTH, side);
    return {
      left: toLeft >= toRight ? toLeft - width : pet.x + pet.size + GAP,
      top: Math.max(0, Math.min(pet.y + pet.size, area.height) - cardHeight),
      width,
      maxHeight: area.height,
    };
  }
  const width = Math.min(CARD_WIDTH, area.width);
  const left = Math.max(0, Math.min(pet.x + pet.size - width, area.width - width));
  if (above >= cardHeight || above >= below) return { left, top: Math.max(0, above - cardHeight), width, maxHeight: Math.max(0, above) };
  return { left, top: pet.y + pet.size + GAP, width, maxHeight: Math.max(0, below) };
}
