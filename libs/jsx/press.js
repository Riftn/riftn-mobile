/**
 * Pressed feedback without NativeWind's `active:` state.
 *
 * NativeWind turns `active:` on from onPressIn and off from onPressOut. When a
 * scroll steals the touch (a finger landing on a row to scroll a sheet), the
 * off never arrives, so the row keeps its pressed fill, and the control
 * material (./controls.js) then paints it as a boxed card. Every drawer row
 * the thumb started a scroll on stayed boxed.
 *
 * So `active:` classes on a pressable come off before NativeWind sees them:
 * a Pressable gets the same look from its own `pressed` state, and a
 * TouchableOpacity keeps its own opacity feedback (`active:opacity-N` becomes
 * its activeOpacity).
 */
const ACTIVE = /(?:^|\s)active:(\S+)/g;
const OPACITY = /^opacity-(\d+)$/;
const FILL = /^bg-(white|black)\/(\d+)$/;
let pressable;

function pressedStyle(tokens) {
  const style = {};
  for (const token of tokens) {
    const opacity = OPACITY.exec(token);
    if (opacity) style.opacity = Number(opacity[1]) / 100;
    const fill = FILL.exec(token);
    if (fill) {
      const channel = fill[1] === "white" ? 255 : 0;
      style.backgroundColor = `rgba(${channel},${channel},${channel},${Number(fill[2]) / 100})`;
    }
  }
  return Object.keys(style).length ? style : null;
}

// What a class name is without its `active:` tokens, and the pressed style
// those tokens stand for. It only depends on the string, so each distinct
// class name is taken apart once, not on every render of every such button.
const parsed = new Map();

function parse(source) {
  let hit = parsed.get(source);
  if (!hit) {
    const tokens = [];
    const className = source.replace(ACTIVE, (_, token) => {
      tokens.push(token);
      return "";
    }).trim();
    hit = { className, pressed: pressedStyle(tokens) };
    if (parsed.size >= 1000) parsed.clear();
    parsed.set(source, hit);
  }
  return hit;
}

function pressProps(type, props) {
  if (!props || typeof props.className !== "string" || !props.className.includes("active:")) return props;
  if (typeof props.onPress !== "function" && typeof props.onPressIn !== "function") return props;
  const { className, pressed } = parse(props.className);
  const next = { ...props, className };
  if (!pressed) return next;
  pressable ??= require("react-native").Pressable;
  if (type === pressable) {
    const own = props.style;
    next.style = (state) => {
      const base = typeof own === "function" ? own(state) : own;
      return state.pressed ? [base, pressed] : base;
    };
  }
  // Ignored by a Pressable; a TouchableOpacity dims by it.
  if (pressed.opacity !== undefined && props.activeOpacity === undefined) next.activeOpacity = pressed.opacity;
  return next;
}

module.exports = { pressProps };
