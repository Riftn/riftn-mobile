/**
 * System Light's colour pass. The app is written dark: ~540 inline whites,
 * near-black page fills and white hairlines, plus the palette in
 * theme/colors.ts. Class names flip at the root (SYSTEM_LIGHT_ROOT_VARS); this
 * does the same for inline colours on their way through the JSX runtime, so
 * every screen reads ink on white without being rewritten.
 *
 * Only greys move (black, white and anything with near-equal channels), and
 * they move to their opposite: white text becomes ink, a #18181B card becomes
 * a pale grey, a white button becomes ink and its dark label white. Brand and
 * status colours are left alone, as are pure black fills (media wells) and
 * black scrims, which sit over pictures.
 *
 * Media, camera and live surfaces stay dark (`dark-surface`, as in
 * global.css), and so does text with a shadow, which is drawn over a picture.
 * Whether an element sits inside one of those is only known where it renders,
 * so an element with colours to change renders through ToneFill, which reads
 * that from its real place in the tree. With System Light off the whole pass
 * is one boolean read.
 *
 * Plain JS for the same reason as ./shape.js.
 */
const React = require("react");
const { isPlain, react } = require("./plain");

let on = false;
let cache = new WeakMap();
let base;

function jsxAny(type, props) {
  if (!base) base = require("nativewind/jsx-runtime");
  return Array.isArray(props.children) ? base.jsxs(type, props) : base.jsx(type, props);
}

const KeepDark = React.createContext(false);
/**
 * A screen that is a dark room in every theme (the live viewer). Inside it
 * the app keeps its saved theme, so the screens underneath never redraw, and
 * this marks the subtree as dark for what reads the theme: useAppTheme hands
 * System's values out here, and neutral buttons take System's glass.
 */
const DarkRoom = React.createContext(false);
/**
 * Text and icons inside a bright colour fill (Scroller's accent keys, chips
 * and badges). The pass would turn their dark-theme black label white, which
 * vanishes on a pale accent, so inside one every grey label takes the ink that
 * reads on that fill instead: black on a bright fill, white on a deep one.
 */
const OnAccent = React.createContext(null);
const INK_BLACK = "hsla(0,0%,0%,1)";
const INK_WHITE = "hsla(0,0%,100%,1)";

// The picked accent when it is a colour (Scroller), and the same hue
// darkened for text on white. Used as text on a page, the bright accent is
// 1.2:1 to 2:1 on white; the darkened one is 7:1.
let accentText = null;
let accentInk = null;
function setToneAccent(hex) {
  const rgba = typeof hex === "string" ? parseColor(hex) : null;
  const next = rgba && !grey(rgba) ? hex.trim().toLowerCase() : null;
  if (next === accentText) return;
  accentText = next;
  accentInk = rgba && next
    ? `rgba(${Math.round(rgba[0] * 0.38)},${Math.round(rgba[1] * 0.38)},${Math.round(rgba[2] * 0.38)},1)`
    : null;
  converted.clear();
  cache = new WeakMap();
}

function setLightTone(next) {
  const v = !!next;
  if (v === on) return;
  on = v;
  cache = new WeakMap();
}

function isLightToneOn() {
  return on;
}

const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1] };

const HEX = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/;
const RGB = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+%?)\s*)?\)$/;

// A colour's channels only depend on its string, and the same few strings
// come through for every element on every render (inline styles are new
// objects each time, so the per-style cache misses them). The arrays are
// shared and only ever read. Bounded, for colours built at run time.
const parsed = new Map();

function parse(color) {
  if (typeof color !== "string") return null;
  let rgba = parsed.get(color);
  if (rgba === undefined) {
    rgba = parseColor(color);
    if (parsed.size >= 2000) parsed.clear();
    parsed.set(color, rgba);
  }
  return rgba;
}

