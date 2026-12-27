/**
 * Minimal theme shape pass. Web squares everything off with one rule
 * (`html[data-theme="minimal"] * { border-radius: 0 }`); React Native has no
 * cascade, and ~900 radii here are written inline in StyleSheets that never
 * see the theme. So every element's `style` is checked on its way through the
 * JSX runtime (./jsx-runtime.js) and, only while minimal is on, any corner
 * radius is overridden to 0. With the flag off this is one boolean read.
 *
 * The same pass takes the app's near-blacks to true black: ~45 screens and
 * sheets paint their own `#010305` / `#0C0C0E`-style backgrounds inline,
 * and minimal is a pure black canvas. Only these near-black page colours
 * move; every other fill (buttons, chips, media wells) is left alone.
 *
 * Plain JS on purpose: the JSX runtime loads before anything else in the app.
 */
const RADIUS_KEYS = [
  "borderRadius",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomLeftRadius",
  "borderBottomRightRadius",
  "borderTopStartRadius",
  "borderTopEndRadius",
  "borderBottomStartRadius",
  "borderBottomEndRadius",
  "borderStartStartRadius",
  "borderStartEndRadius",
  "borderEndStartRadius",
  "borderEndEndRadius",
];

const SQUARE = Object.freeze(
  RADIUS_KEYS.reduce((acc, key) => {
    acc[key] = 0;
    return acc;
  }, {}),
);

// Page and sheet backgrounds that are "black" in the system theme.
// "rgba(12,12,14,0.8)" is the glass drawer fill (theme/sheetGlass.ts).
const NEAR_BLACK = new Set(["#010305", "#0c0c0e", "#09090b", "#0a0a0a", "#050505", "rgba(12,12,14,0.8)"]);

// What the pass does for the active theme. Minimal squares every corner and
// takes near-blacks to #000; the canvas themes (theme/skins.ts) swap those
// near-blacks, and the NativeWind page classes, for a see-through veil of their
// page colour so the live backdrop shows behind every screen; War squares as
// well. System does nothing, and then the whole pass is one boolean read.
let square = false;
let page = null;
let classes = false;
let active = false;
let PAGE = null;
let SQUARE_PAGE = null;
// What those fills become on a surface that floats over the page instead of
// being it: a modal, sheet, drawer or pinned bar. Only a see-through page
// shows the backdrop; a see-through sheet shows the screen under it, so a
// surface always takes the solid page colour. Same as `page` unless a canvas
// theme veils its pages.
let surface = null;
let SURFACE = null;
let SQUARE_SURFACE = null;
// The greys ~100 wells and boxes paint inline, and the scene's own shade each
// one becomes on a canvas theme (theme/themeColor.ts sceneGreys).
const GREYS = {
  "#111111": 0, "#141416": 0, "#18181b": 0, "#1c1c1c": 0, "#1c1c1e": 0, "#1d1f21": 0, "#1f1f22": 0,
  "hsla(240, 6%, 10%, 1)": 0,
  "#252528": 1, "#262626": 1, "#27272a": 1, "#2a2a2a": 1, "#2a2c2e": 1, "#2c2f33": 1, "#303034": 1,
  "hsla(240, 4%, 16%, 1)": 1,
};
let wells = null;
let WELLS = null;

// The NativeWind page fills. Their colour comes from a root variable with no
// alpha, so a see-through page (a canvas theme's veil) is laid over them as an
// inline style, which NativeWind lets win over the class. Opacity variants
// (`bg-theme-neutrals-900/60`) are already see-through and left alone.
const PAGE_CLASS = /(?:^|\s)(?:bg-theme-neutrals-900|bg-theme-background|bg-zinc-950)(?=\s|$)/;

