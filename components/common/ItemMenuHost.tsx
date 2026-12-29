import React, { useEffect, useState } from "react";
import { addItemMenuHost, type HeldItem } from "../../libs/item-menu";

type Held = { item: HeldItem; open: boolean };

/** `nested`: mounted inside another sheet, and answers only while that sheet is open. */
export default function ItemMenuHost({ nested = false, active = true }: { nested?: boolean; active?: boolean }) {
  const [held, setHeld] = useState<Held | null>(null);
  useEffect(() => {
    if (!active) return;
    return addItemMenuHost((item) => setHeld({ item, open: true }), nested);
  }, [active, nested]);
  if (!held) return null;
  // Loaded with the first hold: most screens never open it.
  const ItemMenu = (require("./ItemMenu") as typeof import("./ItemMenu")).default;
  return (
    <ItemMenu
      item={held.item}
      visible={held.open && active}
      nested={nested}
      onClose={() => setHeld((now) => now && { ...now, open: false })}
    />
  );
}
