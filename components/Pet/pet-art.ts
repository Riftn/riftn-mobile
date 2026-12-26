/** The pets' paintings, the same files the website shows: one per stage, one with its eyes shut, and a small one for badges. */
import type { PetColor, PetLook } from "../../services/stream-pet.service";

const HOME = "https://riftn.com/pets";
/** The files are cached for a year: raise this when a painting changes (with web's pet-art.ts). */
const VERSION = 1;

export type PetArtKind = "full" | "asleep" | "small";

export function petArt(look: PetLook, color: PetColor, stage: number, kind: PetArtKind = "full"): string {
  const folder = look === "halo" ? `halo-${color}` : look;
  // An egg has no eyes to shut.
  const suffix = kind === "small" ? "-s" : kind === "asleep" && stage > 0 ? "-z" : "";
  return `${HOME}/${folder}/${stage}${suffix}.webp?v=${VERSION}`;
}