function parseColor(color) {
  const value = color.trim().toLowerCase();
  if (NAMED[value]) return NAMED[value];
  let m = HEX.exec(value);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = h.split("").map((c) => c + c).join("");
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), a];
  }
  m = RGB.exec(value);
  if (m) {
    let a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : Number(m[4]);
    if (!Number.isFinite(a)) a = 1;
    return [Number(m[1]), Number(m[2]), Number(m[3]), a];
  }
  return null;
}

function chroma(rgba) {
  return Math.max(rgba[0], rgba[1], rgba[2]) - Math.min(rgba[0], rgba[1], rgba[2]);
}

function grey(rgba) {
  return chroma(rgba) <= 14;
}

/**
 * Written as `hsla()` on purpose: nothing in the app writes a grey that way,
 * so a colour this pass produced is never turned around a second time when a
 * component hands it on to a child (an icon's `color` reaching its strokes).
 */
function format(lum, a) {
  const l = Math.round((Math.max(0, Math.min(255, 266 - lum)) / 255) * 1000) / 10;
  return `hsla(0,0%,${l}%,${Math.round(a * 1000) / 1000})`;
}

/**
 * The light colour for a dark-theme colour, or the same string. `fill`: a
 * background, where pure black (media wells) and see-through blacks (scrims
 * over pictures) stay as they are.
 */
// Recycled rows use the same small palette with fresh props. Cache the
// converted colour by role, never the element or its possibly cloned props.
const converted = new Map();
function toneColor(color, fill, text, cap) {
  if (typeof color !== "string") return color;
  const role = (cap || 0) * 4 + (fill ? 2 : 0) + (text ? 1 : 0);
  let palette = converted.get(role);
  if (!palette) {
    if (converted.size >= 16) converted.clear();
    palette = new Map();
    converted.set(role, palette);
  }
  const hit = palette.get(color);
  if (hit !== undefined) return hit;
  const result = convertColor(color, fill, text, cap);
  if (palette.size >= 512) palette.clear();
  palette.set(color, result);
  return result;
}

function convertColor(color, fill, text, cap) {
  if (!fill && (text || cap) && accentText !== null && color.trim().toLowerCase() === accentText) return accentInk;
  const rgba = parse(color);
  if (!rgba || rgba[3] === 0) return color;
  // Text also counts the cool slate greys some screens use for muted copy
  // (Dex #919CA9), which would otherwise stay pale on white.
  if (!grey(rgba) && !((text || cap) && chroma(rgba) <= 32)) return text || cap ? deepen(rgba, color, text ? 4.5 : 3) : color;
  const lum = (rgba[0] + rgba[1] + rgba[2]) / 3;
  if (fill && lum <= 2) return color;
  // Light text (the dark theme's body and muted copy) turns into ink on white;
  // dark labels (on a white key that becomes an ink key) just turn around.
  if (text && lum >= 100 && rgba[3] >= 0.2) return formatText(lum, rgba[3]);
  // Dim greys (#52525B labels, muted icons, placeholders) were dim on black
  // and turn pale on white when simply inverted (1.9:1). Hold them dark
  // enough to read. Near-black (a label on a white key) still turns around.
  if ((text || cap) && lum >= 45 && rgba[3] >= 0.2) return formatCapped(lum, rgba[3], cap || SOFT_TEXT_MAX_L);
  return format(lum, rgba[3]);
}

