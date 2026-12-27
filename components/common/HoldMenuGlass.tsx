import React from "react";
import { useAppTheme } from "../../context/ThemeContext";
import MenuFrost, { frostKind } from "../Home/MenuFrost";
import SheetGlass from "../ui/SheetGlass";

/**
 * The frosted glass of the menu a hold opens. Canvas themes show their own
 * blurred wallpaper, the picture the feed's cards are frosted with, because
 * Android cannot blur the page from a sheet's window there. The rest blur the
 * page itself.
 */
export default function HoldMenuGlass({ backdropBlurred }: { backdropBlurred: boolean }) {
  const { theme, skin, isLight } = useAppTheme();
  const kind = isLight || theme === "scroller" || theme === "immersive" ? null : frostKind(theme, !!skin);
  if (!kind) return <SheetGlass everyTheme backdropBlurred={backdropBlurred} />;
  return <MenuFrost kind={kind} tint={skin?.pillTint} light={false} base={skin?.navigationBase ?? skin?.page ?? "#0B0B0E"} blurred={false} />;
}
