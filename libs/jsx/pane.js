/**
 * True inside anything that already gives its contents a surface: a pane, a
 * section, a sheet. Kept here so the JSX pass (./surface.js) can read it too;
 * screens use it as OnPaneContext from components/page/openPage.
 */
const { createContext } = require("react");

module.exports = { OnPane: createContext(false) };
