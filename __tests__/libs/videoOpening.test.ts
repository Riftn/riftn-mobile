import { act, renderHook } from "@testing-library/react-native";
import {
  cardVideoRect, emptyCardPicture, holdOpeningVideo, isOpenFrom, measureCardPicture, openingFrame,
  openOnFrame, releaseOpeningVideo, tileInBox, useOpeningFrame, useVideoIsOpening, type OpenFrom,
} from "../../libs/videoOpening";

const from: OpenFrom = { x: 10, y: 200, width: 380, height: 475, aspect: 9 / 16, fit: "cover", radius: 8, showing: true };
const clip = { left: -10, top: 0, width: 420, height: 747 };

describe("a clip growing out of its card", () => {
  /** Where a point of the page lands on screen. */
  const place = (amount: number, x: number, y: number) => {
    const f = openingFrame(amount, from, clip, 400, 747);
    return [f.window.left + f.x + x * f.scale, f.window.top + f.y + y * f.scale];
  };

  it("starts exactly on the card's picture", () => {
    const card = cardVideoRect(from);
    const [left, top] = place(0, clip.left, clip.top);
    expect(left).toBeCloseTo(card.left);
    expect(top).toBeCloseTo(card.top);
    expect(openingFrame(0, from, clip, 400, 747).window).toEqual({ left: 10, top: 200, width: 380, height: 475 });
  });

  it.each([[9 / 16, 0.5625], [4 / 5, 0.5625], [16 / 9, 16 / 9]])("lays a tile's own picture exactly over the tile (clip %f)", (aspect, tile) => {
    const wall: OpenFrom = { x: 8, y: 300, width: 190, height: 190 / tile, aspect, fit: "cover", radius: 12, showing: false, picture: "tile.webp" };
    const box = { left: -20, top: 30, width: 440, height: 440 / aspect };
    const copy = tileInBox(wall, box.width);
    const f = openingFrame(0, wall, box, 400, 800);
    expect(copy.scale * f.scale).toBeCloseTo(1);
    expect(f.window.left + f.x + (box.left + copy.left) * f.scale).toBeCloseTo(wall.x);
    expect(f.window.top + f.y + (box.top + copy.top) * f.scale).toBeCloseTo(wall.y);
  });

  it("ends as the untouched page", () => {
    const end = openingFrame(1, from, clip, 400, 747);
    expect(end).toEqual({ window: { left: 0, top: 0, width: 400, height: 747 }, scale: 1, x: 0, y: 0, radius: 0 });
  });

  it("crops a covering clip and fits a contained one", () => {
    expect(cardVideoRect(from)).toMatchObject({ left: 10, width: 380 });
    expect(cardVideoRect(from).height).toBeGreaterThan(from.height);
    const whole = cardVideoRect({ ...from, fit: "contain" });
    expect(whole.height).toBeCloseTo(475);
    expect(whole.width).toBeLessThan(380);
  });
});

describe("the card's picture", () => {
  const frame = { measureInWindow: (done: any) => done(0, 100, 400, 260) } as any;

  it("leaves out the control strip and prefers the clip's own shape", () => {
    const done = jest.fn();
    measureCardPicture({ frame, radius: 0, bottom: 35, cover: { aspect: 1, fit: "cover" }, clip: { aspect: 1.78, fit: "contain", showing: true } }, done);
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ height: 225, aspect: 1.78, fit: "contain", showing: true }));
  });

  it("opens the plain way when there is nothing to measure", () => {
    const done = jest.fn();
    measureCardPicture(emptyCardPicture(), done);
    expect(done).toHaveBeenCalledWith();
    expect(isOpenFrom({ ...from, width: 0 })).toBe(false);
  });
});

it("holds the tapped card's frame until the viewer lets go, or time is up", () => {
  jest.useFakeTimers();
  const { result } = renderHook(() => useVideoIsOpening("a.m3u8"));
  act(() => holdOpeningVideo("a.m3u8"));
  expect(result.current).toBe(true);
  act(() => releaseOpeningVideo());
  expect(result.current).toBe(false);
  act(() => holdOpeningVideo("a.m3u8"));
  act(() => { jest.advanceTimersByTime(3000); });
  expect(result.current).toBe(false);
  jest.useRealTimers();
});

describe("a post page opening on the card's frame", () => {
  const frame = { width: 720, height: 900 } as any;
  afterEach(() => act(() => releaseOpeningVideo()));

  it("shows it for that clip only, until the page's own clip is up", () => {
    const { result } = renderHook(() => [useOpeningFrame("a"), useOpeningFrame("b"), useVideoIsOpening("a")]);
    act(() => holdOpeningVideo("a", frame));
    expect(result.current).toEqual([frame, null, true]);
    act(() => releaseOpeningVideo("b"));
    expect(result.current[0]).toBe(frame);
    act(() => releaseOpeningVideo("a"));
    expect(result.current).toEqual([null, null, false]);
  });

  it("forgets the frame when the next hold has none", () => {
    const { result } = renderHook(() => useOpeningFrame("a"));
    act(() => holdOpeningVideo("a", frame));
    act(() => holdOpeningVideo("a"));
    expect(result.current).toBeNull();
  });

  it("opens once, however many taps, with the frame ready", async () => {
    const { result } = renderHook(() => useOpeningFrame("a"));
    const open = jest.fn();
    await act(async () => {
      const first = openOnFrame("a", async () => frame, open);
      await openOnFrame("a", async () => frame, open);
      await first;
    });
    expect(open).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(frame);
  });

  it("opens without waiting for a slow frame, which still arrives", async () => {
    jest.useFakeTimers();
    const { result } = renderHook(() => useOpeningFrame("a"));
    let send!: (f: any) => void;
    const open = jest.fn();
    act(() => { void openOnFrame("a", () => new Promise(done => { send = done; }), open); });
    await act(async () => { await jest.advanceTimersByTimeAsync(200); });
    expect(open).toHaveBeenCalled();
    expect(result.current).toBeNull();
    await act(async () => { send(frame); });
    expect(result.current).toBe(frame);
    jest.useRealTimers();
  });
});
