// Simulator checks only: this runner's node_modules get React's profiling renderer and a module loader that keeps time.
import { readFileSync, writeFileSync } from "node:fs";
const edit = (path, from, to) => {
  const text = readFileSync(path, "utf8");
  if (!text.includes(from)) throw new Error(`${path}: nothing to change`);
  writeFileSync(path, text.replace(from, () => to));
};
edit("node_modules/react-native/Libraries/Renderer/shims/ReactFabric.js", "implementations/ReactFabric-prod", "implementations/ReactFabric-profiling");
// Expo builds its bundles with its own copy of Metro's module loader.
const loader = "node_modules/@expo/cli/build/metro-require/require.js";
const call = "factory == null ? void 0 : factory(global, metroRequire, metroImportDefault, metroImportAll, moduleObject, moduleObject.exports, dependencyMap);";
edit(loader, call, `const times = global.__modTimes || (global.__modTimes = new Map());
        const open = global.__modOpen || (global.__modOpen = []);
        const clock = global.nativePerformanceNow || Date.now;
        const from = clock();
        open.push(0);
        ${call}
        const took = clock() - from;
        times.set(moduleId, [took - open.pop(), took, from]);
        if (open.length) open[open.length - 1] += took;`);
