import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const readSource = (path: string) =>
  readFileSync(resolve(__dirname, "../..", path), "utf8");

// Profile grid, own profile: holding a tile's grip stops the grid scrolling
// until the tile is let go. Every way the "let go" can go missing has to free
// the grid, or it stays unable to scroll until the app is closed.
describe("profile grid hold", () => {
  const grid = readSource("components/Profile/GridDrag.tsx");

  it("ignores a lift whose finger was already up when the tile was measured", () => {
    expect(grid).toContain("const ticket = ++liftRef.current;");
    expect(grid).toContain("if (ticket !== liftRef.current || !w || !h) return;");
    const finish = grid.slice(grid.indexOf("const finish = useCallback"));
    expect(finish.indexOf("liftRef.current += 1;")).toBeLessThan(finish.indexOf("if (!active.value) return;"));
  });

  it("lets go when arranging is switched off, the page is left, or the grid goes", () => {
    expect(grid).toContain("useEffect(() => { if (!enabled) cancel(); }, [enabled, cancel]);");
    expect(grid).toContain('navigation.addListener("blur", cancel)');
    expect(grid).toContain("useEffect(() => cancel, [cancel]);");
  });

  it("lets go when the held grip itself goes", () => {
    expect(grid).toContain("dragRef.current?.cancel();");
  });
});

describe("post viewer", () => {
  const viewer = readSource("screens/ShortsViewerScreen.tsx");

  it("never stays parked off the bottom over the page after a drag down", () => {
    const leave = viewer.slice(viewer.indexOf("const leaveViewer = useCallback"));
    expect(leave).toContain("if (navigation.isFocused()) dismissY.value = withSpring(0, DISMISS_SPRING);");
  });

  it("frees the pager when a short goes while it is held", () => {
    expect(viewer).toContain("useEffect(() => () => { if (holdReported.current) reportHoldActive(false); }, [reportHoldActive]);");
  });
});
