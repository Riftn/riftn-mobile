import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";

/**
 * Loading react-native-agora on iPhone switches the app's audio session to
 * non-mixing playback and activates it, which stops the viewer's Spotify,
 * Apple Music or YouTube Music. So it may only load once a call, a stage or
 * game voice starts: nothing at a file's top level, and nothing a hook runs
 * on every render (its body or a useMemo), may touch its values.
 */
const root = resolve(__dirname, "../..");
const dirs = ["components", "screens", "hooks", "libs", "navigation", "context"];

function files(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...files(full));
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(full);
  }
  return out;
}

const RENDER_TIME = /^(useMemo|useState|useRef|useReducer)$/;

function earlyUses(file: string): string[] {
  const text = readFileSync(file, "utf8");
  if (!text.includes("react-native-agora")) return [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const names = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || (statement.moduleSpecifier as ts.StringLiteral).text !== "react-native-agora") continue;
    const clause = statement.importClause;
    if (!clause || clause.isTypeOnly) continue;
    if (clause.name) names.add(clause.name.text);
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) if (!element.isTypeOnly) names.add(element.name.text);
    }
  }
  const found: string[] = [];
  const runsAtRender = (fn: ts.Node) => {
    const parent = fn.parent;
    if (!parent || !ts.isCallExpression(parent)) return false;
    const callee = parent.expression;
    const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
    return RENDER_TIME.test(name);
  };
  const hookName = (fn: ts.Node): string => {
    if (ts.isFunctionDeclaration(fn) && fn.name) return fn.name.text;
    if (fn.parent && ts.isVariableDeclaration(fn.parent) && ts.isIdentifier(fn.parent.name)) return fn.parent.name.text;
    return "";
  };
  const visit = (node: ts.Node, stack: ts.Node[]) => {
    if (ts.isTypeNode(node)) return;
    if (ts.isIdentifier(node) && names.has(node.text) && !ts.isImportSpecifier(node.parent) && !ts.isImportClause(node.parent)) {
      const deferred = stack.filter((fn) => !runsAtRender(fn));
      const atTop = deferred.length === 0;
      const inHookBody = deferred.length === 1 && /^use[A-Z]/.test(hookName(deferred[0]));
      if (atTop || inHookBody) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart());
        found.push(`${relative(root, file)}:${line + 1} ${node.text}`);
      }
    }
    const next = ts.isFunctionLike(node) ? [...stack, node] : stack;
    ts.forEachChild(node, (child) => visit(child, next));
  };
  visit(source, []);
  return found;
}

describe("react-native-agora loads only when a call, stage or game voice starts", () => {
  it("is not touched at a file's top level or while a hook renders", () => {
    const uses = dirs.flatMap((d) => files(join(root, d))).flatMap(earlyUses);
    expect(uses).toEqual([]);
  });
});
