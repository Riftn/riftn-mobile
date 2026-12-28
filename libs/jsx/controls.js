/** Neutral app actions inherit the active theme's existing control material. */
const React = require('react');
let material = null;
const NEUTRALS = new Set([
  '#000', '#000000', '#010305', '#09090b', '#0c0c0e', '#18181b', '#1c1c1c',
  '#1d1f21', '#27272a', '#2f2f2f', '#333333', '#383a3d', '#3f3f46',
  '#52525b', '#6f7174', '#71717a', '#8b8d90', '#a1a1aa', '#a6a9ac',
  '#aaaaaa', '#c2c4c7', '#d4d4d8', '#dde0e3', '#e4e4e7', '#f4f4f5',
  '#f9fbff', '#fafafa', '#fff', '#ffffff', 'white', 'black', 'silver',
]);
const NEUTRAL_FILL = /(?:^|\s)bg-(?:white|black|zinc-\d+|theme-neutrals-\d+)(?:\/[^\s]+)?(?=\s|$)/;
const DARK_TEXT = /(?:^|\s)text-(?:black|zinc-[789]00|theme-(?:background|neutrals-[789]00))(?=\s|$)/g;
// Arbitrary label colours (`text-[#09090B]`), the ink label of a white key.
const HEX_TEXT = /(^|\s)text-\[(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6})\](?=\s|$)/g;

function darkNeutral(hex) {
  if (!neutral(hex)) return false;
  const h = hex.length === 4 ? hex.slice(1).split('').map((c) => c + c).join('') : hex.slice(1);
  return parseInt(h.slice(0, 2), 16) < 96;
}
/** Black, or one of the near blacks words on a main button are written in (#111215). */
function darkInk(hex) {
  if (hex === 'black') return true;
  const six = /^#[\da-f]{3}$/.test(hex) ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  return /^[\da-f]{6}$/.test(six) && [0, 2, 4].every((i) => parseInt(six.slice(i, i + 2), 16) < 0x40);
}
/** White, or one of the near whites main buttons are written in (#FAFAFA, #F4F4F5). */
function paleNeutral(hex) {
  if (hex === 'white') return true;
  if (!/^#(?:[\da-f]{3}|[\da-f]{6})$/.test(hex) || !neutral(hex)) return false;
  return parseInt(hex.length === 4 ? hex[1] + hex[1] : hex.slice(1, 3), 16) >= 0xf0;
}
let styleCache = new WeakMap();
let darkCache = new WeakMap();

function setControlMaterial(next) {
  if (next === material) return;
  material = next;
  styleCache = new WeakMap();
  darkCache = new WeakMap();
}

const SPACES = /\s/g;
const HEX6 = /^#[0-9a-f]{6}$/;
const RGB = /^rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+))?\)$/;

function isNeutral(color) {
  const value = color.toLowerCase().replace(SPACES, '');
  if (NEUTRALS.has(value)) return true;
  if (HEX6.test(value)) {
    const channels = [1, 3, 5].map((offset) => parseInt(value.slice(offset, offset + 2), 16));
    if (Math.max(...channels) - Math.min(...channels) <= 10) return true;
  }
  const rgb = value.match(RGB);
  return !!rgb && rgb[1] === rgb[2] && rgb[2] === rgb[3] && (rgb[4] === undefined || Number(rgb[4]) > 0);
}

// The answer only depends on the string, and every pressable with a fill asks
// on every render. Bounded, for colours built at run time.
const neutralMemo = new Map();
const MEMO_MAX = 2000;

function neutral(color) {
  if (typeof color !== 'string') return false;
  let hit = neutralMemo.get(color);
  if (hit === undefined) {
    hit = isNeutral(color);
    if (neutralMemo.size >= MEMO_MAX) neutralMemo.clear();
    neutralMemo.set(color, hit);
  }
  return hit;
}

