import { alongSquare, isSquaring, longFrame, squareFrame } from "../../components/Stories/squareFrame";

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

  it("goes round many faces, square or with round ends", () => {
    expect(squareFrame(48, 2, 100)).toBe("M50 1H99V47H1V1H50");
    expect(longFrame(48, 2, 100)).toBe("M50 1H76A23 23 0 0 1 76 47H24A23 23 0 0 1 24 1H50");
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
