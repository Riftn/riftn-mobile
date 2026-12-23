import { heldShapePath } from "../../libs/held-shape";

describe("heldShapePath", () => {
  it("covers the screen and leaves out only the held picture", () => {
    const d = heldShapePath(400, 800, { x: 20, y: 100, width: 80, height: 80, radius: 40 });
    expect(d.startsWith("M0 0H400V800H0Z")).toBe(true);
    // A full circle: no straight sides left between the corners.
    expect(d).toContain("M60 100h0a40 40 0 0 1 40 40v0a40 40 0 0 1 -40 40h0a40 40 0 0 1 -40 -40v0a40 40 0 0 1 40 -40Z");
  });
  it("never rounds past half the picture", () => {
    expect(heldShapePath(400, 800, { x: 0, y: 0, width: 80, height: 60, radius: 999 })).toContain("a30 30");
  });
});