function channel(v) {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function brightness(r, g, b) {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
// The palest card System Light draws (#eeeeee).
const PALE_CARD = brightness(238, 238, 238) + 0.05;

/**
 * Coloured words and marks (a pale red error, a mint "paid", an amber
 * warning) are pastels made for black: 1.3:1 to 2:1 on white. The same hue,
 * only as dark as it has to be to read on a pale card.
 */
function deepen([r, g, b, a], color, min) {
  if (a < 0.2) return color;
  const reads = (R, G, B) => PALE_CARD / (brightness(R, G, B) + 0.05) >= min;
  if (reads(r, g, b)) return color;
  const max = Math.max(r, g, b), low = Math.min(r, g, b), d = max - low;
  const h = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  const light = (max + low) / 510;
  const s = Math.min(0.9, Math.max(0.55, d / 255 / (1 - Math.abs(2 * light - 1) || 1)));
  for (let l = Math.min(light, 0.6); l > 0.08; l -= 0.02) {
    const at = (n) => {
      const k = (n + h / 30) % 12;
      return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    };
    if (reads(at(0), at(8), at(4))) return `hsla(${Math.round(h)},${Math.round(s * 100)}%,${Math.round(l * 100)}%,1)`;
  }
  return color;
}

/** Muted copy 5:1+ on white, placeholders 4.5:1+, icons 4:1+. */
const SOFT_TEXT_MAX_L = 100;
const PLACEHOLDER_MAX_L = 96;
const ICON_MAX_L = 118;
function formatCapped(lum, a, max) {
  const inverted = Math.max(0, Math.min(255, 266 - lum));
  const onWhite = 255 - a * (255 - inverted);
  return `hsla(0,0%,${Math.round((Math.min(onWhite, max) / 255) * 1000) / 10}%,1)`;
}

/**
 * Text greys, turned around and held to AAA (7:1 on white). A dark theme's
 * faint labels (#71717A, white at 50%) land at 3-4:1 on white when simply
 * inverted, so text is flattened onto white and capped at #4a4a4a (8.9:1 on white, 7.9:1 on the pale cards).
 * Darker greys keep their own value, so ink stays ink.
 */
const TEXT_MAX_L = 74;
function formatText(lum, a) {
  const inverted = Math.max(0, Math.min(255, 266 - lum));
  const onWhite = 255 - a * (255 - inverted);
  const l = Math.min(onWhite, TEXT_MAX_L);
  return `hsla(0,0%,${Math.round((l / 255) * 1000) / 10}%,1)`;
}

const TEXT_KEYS = ["color", "tintColor", "textDecorationColor"];
const BORDER_KEYS = [
  "borderColor", "borderTopColor", "borderBottomColor", "borderLeftColor", "borderRightColor",
  "borderStartColor", "borderEndColor", "borderBlockColor", "borderBlockStartColor", "borderBlockEndColor",
  "outlineColor",
];

function toneObject(style) {
  // Never stored as undefined, so one lookup answers both "seen?" and "what?".
  const hit = cache.get(style);
  if (hit !== undefined) return hit;
  let out = null;
  if (style.textShadowColor === undefined || style.textShadowRadius === 0) {
    for (let i = 0; i < TEXT_KEYS.length; i++) {
      const k = TEXT_KEYS[i];
      const v = style[k];
      if (v === undefined) continue;
      const next = toneColor(v, false, k === "color", k === "tintColor" ? ICON_MAX_L : 0);
      if (next !== v) (out || (out = {}))[k] = next;
    }
  }
  for (let i = 0; i < BORDER_KEYS.length; i++) {
    const k = BORDER_KEYS[i];
    const v = style[k];
    if (v === undefined) continue;
    const next = toneColor(v, false);
    if (next !== v) (out || (out = {}))[k] = next;
  }
  if (style.backgroundColor !== undefined) {
    const next = toneColor(style.backgroundColor, true);
    if (next !== style.backgroundColor) (out || (out = {}))["backgroundColor"] = next;
  }
  const result = out ? [style, out] : style;
  cache.set(style, result);
  return result;
}

function toneStyle(style) {
  if (typeof style === "function") return (state) => toneStyle(style(state));
  if (!style || typeof style !== "object") return style;
  if (!Array.isArray(style)) return toneObject(style);
  // Copied only once a part changes: most arrays come back as they are.
  let next = null;
  for (let i = 0; i < style.length; i++) {
    const part = style[i];
    const t = toneStyle(part);
    if (t !== part) {
      if (next === null) next = style.slice();
      next[i] = t;
    }
  }
  return next || style;
}

const STYLE_PROPS = ["contentContainerStyle", "imageStyle", "containerStyle", "textStyle", "columnWrapperStyle", "selectedStyle"];
const PROP_TEXT = ["color", "tintColor", "placeholderTextColor", "selectionColor", "cursorColor", "stroke", "iconColor", "activeColor", "inactiveColor", "minimumTrackTintColor", "maximumTrackTintColor", "thumbTintColor"];
const PROP_CAP = { placeholderTextColor: PLACEHOLDER_MAX_L, tintColor: ICON_MAX_L, iconColor: ICON_MAX_L, inactiveColor: ICON_MAX_L };
const PROP_FILL = ["backgroundColor", "fill", "thumbColor", "underlayColor"];

/** The props with every grey turned around, or the same props. */
function toneProps(props, onAccent) {
  let next = null;
  const style = props.style !== undefined ? toneStyle(props.style) : undefined;
  if (style !== props.style) (next || (next = { ...props })).style = style;
  // First, so a colour the element names itself still wins over its class.
  const pastel = onAccent || typeof style === "function" ? null : pastelClassInk(props.className);
  if (pastel) (next || (next = { ...props })).style = style === undefined ? pastel : [pastel, style];
  for (let i = 0; i < STYLE_PROPS.length; i++) {
    const key = STYLE_PROPS[i];
    if (props[key] === undefined) continue;
    const s = toneStyle(props[key]);
    if (s !== props[key]) (next || (next = { ...props }))[key] = s;
  }
  for (let i = 0; i < PROP_TEXT.length; i++) {
    const k = PROP_TEXT[i];
    if (typeof props[k] !== "string") continue;
    const v = toneColor(props[k], false, k === "color", PROP_CAP[k] || 0);
    if (v !== props[k]) (next || (next = { ...props }))[k] = v;
  }
  for (let i = 0; i < PROP_FILL.length; i++) {
    const k = PROP_FILL[i];
    if (typeof props[k] !== "string") continue;
    const v = toneColor(props[k], true);
    if (v !== props[k]) (next || (next = { ...props }))[k] = v;
  }
  if (Array.isArray(props.colors) && props.colors.every((c) => typeof c === "string")) {
    const colors = props.colors.map((c) => toneColor(c, true));
    if (colors.some((c, i) => c !== props.colors[i])) (next || (next = { ...props })).colors = colors;
  }
  if (props.trackColor && typeof props.trackColor === "object") {
    const t = props.trackColor;
    const trackColor = { false: toneColor(t.false, true), true: toneColor(t.true, true) };
    if (trackColor.false !== t.false || trackColor.true !== t.true) (next || (next = { ...props })).trackColor = trackColor;
  }
  if (props.tint === "dark") (next || (next = { ...props })).tint = "light";
  else if (typeof props.tint === "string") {
    const v = toneColor(props.tint, false);
    if (v !== props.tint) (next || (next = { ...props })).tint = v;
  }
  if (props.keyboardAppearance === "dark") (next || (next = { ...props })).keyboardAppearance = "light";
  return next || props;
}

// Class pastels (`text-red-300`), at the strength that reads on white. Amber
// is a grey of the palette and turns around by itself.
const PASTEL_CLASS = /(?:^|\s)text-(red|rose|orange|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink)-[1-4]00(?=\s|$)/;
const PASTEL_INK = {
  red: "#fca5a5", rose: "#fda4af", orange: "#fdba74", yellow: "#fde047", lime: "#bef264", green: "#86efac",
  emerald: "#6ee7b7", teal: "#5eead4", cyan: "#67e8f9", sky: "#7dd3fc", blue: "#93c5fd", indigo: "#a5b4fc",
  violet: "#c4b5fd", purple: "#d8b4fe", fuchsia: "#f0abfc", pink: "#f9a8d4",
};
const pastelInks = {};
function pastelClassInk(className) {
  if (typeof className !== "string" || className.indexOf("text-") === -1) return null;
  const hue = PASTEL_CLASS.exec(className)?.[1];
  if (!hue) return null;
  return pastelInks[hue] || (pastelInks[hue] = { color: toneColor(PASTEL_INK[hue], false, true, 0) });
}

const DARK_SURFACE = /(?:^|\s)dark-surface(?=\s|$)/;
const PAGE_SURFACE = /(?:^|\s)page-surface(?=\s|$)/;
const SOFT_CLASS_TEXT = /(^|\s)text-white\/(?:4[05]|5[05]|6[05])(?=\s|$)/g;

/**
 * Renders `__keepType` with everything it draws, itself included, on the dark
 * colours. A box that turns dark later on (a banner that arrives, a player
 * that fills the screen) is called `page-surface` the whole time and
 * `dark-surface` only while it is one: it goes through here either way, so
 * nothing in it is built again when it turns.
 */
const KeepDarkHost = React.forwardRef(function KeepDarkHost(props, ref) {
  const { __keepType: type, __turns: turns, ...rest } = props;
  const around = React.useContext(KeepDark);
  // Never without something to draw: an empty type here took the screen down.
  if (!type) return rest.children ?? null;
  const value = !turns || DARK_SURFACE.test(rest.className) || around;
  const [t, p] = turns ? paint(type, rest) : [type, rest];
  return jsxAny(KeepDark.Provider, { value, children: jsxAny(t, ref ? { ...p, ref } : p) });
});

let darkControlStyle;
/** A neutral button in a dark room: System's glass, not System Light's ink wash. */
function darkRoomProps(props) {
  if (props.style === undefined) return props;
  if (!darkControlStyle) darkControlStyle = require("./controls").darkControlStyle;
  const style = darkControlStyle(props.style);
  return style === props.style ? props : { ...props, style };
}

function isGreyColor(v) {
  if (typeof v !== "string") return false;
  const rgba = parse(v);
  return !!rgba && rgba[3] > 0 && grey(rgba);
}

/** Toned props with every grey label set to the ink of the accent fill around it. */
function inkProps(toned, raw, ink) {
  let next = null;
  if (raw.style !== undefined && typeof raw.style !== "function") {
    const f = flat(raw.style);
    let over = null;
    for (let i = 0; i < TEXT_KEYS.length; i++) {
      const own = f[TEXT_KEYS[i]];
      if (isGreyColor(own)) (over || (over = {}))[TEXT_KEYS[i]] = ink;
      // A coloured label was chosen for the fill it stands on.
      else if (typeof own === "string") (over || (over = {}))[TEXT_KEYS[i]] = own;
    }
    if (over) (next || (next = { ...toned })).style = [toned.style, over];
  }
  for (let i = 0; i < PROP_TEXT.length; i++) {
    const k = PROP_TEXT[i];
    if (isGreyColor(raw[k])) (next || (next = { ...toned }))[k] = ink;
    else if (toned[k] !== raw[k]) (next || (next = { ...toned }))[k] = raw[k];
  }
  return next || toned;
}

/** The ink for labels inside this element's own fill, when it is a bright or deep colour. */
function fillOf(style) {
  if (!style || typeof style !== "object") return undefined;
  if (!Array.isArray(style)) return style.backgroundColor;
  for (let i = style.length - 1; i >= 0; i--) {
    const v = fillOf(style[i]);
    if (v !== undefined) return v;
  }
  return undefined;
}
function accentFillInk(style) {
  const bg = fillOf(style);
  if (typeof bg !== "string") return null;
  const rgba = parse(bg);
  if (!rgba || rgba[3] < 0.85 || chroma(rgba) <= 40) return null;
  const l = brightness(rgba[0], rgba[1], rgba[2]);
  // Only fills a black label clearly wins on (7:1+): the accent keys. Status
  // reds and deep brand fills keep their white labels as written.
  return l >= 0.3 ? INK_BLACK : null;
}

let routeProps;
/** The props an element draws with where it stands. */
function chosenProps(rest, dark, room, ink) {
  // Toned from the props as they arrive here, not as they were when the
  // element was made: a parent can clone in more (ScrollView hands its
  // refreshControl a `style`), and the earlier copy would drop them.
  const chosen = dark ? (room ? darkRoomProps(rest) : rest) : ink ? inkProps(toneProps(rest, true), rest, ink) : toneProps(rest);
  // A Pressable's `style={({ pressed }) => ...}` needs `cssInterop: false` to
  // get past NativeWind (./shape.js routeProps). That flag was set on this
  // ToneFill element, and NativeWind deletes it from the props it is handed,
  // so it never reached the real element: in System Light every such
  // Pressable lost its whole style (the Notifications pill's tabs shrank to
  // their bare icons). It is worked out again here for the real element.
  if (!routeProps) routeProps = require("./shape").routeProps;
  return routeProps(chosen);
}

/** The real element, past NativeWind when it has no class for it to read (./plain.js). */
function draw(type, props, ref) {
  const own = ref ? { ...props, ref } : props;
  if (!isPlain(type, own)) return jsxAny(type, own);
  return Array.isArray(own.children) ? react.jsxs(type, own) : react.jsx(type, own);
}

const ToneFill = React.forwardRef(function ToneFill(props, ref) {
  const { __toneType: type, __toned: _toned, ...rest } = props;
  const dark = React.useContext(KeepDark);
  const room = React.useContext(DarkRoom);
  const ink = React.useContext(OnAccent);
  return draw(type, chosenProps(rest, dark, room, ink), ref);
});

// What `dark-surface` sets the class colours to, handed to a picture's
// children as a context value: the class itself on the box, there only while
// the picture is, made NativeWind build the box and everything in it again.
// Null where there is no such context (the web build, tests): the class it is.
let classNames;
const NO_NAMES = React.createContext(null);
function classNamesContext() {
  if (classNames === undefined) {
    classNames = null;
    try {
      const { Platform } = require("react-native");
      const { VariableContext, getStyle } = require("react-native-css-interop/dist/runtime/native/styles");
      if (Platform?.OS && Platform.OS !== "web" && VariableContext && getStyle) classNames = { VariableContext, getStyle, made: new WeakMap() };
    } catch (_) {
      // Not in this build or test.
    }
  }
  return classNames;
}
function darkNames(around) {
  const { getStyle, made } = classNames;
  const hit = around && made.get(around);
  if (hit) return hit;
  const names = Object.assign({}, around instanceof Map ? Object.fromEntries(around) : around);
  for (const rule of getStyle("dark-surface")?.n ?? []) {
    for (const [name, value] of rule.variables ?? []) names[name] = value;
  }
  if (around) made.set(around, names);
  return names;
}

/**
 * A box with other elements in it. What it is wrapped in is settled the first
 * time it draws and only ever grows, never shrinks: whether it holds a
 * picture, has a gap where one may come, or has a grey to turn around all
 * change while it is on screen, and React builds everything inside again
 * whenever the wrapping changes. A short went black for a moment that way when
 * its opening picture left, and a box lost its place with every line that came
 * and went beside it.
 */
const ToneBox = React.forwardRef(function ToneBox(props, ref) {
  const { __toneType: type, __over: over, ...rest } = props;
  const dark = React.useContext(KeepDark);
  const room = React.useContext(DarkRoom);
  const ink = React.useContext(OnAccent);
  const colours = classNamesContext();
  const names = React.useContext(colours ? colours.VariableContext : NO_NAMES);
  const kept = React.useRef(null);
  if (kept.current === null) kept.current = { picture: hasEmptySlot(rest.children), accent: false };
  const own = typeof rest.children === "function" || rest.style === undefined ? null : accentFillInk(rest.style);
  if (over) kept.current.picture = true;
  if (own) kept.current.accent = true;
  let children = rest.children;
  // Dark over a picture, otherwise whatever is around it.
  if (kept.current.picture) children = jsxAny(KeepDark.Provider, { value: over || dark, children });
  // A bright accent fill: its labels read in black, not the pass's white.
  if (kept.current.accent) children = jsxAny(OnAccent.Provider, { value: own || ink, children });
  let next = chosenProps(rest, dark, room, ink);
  if (children !== rest.children) next = { ...next, children };
  if (!kept.current.picture) return draw(type, next, ref);
  if (colours) return jsxAny(colours.VariableContext.Provider, { value: over ? darkNames(names) : names, children: draw(type, next, ref) });
  // Not on a style function: NativeWind would drop that style.
  if (over && typeof next.style !== "function") {
    next.className = typeof next.className === "string" ? `${next.className} dark-surface` : "dark-surface";
  }
  return draw(type, next, ref);
});

// Picture types. Read lazily: the JSX runtime loads before any of them.
let mediaTypes;
function isMediaType(type) {
  if (!mediaTypes) {
    mediaTypes = new Set();
    const add = (load) => {
      try {
        const t = load();
        if (t) mediaTypes.add(t);
      } catch (_) {
        // Not in this build or test.
      }
    };
    add(() => require("react-native").Image);
    add(() => require("react-native").ImageBackground);
    add(() => require("expo-image").Image);
    add(() => require("expo-video").VideoView);
    // The app's own wrappers around those two.
    add(() => require("../../components/common/SmartImage").SmartImage);
    add(() => require("../../components/common/PersistentVideoView").PersistentVideoView);
  }
  return mediaTypes.has(type);
}

function flat(style) {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flat));
  return style && typeof style === "object" ? style : {};
}

