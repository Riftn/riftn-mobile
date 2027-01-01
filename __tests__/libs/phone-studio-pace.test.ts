import { IDLE_MS, OverlayPace, keepOverlay } from "../../libs/phone-studio/pace";

/** A pretend phone: what it costs to draw and carry a full-size picture, and what the overlay shows. */
function phone(costs: () => { work: number; carry: number }, keyAt: (now: number) => string) {
  const sent: Array<{ at: number; scale: number; key: string; moves: boolean }> = [];
  let busy = 0;
  let overlaps = 0;
  let working = 0;
  const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
  const pace = new OverlayPace();
  const stop = keepOverlay(
    async (moves) => {
      const key = keyAt(Date.now());
      return {
        key,
        send: async (scale) => {
          busy += 1;
          if (busy > 1) overlaps += 1;
          const { work, carry } = costs();
          working += work * scale * scale;
          await wait((work + carry) * scale * scale);
          busy -= 1;
          sent.push({ at: Date.now(), scale, key, moves });
          return work * scale * scale;
        },
      };
    },
    pace,
    () => Date.now(),
  );
  return { sent, stop, pace, overlaps: () => overlaps, working: () => working };
}
const run = (ms: number) => jest.advanceTimersByTimeAsync(ms);

describe("the pace of the overlay in a phone's own video", () => {
  beforeEach(() => jest.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => jest.useRealTimers());

  it("moves on a quick phone, and always leaves the app most of its time", async () => {
    const p = phone(() => ({ work: 30, carry: 15 }), (now) => String(Math.floor(now / 16)));
    await run(10_000);
    p.stop();
    expect(p.pace.moves).toBe(true);
    expect(p.sent.length).toBeGreaterThan(90);
    expect(p.working() / 10_000).toBeLessThan(0.4);
    expect(p.overlaps()).toBe(0);
  });

  it("makes smaller pictures on a slower one before it gives up on movement", async () => {
    const p = phone(() => ({ work: 80, carry: 30 }), (now) => String(Math.floor(now / 16)));
    await run(10_000);
    p.stop();
    expect(p.pace.moves).toBe(true);
    expect(p.sent[p.sent.length - 1].scale).toBe(0.6);
    expect(p.working() / 10_000).toBeLessThan(0.4);
  });

  it("goes calm when the phone cannot keep up, and never piles pictures up", async () => {
    const p = phone(() => ({ work: 300, carry: 500 }), (now) => String(Math.floor(now / 16)));
    await run(20_000);
    p.stop();
    expect(p.pace.moves).toBe(false);
    expect(p.overlaps()).toBe(0);
    expect(p.sent.length).toBeLessThan(50);
  });

  it("stays calm for a while after slowing down, instead of switching back and forth", async () => {
    let work = 20;
    const p = phone(() => ({ work, carry: 10 }), (now) => String(Math.floor(now / 16)));
    await run(3000);
    expect(p.pace.moves).toBe(true);
    work = 600;
    await run(6000);
    expect(p.pace.moves).toBe(false);
    work = 20;
    await run(6000);
    expect(p.pace.moves).toBe(false);
    await run(25_000);
    expect(p.pace.moves).toBe(true);
    p.stop();
  });

  it("sends nothing while nothing changes, and a clock's seconds sharp", async () => {
    const p = phone(() => ({ work: 80, carry: 30 }), (now) => String(Math.floor(now / 1000)));
    await run(10_000);
    expect(p.sent.length).toBeLessThanOrEqual(12);
    expect(p.sent.every((s) => s.scale === 1)).toBe(true);
    p.stop();
    const still = phone(() => ({ work: 80, carry: 30 }), () => "same");
    await run(10_000);
    expect(still.sent).toHaveLength(1);
    still.stop();
  });

  it("ends every movement with a sharp picture of where it stopped", async () => {
    const from = Date.now();
    const p = phone(() => ({ work: 80, carry: 30 }), (now) => String(Math.min(60, Math.floor((now - from) / 33))));
    await run(6000);
    p.stop();
    expect(p.sent.some((s) => s.scale < 1)).toBe(true);
    expect(p.sent[p.sent.length - 1]).toMatchObject({ key: "60", scale: 1 });
  });

  it("tries again after a picture is lost, and stops when told to", async () => {
    let tries = 0;
    const stop = keepOverlay(async () => ({ key: "a", send: async () => { tries += 1; if (tries < 3) throw new Error("lost"); return 10; } }), new OverlayPace(), () => Date.now());
    await run(3000);
    expect(tries).toBe(3);
    stop();
    await run(IDLE_MS * 10);
    expect(tries).toBe(3);
    expect(jest.getTimerCount()).toBe(0);
  });
});
