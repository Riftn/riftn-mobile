/**
 * Android pop-ups and the navigation bar.
 *
 * A Modal with `navigationBarTranslucent` draws edge to edge, and React Native
 * then styles its window's navigation bar from the phone's own light/dark
 * setting, not the app's theme, with a contrast scrim forced on. On a phone in
 * light mode every sheet, menu and dialog therefore laid a white bar with dark
 * buttons under itself, even in the app's dark themes (the long-press menu on
 * Messages, the tip sheet, ...).
 *
 * Every theme but System Light is dark, so on Android those pop-ups now keep
 * an ordinary window: the bar takes the dialog theme's black with light
 * buttons, and the content ends above it. System Light keeps the translucent
 * bar, whose white is right there.
 *
 * Plain JS on purpose: the JSX runtime loads before anything else in the app.
 */
const React = require("react");
const { isLightToneOn } = require("./tone");
const { react } = require("./plain");

let modal;
let android;

function modalProps(type, props) {
  // Only a Modal asking for a translucent bar is ever touched, so check that
  // before loading anything (tests mock react-native without Platform).
  if (!props || !props.navigationBarTranslucent) return props;
  if (android === undefined) {
    const RN = require("react-native");
    android = !!RN && !!RN.Platform && RN.Platform.OS === "android";
    modal = RN && RN.Modal;
  }
  if (!android || !modal || type !== modal || isLightToneOn()) return props;
  return { ...props, navigationBarTranslucent: false };
}

// Long enough for a slow phone to report the window, short enough that a
// window of another size (split screen, a turn) is not held to this one.
const SETTLE_MS = 3000;
const NO_FRAME = React.createContext(null);
let whole;

/**
 * A pop-up's page, as tall as the window from its first frame.
 *
 * Android hands a Modal its first height without the two system bars, and the
 * right one only once its window has reported back: a tenth of a second on a
 * phone, over a second on a slow one. Every drawer came up 48dp too high, with
 * a strip of the page showing under it, and then dropped into place.
 */
function WholeWindow({ children }) {
  const frame = React.useContext(whole.frame);
  const [settling, setSettling] = React.useState(true);
  React.useEffect(() => {
    const timer = setTimeout(() => setSettling(false), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  const style = settling && frame ? { flex: 1, minHeight: frame.height } : { flex: 1 };
  return (Array.isArray(children) ? react.jsxs : react.jsx)(whole.View, { style, collapsable: false, children });
}

/** What a Modal draws, given the whole window on Android. */
function modalChildren(children) {
  if (whole === undefined) {
    whole = null;
    try {
      const { Platform, View } = require("react-native");
      if (Platform.OS === "android") whole = { View, frame: require("react-native-safe-area-context").SafeAreaFrameContext ?? NO_FRAME };
    } catch (_) {
      // Not in this build or test.
    }
  }
  return whole ? react.jsx(WholeWindow, { children }) : children;
}

module.exports = { modalProps, modalChildren };
