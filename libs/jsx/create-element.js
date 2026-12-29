// JSX with a key after a spread uses the import source's root entry. Keep
// Babel's final key and children, then apply the same app and NativeWind passes.
const { jsx, jsxs } = require("./jsx-runtime");

function createElement(type, config, ...children) {
  const { key, ...props } = config || {};
  if (children.length === 1) props.children = children[0];
  if (children.length > 1) props.children = children;
  return (children.length > 1 ? jsxs : jsx)(type, props, key);
}

module.exports = { createElement };