function fills(style) {
  const f = flat(style);
  if (f.position === "absolute") return f.top === 0 && f.bottom === 0 && (f.left === 0 || f.right === 0 || f.width === "100%");
  return f.width === "100%" && f.height === "100%";
}

/**
 * A frame whose picture fills it edge to edge: everything else in it is drawn
 * over the picture (a short's name and counts, a video's play button), so it
 * keeps its white-on-picture colours.
 */
function isMediaFrame(type, props) {
  if (isMediaType(type)) return type !== require("react-native").Image && props.children != null;
  const children = props.children;
  if (!Array.isArray(children)) return false;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!child || typeof child !== "object" || !child.props) continue;
    const t = child.props.__toneType || child.props.__keepType || child.type;
    if (isMediaType(t) && fills(child.props.style)) return true;
  }
  return false;
}

/** Plain boxes only: a navigator or a pager reads its own children. */
let boxTypes;
function isBox(type) {
  if (!boxTypes) {
    const { View, Animated, Pressable, TouchableOpacity } = require("react-native");
    boxTypes = new Set([View, Animated?.View, Pressable, TouchableOpacity]);
    try {
      boxTypes.add(require("react-native-reanimated").default.View);
    } catch (_) {
      // Not in this build or test.
    }
    boxTypes.delete(undefined);
  }
  return boxTypes.has(type);
}

