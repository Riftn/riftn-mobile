/* Arabic, Hebrew, Persian and Urdu copy lines up on the right.
   The app keeps the left-to-right layout in every language (i18n
   applyLayoutDirection), so React Native draws every paragraph from the left,
   and Arabic titles, comments and half-filled lines sat on the wrong side.
   A Text or TextInput whose words start in a right-to-left script, and that
   has not chosen its own alignment, is aligned to the right instead. Text that
   starts in a left-to-right script is left alone, so names and English stay. */
let native;
let textType;
let inputType;

// First strong letter decides, like the web's unicode-bidi: plaintext.
const STRONG = /([֐-ࣿיִ-﷿ﹰ-ﻼ])|([A-Za-zÀ-ʯͰ-ԯ฀-๿Ḁ-῿぀-ヿ㐀-鿿가-힯])/;
const RTL_STYLE = Object.freeze({ textAlign: "right", writingDirection: "rtl" });
const ALIGN_CLASS = /(?:^|\s)text-(?:left|right|center|justify|start|end)(?=\s|$)/;

const memo = new Map();
const MEMO_MAX = 2000;

function startsRtl(str) {
  let rtl = memo.get(str);
  if (rtl === undefined) {
    const m = STRONG.exec(str);
    rtl = !!(m && m[1]);
    if (memo.size >= MEMO_MAX) memo.clear();
    memo.set(str, rtl);
  }
  return rtl;
}

// The first plain string among the children (nested Text included).
function firstString(children, depth) {
  if (typeof children === "string") return children;
  if (depth > 3 || children == null) return null;
  if (Array.isArray(children)) {
    for (let i = 0; i < children.length; i++) {
      const s = firstString(children[i], depth + 1);
      if (s && STRONG.test(s)) return s;
    }
    return null;
  }
  if (typeof children === "object" && children.props) return firstString(children.props.children, depth + 1);
  return null;
}

function hasOwnAlign(style) {
  if (Array.isArray(style)) {
    for (let i = 0; i < style.length; i++) if (hasOwnAlign(style[i])) return true;
    return false;
  }
  return !!(style && typeof style === "object" && style.textAlign !== undefined);
}

function rtlTextProps(type, props) {
  if (!type || !props) return props;
  if (!native) {
    // Lazy import: the JSX runtime is initialized before react-native.
    native = require("react-native");
    textType = native.Text;
    inputType = native.TextInput;
  }
  if (type !== textType && type !== inputType) return props;
  let str;
  if (type === inputType) {
    str = typeof props.value === "string" && props.value ? props.value
      : !props.value && !props.defaultValue && typeof props.placeholder === "string" ? props.placeholder : null;
  } else {
    str = firstString(props.children, 0);
  }
  if (!str || !startsRtl(str)) return props;
  if (typeof props.className === "string" && ALIGN_CLASS.test(props.className)) return props;
  if (hasOwnAlign(props.style)) return props;
  return { ...props, style: props.style ? [props.style, RTL_STYLE] : RTL_STYLE };
}

/** Whether these children read right to left, decided by their first letter. */
function readsRtl(children) {
  const str = firstString(children, 0);
  return !!str && startsRtl(str);
}

module.exports = { rtlTextProps, startsRtl, readsRtl };
