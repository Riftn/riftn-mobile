export type CollectionKind = "nfts" | "fractions";
export type CollectionPart = "owned" | "created" | "selling" | "earnings";
const PARTS: CollectionPart[] = ["owned", "created", "selling", "earnings"];

/** What a link to My collection asks for. Old links: a part alone was about fractions, except auctions. */
export function collectionView(params: Record<string, unknown>): { kind: CollectionKind; part: CollectionPart } {
  const { kind: asked, sub, tab } = params;
  const known = (PARTS as unknown[]).includes(sub);
  const kind: CollectionKind = asked === "nfts" || asked === "fractions" ? asked : tab === "portfolio" || known ? "fractions" : "nfts";
  return { kind, part: sub === "auctions" ? "selling" : known ? (sub as CollectionPart) : "owned" };
}