function hasEmptySlot(children) {
  if (!Array.isArray(children)) return false;
  for (let i = 0; i < children.length; i++) {
    if (children[i] == null || children[i] === false) return true;
  }
  return false;
}

/** Dark over a picture, otherwise whatever is around it. */
function PictureScope({ over, children }) {
  const around = React.useContext(KeepDark);
  return jsxAny(KeepDark.Provider, { value: over || around, children });
}

/**
 * What loses something when it is built again: a list its place, a field its
 * keyboard, a picture its pixels. Boxes are asked about on their own.
 */
let keptTypes;
function isKept(type) {
  if (!keptTypes) {
    const { ScrollView, FlatList, SectionList, TextInput, KeyboardAvoidingView, Animated } = require("react-native");
    keptTypes = new Set([ScrollView, FlatList, SectionList, TextInput, KeyboardAvoidingView, Animated?.ScrollView, Animated?.FlatList]);
    keptTypes.delete(undefined);
  }
  return keptTypes.has(type) || isMediaType(type);
}

const COLOUR_KEYS = [...TEXT_KEYS, ...BORDER_KEYS, "backgroundColor"];
/**
 * Whether a style may have a grey in it now or at another moment: it is put
 * together from parts, or names a colour. Such an element always goes through
 * the pass, so it stays the same one when the grey comes or goes.
 */