function flatten(style) {
  if (Array.isArray(style)) {
    const flat = {};
    for (let i = 0; i < style.length; i++) Object.assign(flat, flatten(style[i]));
    return flat;
  }
  return style && typeof style === 'object' ? style : {};
}

/**
 * `React.Children.count(children) === 0`, without the walk when the answer is
 * plain. count() visits every child and builds a key string for each; a
 * pressable asks on every render and only wants to know "none at all?".
 * Anything unusual still goes to React: a render-prop function (counts as
 * none), an empty array, an array that starts with a nested array.
 */
function childless(children) {
  if (children == null) return true;
  if (Array.isArray(children)) {
    if (children.length > 0) {
      const first = children[0];
      const kind = typeof first;
      // Inside an array an empty slot (null, undefined, a boolean) counts too.
      if (first == null || kind === 'boolean' || kind === 'string' || kind === 'number' || React.isValidElement(first)) return false;
    }
  } else {
    const kind = typeof children;
    if (kind === 'boolean' || kind === 'string' || kind === 'number' || React.isValidElement(children)) return false;
  }
  return React.Children.count(children) === 0;
}

const DARK_SURFACE = /(?:^|\s)dark-surface(?=\s|$)/;

function containsStyle(style, surface) {
  return style === surface || (Array.isArray(style) && style.some((item) => containsStyle(item, surface)));
}

function paintStyle(style) {
  if (typeof style === 'function') return (state) => paintStyle(style(state));
  const flat = flatten(style);
  if (!neutral(flat.backgroundColor)) return style;
  if (style && typeof style === 'object') {
    const hit = styleCache.get(style);
    if (hit) return hit;
    const corner = ownCorner(flat);
    const result = corner ? [style, material.surface, corner] : [style, material.surface];
    styleCache.set(style, result);
    return result;
  }
  return [style, material.surface];
}

/** A small chip keeps its tighter corner: at the key's 12 it turned into a pill. */
function ownCorner(flat) {
  const own = flat.borderRadius;
  return typeof own === 'number' && own > 0 && own < material.surface.borderRadius ? { borderRadius: own } : null;
}

const WRITTEN_CORNER = /(?:^|\s)rounded-(?:\[(\d+)px\]|(md|lg))(?=\s|$)/;
const NAMED_CORNERS = { md: 6, lg: 8 };
const cornerStyles = new Map();

/** The same for a corner written as a class (`rounded-[10px]`, `rounded-lg`), which the key's own style would win from. */
function classCorner(className) {
  if (typeof className !== 'string' || !className.includes('rounded-')) return null;
  const written = className.match(WRITTEN_CORNER);
  const own = written ? NAMED_CORNERS[written[2]] ?? Number(written[1]) : 0;
  if (!(own > 0 && own < material.surface.borderRadius)) return null;
  if (!cornerStyles.has(own)) cornerStyles.set(own, { borderRadius: own });
  return cornerStyles.get(own);
}

// A solid utility fill on an inner element: `bg-white`, not `bg-white/10`.
const SOLID_FILL = /(?:^|\s)bg-(?:white|black|[a-z]+-\d{2,3})(?=\s|$)/;

