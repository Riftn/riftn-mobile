// Which file each numbered module of <dir>/main.js came from.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { AnyMap, eachMapping } = require("@jridgewell/trace-mapping");
const dir = process.argv[2];
const code = readFileSync(`${dir}/main.js`, "utf8").split("\n");
const at = new Map();
const map = new AnyMap(JSON.parse(readFileSync(`${dir}/main.map`, "utf8")));
eachMapping(map, (m) => { if (m.source && !at.has(m.generatedLine)) at.set(m.generatedLine, m.source); });
const names = {};
let start = 0;
for (let i = 0; i < code.length; i++) {
  if (code[i].startsWith("__d(")) start = i;
  const end = /^\},(\d+),\[/.exec(code[i]) ?? /^__d\(.*\},(\d+),\[/.exec(code[i]);
  if (!end) continue;
  for (let j = start; j <= i; j++) if (at.has(j + 1)) { names[end[1]] = at.get(j + 1).replace(process.cwd() + "/", ""); break; }
}
process.stdout.write(JSON.stringify(names));
