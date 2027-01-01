import { BRAND_OUTRO_DURATION, drawBrandOutro, outroSoundSample, outroUsername } from "../../libs/editor/brandOutro";
import { BRAND_OUTRO_RUNTIME } from "../../libs/editor/brandOutroRuntime";

const logo = [[[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]] as const;
const avatar = {} as HTMLCanvasElement;
const CAPITAL = 0.72;

function drawingContext() {
  const calls: unknown[][] = [];
  let alpha = 1;
  const ctx = {
    save: () => {}, restore: () => {}, setTransform: () => {},
    translate: (...args: number[]) => calls.push(["translate", ...args]),
    scale: (...args: number[]) => calls.push(["scale", ...args]), rotate: () => {},
    beginPath: () => {}, closePath: () => {}, clip: () => calls.push(["clip"]),
    moveTo: (...args: number[]) => calls.push(["move", ...args]),
    lineTo: (...args: number[]) => calls.push(["line", ...args]),
    arc: (...args: number[]) => calls.push(["arc", ...args]),
    fill: () => calls.push(["fill"]), stroke: () => {},
    fillRect: (...args: number[]) => calls.push(["rect", ...args]),
    drawImage: (...args: unknown[]) => calls.push(["image", ...args]),
    fillText: (...args: unknown[]) => calls.push(["text", ...args, alpha]),
    // Middle baseline: capitals sit half above and half below the line.
    measureText: (text: string) => {
      const half = Number(/([\d.]+)px/.exec(ctx.font)?.[1] ?? 0) * CAPITAL / 2;
      return { width: text.length * 20, actualBoundingBoxAscent: half, actualBoundingBoxDescent: half };
    },
    get globalAlpha(): number { return alpha; }, set globalAlpha(value: number) { alpha = value; },
    fillStyle: "", textAlign: "", textBaseline: "", font: "",
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe("branded video ending", () => {
  it("shows the creator profile URL without inventing an identity for signed-out exports", () => {
    expect(outroUsername(" @@mal\u202e\u200b ")).toBe("mal");
    expect(outroUsername(null)).toBe("");
    expect(Array.from(outroUsername("🙂".repeat(50)))).toHaveLength(40);
    const { ctx, calls } = drawingContext();
    drawBrandOutro(ctx, 1080, 1920, 1.6, "mal", logo);
    expect(calls).toContainEqual(["text", "riftn.com/mal", 540, expect.any(Number), 1]);
    drawBrandOutro(ctx, 1920, 1080, 1.6, "", logo);
    expect(calls).toContainEqual(["text", "riftn.com", 960, expect.any(Number), 1]);
  });

  it("keeps the small icon and credit centred in portrait, square and landscape output", () => {
    for (const [w, h] of [[1080, 1920], [1080, 1080], [1920, 1080]]) {
      const { ctx, calls } = drawingContext();
      drawBrandOutro(ctx, w, h, 1.8, "username".repeat(5), logo);
      expect(calls.some(c => c[0] === "image")).toBe(false);
      const corner = calls.find(c => c[0] === "move")!;
      expect(corner[1]).toBeCloseTo(-Math.min(w, h) * 0.065);
      expect((corner[2] as number) / (corner[1] as number)).toBeCloseTo(1184 / 908);
      const position = calls.find(c => c[0] === "translate")!;
      expect(position[1]).toBe(w / 2);
      const text = calls.find(c => c[0] === "text")!;
      expect(text[2]).toBe(w / 2);
      const size = Number(ctx.font.split(" ")[1].replace("px", ""));
      const top = (position[2] as number) + (corner[2] as number);
      const bottom = (text[3] as number) + size / 2;
      expect((top + bottom) / 2).toBeCloseTo(h / 2);
      expect(top).toBeGreaterThan(h * 0.3);
      expect(bottom).toBeLessThan(h * 0.7);
      expect(calls.filter(c => c[0] === "rect")).toEqual([["rect", 0, 0, w, h]]);
    }
  });

  it("twists a continuous outline, then docks it on the credited creator's avatar", () => {
    const early = drawingContext(), settled = drawingContext();
    drawBrandOutro(early.ctx, 1080, 1920, 0.4, "mal", logo, { logo, avatar });
    drawBrandOutro(settled.ctx, 1080, 1920, 1.5, "mal", logo, { logo, avatar });
    const lines = early.calls.filter(c => c[0] === "line");
    expect(lines).toHaveLength(3);
    expect(lines[0][1]).not.toEqual(lines[1][1]);
    expect(early.calls.some(c => c[0] === "image")).toBe(false);
    expect(early.calls.find(c => c[0] === "text")![4]).toBe(0);
    const images = settled.calls.filter(c => c[0] === "image");
    expect(images).toHaveLength(1);
    expect(images[0][1]).toBe(avatar);
    expect(images[0][4]).toBeCloseTo(1080 * 0.224);
    expect(images[0][5]).toBe(images[0][4]);
    expect(settled.calls.findIndex(c => c[0] === "clip")).toBeLessThan(settled.calls.indexOf(images[0]));
    const [portrait, badge] = settled.calls.filter(c => c[0] === "translate");
    expect(portrait[1]).toBe(540);
    expect(badge[1]).toBeGreaterThan(540);
    expect(badge[2]).toBeGreaterThan(portrait[2] as number);
    expect(settled.calls).toContainEqual(["text", "riftn.com/mal", 540, expect.any(Number), 1]);
    expect(settled.ctx.imageSmoothingQuality).toBe("high");
  });

  it("draws the portrait without a ring and softens its edge outside the clip", () => {
    const { ctx } = drawingContext();
    const clips = [false], strokes: [boolean, unknown][] = [];
    ctx.save = () => { clips.push(clips[clips.length - 1]); };
    ctx.restore = () => { clips.pop(); };
    ctx.clip = () => { clips[clips.length - 1] = true; };
    ctx.stroke = () => { strokes.push([clips[clips.length - 1], ctx.strokeStyle]); };
    drawBrandOutro(ctx, 1080, 1920, 1.5, "mal", logo, { logo, avatar });
    expect(strokes).toHaveLength(6);
    for (const [clipped, colour] of strokes) expect([clipped, colour]).toEqual([false, "rgba(0,0,0,0.3)"]);
    expect(clips).toEqual([false]);
  });

  it("puts the holder badge after the URL and keeps the pair centred inside the frame", () => {
    const art = { width: 110, height: 100 } as HTMLCanvasElement;
    // The bottom four rows are a claw below the line.
    const badge = { art, ink: [0, 96] as const };
    for (const name of ["mal", "username".repeat(5)]) {
      const { ctx, calls } = drawingContext();
      drawBrandOutro(ctx, 1080, 1920, 1.8, name, logo, { logo, badge });
      const [, , x, y] = calls.find(c => c[0] === "text") as [string, string, number, number];
      const [, drawn, left, top, w, h] = calls.find(c => c[0] === "image") as [string, unknown, number, number, number, number];
      expect(drawn).toBe(art);
      expect(w / h).toBeCloseTo(1.1);
      expect(left).toBeGreaterThan(x);
      // 1.27 capitals tall, standing on the line the name stands on.
      const size = Number(/([\d.]+)px/.exec(ctx.font)![1]);
      expect(h * 0.96).toBeCloseTo(size * CAPITAL * 1.27);
      expect(top + h * 0.96).toBeCloseTo(y + size * CAPITAL / 2);
      expect(left + w).toBeLessThanOrEqual(1080 * 0.86 + 0.01);
    }
    const signedOut = drawingContext();
    drawBrandOutro(signedOut.ctx, 1080, 1920, 1.8, "", logo, { logo, badge });
    expect(signedOut.calls.some(c => c[0] === "image")).toBe(false);
  });

  it("produces an audible bounded original sound and finishes in silence", () => {
    const samples = Array.from({ length: Math.ceil(BRAND_OUTRO_DURATION * 48000) }, (_, i) => outroSoundSample(i / 48000));
    expect(samples.every(Number.isFinite)).toBe(true);
    expect(samples.slice(0, 5000).every(s => s === 0)).toBe(true);
    const peak = samples.reduce((p, s) => Math.max(p, Math.abs(s)), 0);
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThan(0.4);
    expect(samples.slice(-20000).every(s => s === 0)).toBe(true);
  });
});

it("uses identical motion and sound in the native canvas", () => {
  const runtime = new Function(BRAND_OUTRO_RUNTIME + "; return { drawBrandOutro, outroSoundSample };")() as { drawBrandOutro: typeof drawBrandOutro; outroSoundSample: typeof outroSoundSample };
  for (const art of [{ logo }, { logo, avatar }, { logo, avatar, badge: { art: { width: 110, height: 100 } as HTMLCanvasElement, ink: [0, 96] as const } }]) for (const time of [0, 0.3, 0.65, 0.95, 1.06, 1.4, 2.1]) {
    const expected = drawingContext(), native = drawingContext();
    drawBrandOutro(expected.ctx, 1080, 1920, time, "mal", logo, art);
    runtime.drawBrandOutro(native.ctx, 1080, 1920, time, "mal", logo, art);
    expect(native.calls).toEqual(expected.calls);
  }
  for (let i = 0; i < 2200; i++) expect(runtime.outroSoundSample(i / 1000)).toBe(outroSoundSample(i / 1000));
});
