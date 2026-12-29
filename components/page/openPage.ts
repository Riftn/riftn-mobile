import { createContext, useContext } from "react";
import { OnPane } from "../../libs/jsx/pane";
import { DarkRoom } from "../../libs/jsx/tone";
import { useAppTheme } from "../../context/ThemeContext";
import { LIGHT_PAGE_FILL } from "../../theme/colors";
import { minimalFlat, minimalRow } from "../../theme/minimal";

/** Keep the established page layouts in both dark themes. */
export function useFlatPage(): boolean {
  const { theme, skin, isMinimal } = useAppTheme();
  return isMinimal || ((theme === "system" || theme === "immersive") && !skin);
}

/**
 * Dark and light System draw the main button of a page or a pop-up as one solid
 * key: white with black words, the other way around in light mode. Written white,
 * the light colour pass turns it.
 */
export function useSolidMain(): boolean {
  const { theme, themeChoice, skin } = useAppTheme();
  return theme === "system" && !skin && (themeChoice === "system" || themeChoice === "system-light");
}

/**
 * Dark System's pages carry no boxes: a plain title, tabs as underlined words
 * and buttons as words on the black page (web's styles/legacy-open.css).
 * System Light shares the flat header surface but keeps its own layout,
 * buttons and tabs. Dark rooms and painted themes keep their own surfaces.
 */
export function useOpenPage(): boolean {
  const { theme, themeChoice, skin, isLight } = useAppTheme();
  const darkRoom = useContext(DarkRoom);
  return theme === "system" && themeChoice === "system" && !skin && !isLight && !darkRoom;
}

/**
 * The solid page colour for a top that content scrolls under (a page's pill,
 * Home's tabs, a pinned profile row), so the words passing below never show
 * around or through it. Dark System and System Light only: the other themes
 * draw their own tops.
 */
export function useSolidTop(): string | null {
  const { themeChoice, skin, isLight, pageColors } = useAppTheme();
  const darkRoom = useContext(DarkRoom);
  if (skin || darkRoom) return null;
  if (themeChoice === "system-light") return LIGHT_PAGE_FILL;
  return themeChoice === "system" && !isLight ? pageColors.background : null;
}

/** Set by the blocks that sit on the page itself, so sheets keep solid buttons. */
export const OnPageContext = createContext(false);

/** Set by whatever already gives its contents a surface of their own: a pane, a section, a sheet. */
export const OnPaneContext = OnPane;

/** A row on the open page: no box, one hairline under it, flush with the title. */
const OPEN_ROW = { ...minimalRow, borderRadius: 0, paddingHorizontal: 0 } as const;
/** A card on the open page: its contents stay, its box goes. */
const OPEN_FLAT = { ...minimalFlat, borderRadius: 0, paddingHorizontal: 0 } as const;
/** The square behind an icon: gone, with its size kept so rows still line up. */
const OPEN_TILE = { ...minimalFlat } as const;
/** A field on the open page: a line to write on. */
const OPEN_FIELD = { ...OPEN_ROW, borderBottomColor: "rgba(255,255,255,0.14)" } as const;
/** The chosen half of a two-way switch on the open page: an underline. */
const OPEN_CHOSEN = { backgroundColor: "transparent", borderRadius: 0, borderBottomWidth: 2, borderBottomColor: "#FFFFFF" } as const;

/**
 * Overrides for boxes a screen draws itself. Minimal keeps the flat rows it
 * already had; `openRow`,
 * `tile`, `field` and `chosen` are only for the open page. All undefined elsewhere, so
 * every other theme keeps its cards.
 */
export function useFlatStyles() {
  const { isMinimal } = useAppTheme();
  const open = useOpenPage();
  return {
    open,
    row: open ? OPEN_ROW : isMinimal ? minimalRow : undefined,
    flat: open ? OPEN_FLAT : isMinimal ? minimalFlat : undefined,
    openRow: open ? OPEN_ROW : undefined,
    tile: open ? OPEN_TILE : undefined,
    field: open ? OPEN_FIELD : undefined,
    chosen: open ? OPEN_CHOSEN : undefined,
  };
}

/**
 * The cards a screen draws itself, without their box on every flat page: light
 * System and Immersive too, which keep their pills and their solid chips.
 */
export function useFlatCards() {
  const page = useFlatPage();
  const { row, flat } = useFlatStyles();
  return { row: row ?? (page ? OPEN_ROW : undefined), flat: flat ?? (page ? OPEN_FLAT : undefined) };
}
