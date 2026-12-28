/* Text on dark and glass screens needs full contrast. Keep fills, borders,
   semantic colours and disabled opacity independent of the text colour. */
const WHITE = Object.freeze({ color: "#FFFFFF" });
// One grey for the hint in an empty box, like on the website: in full white it
// looked the same as words somebody had already typed.
const HINT = "rgba(255,255,255,0.6)";
const cache = new WeakMap();
// Matches libs/iconFont.ts ICON_FONT_FAMILY and CUT_ICON_FONT_FAMILY (this
// file loads before TS modules).
const ICON_FONT_FAMILIES = new Set(["LucideIcons", "CutIcons"]);
const COOL_NEUTRALS = new Set(["#919ca9", "#6b7280", "#9ca3af", "#94a3b8", "#64748b", "#cbd5e1"]);
// react-native's Text and TextInput, read once on first use: the package
// hands them out through getters that run a require() on every read, and they
// are compared against every element the app creates.
let native;
let textType;
let inputType;
// System Light turns greys around (./tone.js); muted grey reads fine on white.
const { isLightToneOn } = require("./tone");

const HEX = /^#([\da-f]{3}|[\da-f]{6})$/i;
const RGBA = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i;

function mutedNeutral(color) {
  if (COOL_NEUTRALS.has(color.toLowerCase())) return true;
  const hex = HEX.exec(color);
  if (hex) {
    const value = hex[1].length === 3 ? hex[1].split("").map((c) => c + c).join("") : hex[1];
    const rgb = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
    return Math.min(...rgb) >= 70 && Math.max(...rgb) <= 220 && Math.max(...rgb) - Math.min(...rgb) <= 18;
  }
  const rgba = RGBA.exec(color);
  if (!rgba) return false;
  const rgb = rgba.slice(1, 4).map(Number);
  const alpha = rgba[4] === undefined ? 1 : Number(rgba[4]);
  return alpha >= 0.3 && alpha <= 1 && Math.min(...rgb) >= 70
    && Math.max(...rgb) - Math.min(...rgb) <= 18
    && (Math.max(...rgb) <= 220 || alpha < 0.8);
}

// The answer only depends on the string, and a screen asks about the same few
// colours for every Text on every render (inline style arrays are new each
// time, so the per-style cache below misses them). Bounded, for built colours.
const mutedMemo = new Map();
const MEMO_MAX = 2000;

function isMutedNeutral(color) {
  if (typeof color !== "string") return false;
  let muted = mutedMemo.get(color);
  if (muted === undefined) {
    muted = mutedNeutral(color);
    if (mutedMemo.size >= MEMO_MAX) mutedMemo.clear();
    mutedMemo.set(color, muted);
  }
  return muted;
}

function scan(style, result = {}) {
  if (Array.isArray(style)) {
    for (let i = 0; i < style.length; i++) scan(style[i], result);
  } else if (style && typeof style === "object") {
    if (style.color !== undefined) result.color = style.color;
    if (style.backgroundColor !== undefined) result.backgroundColor = style.backgroundColor;
    if (style.fontFamily !== undefined) result.fontFamily = style.fontFamily;
  }
  return result;
}

const LIGHT_FILL = /^(?:#fff(?:fff)?|#f[\da-f]{5}|white)$/i;

function readableStyle(style) {
  if (!style || typeof style !== "object") return style;
  // Never stored as undefined, so one lookup answers both "seen?" and "what?".
  const hit = cache.get(style);
  if (hit !== undefined) return hit;
  const found = scan(style);
  // A Text that paints its own light fill can legitimately use dark grey ink.
  const lightFill = found.backgroundColor ? LIGHT_FILL.test(found.backgroundColor) : false;
  // An icon drawn from the icon font (Android) is an icon, not copy: it keeps
  // the grey it was given, like the same icon drawn as an SVG does.
  const iconGlyph = ICON_FONT_FAMILIES.has(found.fontFamily);
  const out = !lightFill && !iconGlyph && isMutedNeutral(found.color) ? [style, WHITE] : style;
  cache.set(style, out);
  return out;
}

const MUTED_CLASS = /(^|\s)text-(?:(?:zinc|gray|neutral|slate)-[3456]00|theme-neutrals-[3456]00|muted-foreground|white\/(?:30|40|50|60|70))(?:\/(?:\d+|\[[^\]]+\]))?(?=\s|$)/g;

// A Text that paints its own light fill keeps its ink.
const LIGHT_FILL_CLASS = /(?:^|\s)bg-(?:white|(?:zinc|gray|neutral|slate)-[12]00)(?=\s|$)/;

// className -> the class name to draw with, or null for a light fill that is
// left alone. Class names are nearly all literals, so the two regex scans run
// once per distinct string instead of once per Text per render.
const classMemo = new Map();

function readableClass(className) {
  let out = classMemo.get(className);
  if (out === undefined) {
    out = LIGHT_FILL_CLASS.test(className) ? null : className.replace(MUTED_CLASS, "$1text-white");
    if (classMemo.size >= MEMO_MAX) classMemo.clear();
    classMemo.set(className, out);
  }
  return out;
}

function readableTextProps(type, props) {
  if (!type || !props || isLightToneOn()) return props;
  // Lazy import: the JSX runtime is initialized before react-native.
  if (!native) {
    native = require("react-native");
    textType = native.Text;
    inputType = native.TextInput;
  }
  if (type !== textType && type !== inputType) return props;
  let className = props.className;
  if (typeof className === "string") {
    className = readableClass(className);
    if (className === null) return props;
  }
  const style = readableStyle(props.style);
  const placeholderTextColor = type === inputType && isMutedNeutral(props.placeholderTextColor)
    ? HINT : props.placeholderTextColor;
  if (style === props.style && className === props.className && placeholderTextColor === props.placeholderTextColor) return props;
  return { ...props, style, className, ...(placeholderTextColor !== props.placeholderTextColor ? { placeholderTextColor } : {}) };
}

module.exports = { readableTextProps };
