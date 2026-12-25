/**
 * The app's JSX runtime: NativeWind's, with the minimal theme's shape pass
 * (./shape.js) and the canvas themes' page/surface split (./surface.js) in
 * front of it. Wired as `jsxImportSource: "dehub-jsx"` in babel.config.js and
 * resolved to this folder by metro.config.js and jest.config.js.
 */
const base = require("nativewind/jsx-runtime");
const { controlProps } = require("./controls");
const { pressProps } = require("./press");
const { scrollProps } = require("./scroll");
const { prepare, isModal } = require("./surface");
const { squareProps, routeProps, isVeiled } = require("./shape");
const { tone, isLightToneOn } = require("./tone");
const { readableTextProps } = require("./readability");
const { modalProps } = require("./modal");
const { caretProps } = require("./caret");
const { rtlTextProps } = require("./rtl-text");
const { isPlain, react } = require("./plain");

// This runs for every element the app creates, React Native's own included,
// so the usual case (a dark theme, not a Modal) is kept free of garbage:
// `key` is the only argument Babel passes after props, so it is named instead
// of collected into a rest array, and tone() / prepare(), which hand back a
// [type, props] pair, are only called when they can change something.
// Otherwise this is the same chain, in the same order.
function wrap(fn) {
  return function (type, props, key) {
    const light = isLightToneOn();
    let t = type;
    let p = pressProps(type, modalProps(type, props));
    // Dark themes only; it hands the props back under System Light.
    if (!light) p = readableTextProps(type, p);
    p = rtlTextProps(type, controlProps(p));
    if (light) {
      // caretProps hands the props back in the dark themes, and so does tone().
      const toned = tone(type, caretProps(type, p));
      t = toned[0];
      p = toned[1];
    }
    if ((p && isModal(t)) || isVeiled()) {
      const made = prepare(t, p);
      t = made[0];
      p = made[1];
    } else {
      // What prepare() does for everything that is not a Modal or a veiled page.
      p = routeProps(squareProps(p));
    }
    return fn(t, scrollProps(t, p), key);
  };
}

// Looked up on every call, never kept: libs/globalFont puts the app typeface on
// NativeWind's runtime when the app starts, and a dependency compiled with this
// runtime can load it before that. Keeping the first one left every dark theme
// in the phone's own font.
const late = (name) => (type, props, key) => (isPlain(type, props) ? react : base)[name](type, props, key);

module.exports = {
  ...base,
  jsx: wrap(late("jsx")),
  jsxs: wrap(late("jsxs")),
  Fragment: base.Fragment,
};
