import type { TFunction } from "i18next";
import type { CreatorPack } from "./api";

/** Riftn's own packs are named in the reader's language. Everyone else's keep the name they gave them. */
const RIFTN_PACKS_OWNER = "0x06da979225262715ed57449d0573329a1e685140";

export const packName = (t: TFunction, pack: Pick<CreatorPack, "name" | "slug" | "owner">): string =>
  pack.owner.toLowerCase() === RIFTN_PACKS_OWNER ? t(`creatorPacks.names.${pack.slug}`, { defaultValue: pack.name }) : pack.name;
