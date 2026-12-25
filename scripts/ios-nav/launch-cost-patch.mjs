// Simulator checks only: this runner's node_modules get React's profiling renderer and a module loader that keeps time.
import { readFileSync, writeFileSync } from "node:fs";
const edit = (path, from, to) => {
  const text = readFileSync(path, "utf8");
  if (!text.includes(from)) throw new Error(`${path}: nothing to change`);
  writeFileSync(path, text.replace(from, () => to));
};
edit("node_modules/react-native/Libraries/Renderer/shims/ReactFabric.js", "implementations/ReactFabric-prod", "implementations/ReactFabric-profiling");
const loader = "node_modules/metro-runtime/src/polyfills/require.js";
edit(loader, "    moduleObject.id = moduleId;\n    factory(", `    moduleObject.id = moduleId;
    const times = global.__modTimes || (global.__modTimes = new Map());
    const open = global.__modOpen || (global.__modOpen = []);
    const clock = global.nativePerformanceNow || Date.now;
    const from = clock();
    open.push(0);
    factory(`);
edit(loader, "      dependencyMap,\n    );\n    if (!__DEV__) {", `      dependencyMap,
    );
    const took = clock() - from;
    times.set(moduleId, [took - open.pop(), took, from]);
    if (open.length) open[open.length - 1] += took;
    if (!__DEV__) {`);