function mayRepaint(style) {
  if (!style) return false;
  if (typeof style === "function" || Array.isArray(style)) return true;
  if (typeof style !== "object") return false;
  for (let i = 0; i < COLOUR_KEYS.length; i++) {
    if (COLOUR_KEYS[i] in style) return true;
  }
  return false;
}

/** The type and props an element is created with while System Light is on. */
function tone(type, props) {
  // An element already wrapped by this pass comes back through it whenever a
  // parent re-creates it with more props (a gesture detector or a touchable
  // cloning its child). Wrapping KeepDarkHost a second time replaced its
  // `__keepType` with itself, the inner one then had no type to draw, and the
  // whole screen fell to the error page (the side menu's rows in System Light).
  if (!on || !props || typeof props !== "object" || type === ToneFill || type === ToneBox || type === KeepDarkHost) return [type, props];
  const turns = typeof props.className === "string" && props.className.indexOf("page-surface") !== -1 && PAGE_SURFACE.test(props.className);
  if (turns || (typeof props.className === "string" && props.className.indexOf("dark-surface") !== -1 && DARK_SURFACE.test(props.className))) {
    // The whole element goes inside the provider, not just its children: a
    // View draws through React Native's own JSX (View -> its native view),
    // and that inner element also passes through here. Outside the provider
    // it had the surface's own fill turned around, so a light profile's pale
    // text tile (#F2F2F4) came out near-black under its ink words.
    return [KeepDarkHost, turns ? { ...props, __keepType: type, __turns: true } : { ...props, __keepType: type }];
  }
  return paint(type, props);
}

