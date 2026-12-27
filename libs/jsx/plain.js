/**
 * Boxes that carry no class skip NativeWind's styling step.
 *
 * NativeWind swaps every View for a component of its own that reads the class,
 * watches the theme and keeps track of what it used, also when there is no
 * class at all: React Native's own parts, StyleSheet screens, animated views.
 * Home alone makes thousands of those while it opens. Without a class they hand
 * the very same props on, so these go straight to React.
 *
 * It goes by whether the prop is there, not by what is in it. A box with
 * `className={on ? "x" : undefined}` has to stay the same component when that
 * changes, or everything inside it would start over.
 */
const react = require("react/jsx-runtime");

let boxes;
let opaque;

/** A FlatList with classes hands them down as a style that only NativeWind can read. */
function isOpaque(style) {
  if (typeof style !== "object" || style === null) return false;
  if (Array.isArray(style)) return style.some(isOpaque);
  opaque ??= require("react-native-css-interop/dist/runtime/native/styles").opaqueStyles;
  return opaque.has(style);
}

function isPlain(type, props) {
  if (!props || "className" in props || "contentContainerClassName" in props || "cssInterop" in props) return false;
  if (!boxes) {
    // React Native's parts can make elements while it is still loading.
    const { View, Pressable, ScrollView, Platform } = require("react-native");
    if (!View || !Pressable || !ScrollView) return false;
    boxes = new Set(Platform?.OS === "web" ? [] : [View, Pressable, ScrollView]);
  }
  return boxes.has(type) && !isOpaque(props.style) && !isOpaque(props.contentContainerStyle);
}

module.exports = { isPlain, react };
