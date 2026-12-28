import { alongSquare, isSquaring, squareFrame } from "../../components/Stories/squareFrame";

const { setThemePass } = require("../../libs/jsx/shape");

describe("the stories ring on square themes", () => {
  afterEach(() => setThemePass(false, null));

  it("is square only while the theme squares its corners", () => {
    expect(isSquaring()).toBe(false);
    setThemePass(true, "#000");
    expect(isSquaring()).toBe(true);
  });

  it("starts in the middle of the top edge and closes there", () => {
    expect(squareFrame(48, 2)).toBe("M24 1H47V47H1V1H24");
  });

  it("walks the brush clockwise round the frame and back to its start", () => {
    const at = (done: number) => alongSquare(done, 40);
    expect(at(0)).toEqual({ x: 0, y: 0 });
    expect(at(1 / 8)).toEqual({ x: 20, y: 0 });
    expect(at(3 / 8)).toEqual({ x: 20, y: 40 });
    expect(at(5 / 8)).toEqual({ x: -20, y: 40 });
    expect(at(7 / 8)).toEqual({ x: -20, y: 0 });
    expect(at(1)).toEqual({ x: 0, y: 0 });
  });
});
