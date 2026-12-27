/**
 * Pages and the surfaces that float over them, under a canvas theme.
 *
 * A canvas theme veils page fills so its live backdrop shows through every
 * screen (./shape.js). A modal, sheet or drawer floats over a screen, not over
 * the backdrop, so the same veil there shows the screen underneath: text
 * behind text. Page fills on such a surface take the theme's solid page
 * colour instead.
 *
 * Which one an element gets depends on where it renders, and the pass cannot
 * see that when the element is created: a sheet's contents are created by the
 * screen that opens it, outside the Modal they end up in. So while a canvas
 * theme is on, an element with a page fill renders through PageFill, which
 * reads SolidSurface from its real place in the tree. Every react-native
 * Modal provides it, and so can a navigator screen presented over another
 * (SolidSurfaceScope).
 *
 * Plain JS for the same reason as ./shape.js.
 */
const React = require("react");
const { squareProps, routeProps, isVeiled, isPageFill, surfaceColour } = require("./shape");
const { isLightToneOn } = require("./tone");
const { modalChildren } = require("./modal");
const { OnPane } = require("./pane");

const SolidSurface = React.createContext(false);

// NativeWind's runtime, read on first use so screens can import
// SolidSurfaceScope without loading it (tests stub the runtime out).
let base;
function jsxAny(type, props) {
  if (!base) base = require("nativewind/jsx-runtime");
  return Array.isArray(props.children) ? base.jsxs(type, props) : base.jsx(type, props);
}

function SolidSurfaceScope({ children }) {
  return jsxAny(SolidSurface.Provider, { value: true, children });
}

/**
 * A page in a window of its own that does have the live backdrop behind it
 * (the profile on iPhone): its fills are veiled like any other page's. What
 * floats over it is solid again, since every Modal says so itself.
 */
function SceneSurfaceScope({ children }) {
  return jsxAny(SolidSurface.Provider, { value: false, children });
}

const PageFill = React.forwardRef(function PageFill(props, ref) {
  const { __fillType: type, ...rest } = props;
  const solid = React.useContext(SolidSurface);
  const onPane = React.useContext(OnPane);
  const next = routeProps(squareProps(rest, solid, onPane));
  return jsxAny(type, ref ? { ...next, ref } : next);
});

// Read lazily: the JSX runtime loads before react-native does.
let modal;
function isModal(type) {
  if (modal === undefined) modal = require("react-native").Modal || null;
  return modal !== null && type === modal;
}

/**
 * A full-screen Modal's own backing. React Native paints it white, and it is
 * what shows for a frame while the contents mount or go away: closing a held
 * chat on iPhone flashed white. Every theme but System Light takes its own dark.
 */
function withBacking(props) {
  if (props.transparent || props.backdropColor !== undefined || isLightToneOn()) return props;
  return { ...props, backdropColor: surfaceColour() ?? "#000000" };
}

/** The type and props an element is really created with. */
function prepare(type, props) {
  if (props && isModal(type)) {
    props = { ...withBacking(props), children: jsxAny(SolidSurface.Provider, { value: true, children: modalChildren(props.children) }) };
  }
  if (isVeiled() && isPageFill(props)) {
    return [PageFill, { ...props, __fillType: type }];
  }
  return [type, routeProps(squareProps(props))];
}

module.exports = { SolidSurface, SolidSurfaceScope, SceneSurfaceScope, PageFill, prepare, isModal };