/** The same for an element that is no dark surface itself. */
function paint(type, props) {
  // Muted class text (`text-white/40` to `/65`) is ink at that same strength
  // here, 2.6:1 to 5:1 on white. Inline greys are held to 7:1 above; the
  // class ones get the strength that matches (#545454).
  if (typeof props.className === "string" && props.className.indexOf("text-white/") !== -1) {
    const className = props.className.replace(SOFT_CLASS_TEXT, "$1text-white/70");
    if (className !== props.className) props = { ...props, className };
  }
  const over = isMediaFrame(type, props);
  if (isBox(type)) {
    if ("children" in props && (over || Array.isArray(props.children) || mayRepaint(props.style))) {
      return [ToneBox, { ...props, __toneType: type, __over: over }];
    }
  } else {
    if (over) {
      props = { ...props, children: jsxAny(PictureScope, { over, children: props.children }) };
      // Class colours too (`text-white` over the picture), as `dark-surface`
      // does. Not on a style function: NativeWind would drop that style.
      if (typeof props.style !== "function") {
        props.className = typeof props.className === "string" ? `${props.className} dark-surface` : "dark-surface";
      }
    }
    // A bright accent fill: its labels read in black, not the pass's white.
    if (props.children != null && props.style !== undefined) {
      const ink = accentFillInk(props.style);
      if (ink) props = { ...props, children: jsxAny(OnAccent.Provider, { value: ink, children: props.children }) };
    }
    if (isKept(type) && mayRepaint(props.style)) return [ToneFill, { ...props, __toneType: type }];
  }
  if (toneProps(props) === props) return [type, props];
  // ToneFill tones again from the props it is handed, so nothing of the
  // toned copy has to travel with the element.
  return [ToneFill, { ...props, __toneType: type }];
}

/** Puts a subtree back on the dark colours, for media drawn without `dark-surface`. */
function KeepDarkScope({ children }) {
  return jsxAny(KeepDark.Provider, { value: true, children });
}

module.exports = { setLightTone, setToneAccent, isLightToneOn, tone, toneColor, KeepDark, DarkRoom, OnAccent, KeepDarkScope, KeepDarkHost, ToneFill, ToneBox };