function alphaOf(color) {
  const value = color.toLowerCase().replace(SPACES, '');
  if (value === 'transparent') return 0;
  if (/^#[0-9a-f]{8}$/.test(value)) return parseInt(value.slice(7, 9), 16) / 255;
  if (/^#[0-9a-f]{4}$/.test(value)) return parseInt(value[4] + value[4], 16) / 255;
  const m = value.match(/^(?:rgba|hsla)\([^,]+,[^,]+,[^,]+,([\d.]+)(%?)\)$/);
  if (m) return m[2] ? Number(m[1]) / 100 : Number(m[1]);
  return 1;
}

/**
 * An element inside the control that paints its own solid fill (a "Join"
 * chip on a stage card, a count badge) already pairs its label with that
 * fill. Repainting the label to the control's foreground put white type on
 * the white chip, so the chip and everything in it keep their colours.
 */
function ownsFill(props, style) {
  const fill = style.backgroundColor;
  if (typeof fill === 'string' && alphaOf(fill) >= 0.9) return true;
  return typeof props.className === 'string' && props.className.includes('bg-') && SOLID_FILL.test(props.className);
}

function paintLabel(child, ink) {
  if (!React.isValidElement(child)) return child;
  const props = child.props;
  const next = {};
  const style = flatten(props.style);
  if (ownsFill(props, style)) return child;
  if (neutral(style.color)) next.style = [props.style, { color: ink }];
  if (typeof props.className === 'string') {
    const name = props.className.replace(DARK_TEXT, ' text-white')
      .replace(HEX_TEXT, (match, lead, hex) => (darkNeutral(hex) ? `${lead}text-white` : match));
    if (name !== props.className) {
      next.className = name;
      next.style = [props.style, { color: ink }];
    }
  }
  if (neutral(props.color)) next.color = ink;
  if (props.children !== undefined) {
    const children = paintChildren(props.children, ink);
    if (children !== props.children) next.children = children;
  }
  return Object.keys(next).length ? relabel(child, next) : child;
}

/**
 * The label with its new colours. Under System Light those colours are still
 * the dark theme's, and a clone skips the JSX runtime's tone pass, which left
 * a white label on the pale control. So the label goes through the pass again,
 * from its own props, and still reads its real place in the tree (a control
 * over a picture keeps its white label).
 */
function relabel(child, next) {
  const { isLightToneOn, tone, ToneFill, ToneBox } = require('./tone');
  if (!isLightToneOn()) return React.cloneElement(child, next);
  let type = child.type;
  let props = child.props;
  if (type === ToneFill || type === ToneBox) {
    const { __toneType, __toned, __over, ...own } = props;
    type = __toneType;
    props = own;
  }
  const [t, p] = tone(type, { ...props, ...next });
  return React.createElement(t, child.key != null ? { ...p, key: child.key } : p);
}

/**
 * One child stays one child. `React.Children.map` always hands back an array,
 * and anything that takes exactly one child through `React.Children.only`
 * (GestureDetector, TouchableWithoutFeedback) throws on an array of one. A
 * gallery's GestureDetector inside a neutral card took the Home feed down
 * that way on 2026-10-01.
 *
 * And each keeps its own key: `React.Children.map` writes new ones, so a
 * button built its picture and label again every time it was picked or not.
 */
function paintChildren(children, ink) {
  return Array.isArray(children) ? children.map((child) => paintChildren(child, ink)) : paintLabel(children, ink);
}

/**
 * The same style with this theme's control surface swapped for its dark
 * version (`material.dark`, System Light only), or the same style. For
 * buttons in a dark room, which draw on the dark colours.
 */
function darkControlStyle(style) {
  if (!material || !material.dark) return style;
  if (typeof style === 'function') return (state) => darkControlStyle(style(state));
  if (style === material.surface) return material.dark;
  if (!Array.isArray(style)) return style;
  const hit = darkCache.get(style);
  if (hit) return hit;
  let changed = false;
  const next = style.map((part) => {
    const swapped = darkControlStyle(part);
    if (swapped !== part) changed = true;
    return swapped;
  });
  const result = changed ? next : style;
  darkCache.set(style, result);
  return result;
}

/**
 * One material for every key hides which one is picked: its brighter fill was
 * replaced along with the rest. A key that says it is selected or checked
 * gets the theme's picked fill and an ink rim on top.
 */
function isPicked(props) {
  const state = props.accessibilityState;
  return !!state && (state.selected === true || state.checked === true);
}

function withPicked(style, look) {
  return typeof style === 'function' ? (state) => [style(state), look] : [style, look];
}

const WHITE_CLASS = /(?:^|\s)bg-white(?=\s|$)/;
const DARK_LABEL = /(?:^|\s)text-(?:black|zinc-[89]00|theme-(?:background|neutrals-[89]00))(?=\s|$)/;

/** Dark words, or the spinner in their place, straight inside the key: a page's main action. */
function hasDarkLabel(children) {
  if (Array.isArray(children)) return children.some(hasDarkLabel);
  if (!React.isValidElement(children)) return false;
  const { style, className, color: own } = children.props;
  const color = own ?? flatten(style).color;
  if (typeof color === 'string') return darkInk(color.toLowerCase());
  const names = typeof className === 'string' ? className : '';
  if (DARK_LABEL.test(names)) return true;
  // An icon beside its words sits in a fragment or a row of its own.
  return (children.type === React.Fragment || names.includes('flex-row') || flatten(style).flexDirection === 'row')
    && hasDarkLabel(children.props.children);
}

/**
 * A solid white key with dark words is the one main action. System, dark and
 * light (`material.keepsMain`), gave it the look of the buttons around it, so
 * Continue and Post looked like Cancel. Left alone it stays solid, and the light
 * colour pass turns it into ink with white words, like the shared main button.
 */
function isMainKey(props, fill) {
  if (!material.keepsMain || props.accessibilityState?.selected !== undefined || props.accessibilityState?.checked !== undefined) return false;
  return isWhite(props, fill) && hasDarkLabel(props.children);
}

/** Written solid white, in its style or its class. */
function isWhite(props, fill) {
  return typeof fill === 'string' ? paleNeutral(fill.toLowerCase())
    : fill === undefined && typeof props.className === 'string' && WHITE_CLASS.test(props.className);
}

function controlProps(props) {
  if (!material || !props || (typeof props.onPress !== 'function' && props.accessibilityRole !== 'button')) return props;
  // A box that opens a calendar or a list is a field: it looks like the text box beside it.
  if (props.accessibilityRole === 'combobox') return props;
  // Picture controls own their dark fill as well as their white labels.
  if (typeof props.className === 'string' && props.className.includes('dark-surface') && DARK_SURFACE.test(props.className)) return props;
  // Empty colour swatches and aspect-ratio preview tiles carry content colours.
  const restingStyle = typeof props.style === 'function'
    ? props.style({ pressed: false, hovered: false, focused: false }) : props.style;
  const flat = flatten(restingStyle);
  if (childless(props.children) || flat.aspectRatio !== undefined) return props;
  // A clickable card still owns its surface and muted metadata, even when
  // buttons use the same fill and rim.
  if (material.ownedSurfaces?.some((surface) => containsStyle(restingStyle, surface))) return props;
  const fill = flat.backgroundColor;
  const ownMaterial = fill === material.surface.backgroundColor && flat.borderColor === material.surface.borderColor
    && flat.borderRadius === material.surface.borderRadius;
  const ownsSurface = material.ownedSurfaces?.some((surface) => fill !== undefined
    && fill === surface.backgroundColor && flat.borderColor === surface.borderColor);
  if (ownsSurface && !ownMaterial) return props;
  if (isMainKey(props, fill)) return props;
  // The regex can only match a class name with "bg-" in it.
  const classFill = fill === undefined && typeof props.className === 'string'
    && props.className.includes('bg-') && NEUTRAL_FILL.test(props.className);
  if (!classFill && !ownMaterial && !neutral(fill)) return props;
  const painted = classFill ? [props.style, material.surface] : paintStyle(props.style);
  const corner = classCorner(props.className) || (classFill ? ownCorner(flat) : null);
  const base = corner ? withPicked(painted, corner) : painted;
  const picked = isPicked(props);
  // Picked and written solid white: the same picked chip the page kit draws,
  // the theme's accent over a scene and solid white (ink in light mode) elsewhere.
  if (picked && material.pickedSolid && isWhite(props, fill)) {
    return { ...props, style: withPicked(base, material.pickedSolid), children: paintChildren(props.children, material.pickedInk) };
  }
  const style = picked && material.picked ? withPicked(base, material.picked) : base;
  return { ...props, style, children: paintChildren(props.children, material.foreground) };
}

module.exports = { setControlMaterial, controlProps, darkControlStyle };