// The grey class for wells and typing boxes. On a canvas theme it takes the
// scene's own shade, like the same grey written inline (GREYS).
const WELL_CLASS = /(?:^|\s)bg-theme-neutrals-800(?=\s|$)/;
// A typing box or small tile: a border of its own and a small corner. On a
// sheet it is a pane of the sheet's glass, never a black hole in it.
const BORDER_CLASS = /(?:^|\s)border(?=\s|$)/;
const CORNER_CLASS = /(?:^|\s)rounded-(?:md|lg|xl)(?=\s|$)/;
const GLASS = Object.freeze({ backgroundColor: "rgba(255,255,255,0.06)" });
// The same on a pane of the page: every rounded well there is clear, the
// lighter grey a touch brighter.
const PANE_CORNER = /(?:^|\s)rounded-(?:sm|md|lg|xl|2xl|3xl|\[)/;
const PANE_WELLS = [GLASS, Object.freeze({ backgroundColor: "rgba(255,255,255,0.12)" })];

// Pinned bars and overlays position themselves absolutely; a page does not.
const ABSOLUTE_CLASS = /(?:^|\s)absolute(?=\s|$)/;

/**
 * Configure the pass: square corners, and/or the colour near-black page fills
 * become. With `nextClasses`, the NativeWind page classes take that colour too.
 * `nextSurface` is the solid colour the same fills take on a floating surface
 * (defaults to `nextPage`). `nextWells` is the [dark, lighter] pair the fixed
 * greys take.
 */
function setThemePass(nextSquare, nextPage, nextClasses, nextSurface, nextWells) {
  const s = !!nextSquare;
  const p = typeof nextPage === "string" && nextPage ? nextPage : null;
  const c = !!nextClasses && p !== null;
  const f = p === null ? null : typeof nextSurface === "string" && nextSurface ? nextSurface : p;
  const w = p !== null && Array.isArray(nextWells) ? nextWells : null;
  if (s === square && p === page && c === classes && f === surface && String(w) === String(wells)) return;
  square = s;
  page = p;
  classes = c;
  surface = f;
  wells = w;
  WELLS = w && w.map((fill) => Object.freeze({ backgroundColor: fill }));
  active = square || page !== null;
  PAGE = page ? Object.freeze({ backgroundColor: page }) : null;
  SQUARE_PAGE = page ? Object.freeze({ ...SQUARE, backgroundColor: page }) : null;
  SURFACE = surface ? Object.freeze({ backgroundColor: surface }) : null;
  SQUARE_SURFACE = surface ? Object.freeze({ ...SQUARE, backgroundColor: surface }) : null;
  // Results depend on the pass, so a theme switch starts a fresh cache.
  cache = new WeakMap();
  classCache = new WeakMap();
  solidCache = new WeakMap();
  paneCache = new WeakMap();
  solidClassCache = new WeakMap();
  wellCache = new WeakMap();
}

/** Whether pages and surfaces take different fills, so where an element sits matters. */
function isVeiled() {
  return classes && surface !== page;
}

/** The solid page colour floating surfaces take, or null when the theme leaves fills alone. */
function surfaceColour() {
  return surface;
}

/** Minimal's pass on or off. Kept for the callers that predate the other themes. */
function setSquaring(on) {
  setThemePass(!!on, on ? "#000" : null);
}

function isSquaring() {
  return square;
}

// Walks a style (object or nested array, later entries winning) and reports
// whether any corner is rounded and what the effective background is.
function scan(style, acc) {
  if (!style) return acc;
  if (Array.isArray(style)) {
    for (let i = 0; i < style.length; i++) scan(style[i], acc);
    return acc;
  }
  if (typeof style !== "object") return acc;
  if (!acc.radius) {
    for (let i = 0; i < RADIUS_KEYS.length; i++) {
      const v = style[RADIUS_KEYS[i]];
      if (v !== undefined && v !== 0) {
        acc.radius = true;
        break;
      }
    }
  }
  if (style.backgroundColor !== undefined) acc.bg = style.backgroundColor;
  if (style.position !== undefined) acc.absolute = style.position === "absolute";
  return acc;
}

function isWell(bg) {
  return typeof bg === "string" && GREYS[bg.toLowerCase()] !== undefined;
}

function isNearBlack(bg) {
  return typeof bg === "string" && NEAR_BLACK.has(bg.toLowerCase());
}

function overrideFor(style, solid, onPane) {
  const found = scan(style, { radius: false, bg: undefined, absolute: false });
  const rounded = square && found.radius;
  const nearBlack = page !== null && isNearBlack(found.bg);
  const wellsHere = onPane && !solid && found.radius && !found.absolute ? PANE_WELLS : WELLS;
  const well = WELLS !== null && typeof found.bg === "string" ? wellsHere[GREYS[found.bg.toLowerCase()]] : undefined;
  if (well) return rounded ? { ...SQUARE, ...well } : well;
  if (!rounded && !nearBlack) return null;
  if (!nearBlack) return SQUARE;
  if (solid || found.absolute) return rounded ? SQUARE_SURFACE : SURFACE;
  return rounded ? SQUARE_PAGE : PAGE;
}

// Same input object, same output array: a memoised child keeps seeing an
// identical style prop across renders instead of a fresh array every time.
let cache = new WeakMap();
let solidCache = new WeakMap();
let paneCache = new WeakMap();

function squareStyle(style, solid, onPane) {
  // Pressable's `({ pressed }) => style`: square whatever it returns.
  if (typeof style === "function") return (state) => squareStyle(style(state), solid, onPane);
  if (!style || typeof style !== "object") return style;
  if (!Array.isArray(style)) {
    const memo = solid ? solidCache : onPane ? paneCache : cache;
    const hit = memo.get(style);
    if (hit !== undefined) return hit;
    const override = overrideFor(style, solid, onPane);
    const out = override ? [style, override] : style;
    memo.set(style, out);
    return out;
  }
  const override = overrideFor(style, solid, onPane);
  return override ? [style, override] : style;
}

// Same idea for class-painted pages: one output per input style object.
let classCache = new WeakMap();
let solidClassCache = new WeakMap();
let wellCache = new WeakMap();
let glassCache = new WeakMap();

/** `style` with a fill laid over a colour class, unless it sets its own background. */
function classStyle(style, fill, memo) {
  // `style={picked && box}` arrives as false.
  if (!style) return fill;
  if (typeof style !== "object") return style;
  const hit = memo.get(style);
  if (hit !== undefined) return hit;
  const out = scan(style, { radius: false, bg: undefined, absolute: false }).bg === undefined ? [style, fill] : style;
  memo.set(style, out);
  return out;
}

/** `style` with the colour its page or well class takes on this theme. */
function classFillStyle(className, style, solid, pinned, onPane) {
  // A box that floats over the sheet itself (a menu) stays solid.
  if (solid && !pinned && isBox(className)) return classStyle(style, GLASS, glassCache);
  if (onPane && !solid && !pinned && (isBox(className) || (WELL_CLASS.test(className) && PANE_CORNER.test(className)))) return classStyle(style, GLASS, glassCache);
  if (WELL_CLASS.test(className)) return WELLS === null ? style : classStyle(style, WELLS[0], wellCache);
  return solid || pinned ? classStyle(style, SURFACE, solidClassCache) : classStyle(style, PAGE, classCache);
}

function isBox(className) {
  return BORDER_CLASS.test(className) && CORNER_CLASS.test(className);
}

function hasPageClass(props) {
  return classes && typeof props.className === "string" && typeof props.style !== "function"
    && (PAGE_CLASS.test(props.className) || WELL_CLASS.test(props.className));
}

/**
 * Whether these props paint a page fill that a canvas theme veils, and so
 * render differently on a page and on a floating surface. Only asked while
 * isVeiled(). A fill that positions itself absolutely is a pinned bar or an
 * overlay, never the page, and is settled here as solid.
 */
function isPageFill(props) {
  if (!props || typeof props !== "object" || typeof props.style === "function") return false;
  // A plain grey well without corners is the same shade everywhere.
  const classed = hasPageClass(props) && (PAGE_CLASS.test(props.className) || isBox(props.className) || PANE_CORNER.test(props.className));
  const found = props.style ? scan(props.style, { radius: false, bg: undefined, absolute: false }) : null;
  if (found && found.absolute) return false;
  if (classed && ABSOLUTE_CLASS.test(props.className)) return false;
  return classed || (found !== null && (isNearBlack(found.bg) || (found.radius && isWell(found.bg))));
}

/**
 * Props with any radius in `style` / `imageStyle` squared off, or the same
 * props. `solid`: the element sits on a floating surface (see `surface`);
 * `onPane`: on a glass pane of the page.
 */
function squareProps(props, solid, onPane) {
  if (!active || !props || typeof props !== "object") return props;
  if (hasPageClass(props)) {
    const pinned = ABSOLUTE_CLASS.test(props.className)
      || (!!props.style && scan(props.style, { radius: false, bg: undefined, absolute: false }).absolute);
    props = { ...props, style: classFillStyle(props.className, props.style, solid, pinned, onPane) };
  }
  const style = props.style !== undefined ? squareStyle(props.style, solid, onPane) : undefined;
  const imageStyle = props.imageStyle !== undefined ? squareStyle(props.imageStyle, solid, onPane) : undefined;
  if (style === props.style && imageStyle === props.imageStyle) return props;
  const next = { ...props };
  if (style !== undefined) next.style = style;
  if (imageStyle !== undefined) next.imageStyle = imageStyle;
  return next;
}

/**
 * Keeps Pressable's `style={({ pressed }) => ...}` working. NativeWind's
 * runtime (react-native-css-interop) rebuilds `style` from the objects it can
 * read, and a function reads as an empty object, so the element rendered with
 * no style at all: no size, padding, radius or background. With no className
 * there is nothing for it to translate, so those elements go around it.
 */
function routeProps(props) {
  if (!props || typeof props !== "object" || typeof props.style !== "function") return props;
  if (props.className !== undefined || props.cssInterop !== undefined) return props;
  return { ...props, cssInterop: false };
}

module.exports = { setSquaring, setThemePass, isSquaring, isVeiled, isPageFill, surfaceColour, squareStyle, squareProps, routeProps, SQUARE };
