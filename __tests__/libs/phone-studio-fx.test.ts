jest.mock("@shopify/react-native-skia", () => {
  const canvas = { save: () => 1, restoreToCount: () => undefined, clipRect: () => undefined };
  return {
    ClipOp: { Intersect: 1 },
    Skia: {
      XYWHRect: (x: number, y: number, w: number, h: number) => ({ x, y, w, h }),
      PictureRecorder: () => ({ beginRecording: () => canvas, finishRecordingAsPicture: () => ({}) }),
    },
  };
});
jest.mock("../../libs/live-overlay/skia-pen", () => {
  const { notePen } = jest.requireActual("../../__mocks__/overlayTestPen");
  // The real pen, minus the pixels: every call lands on a pen that only keeps notes.
  class SkiaPen {
    fillStyle = "#000"; strokeStyle = "#000"; lineWidth = 1; lineCap = "butt"; lineJoin = "miter"; globalAlpha = 1; font = "10px x"; shadowBlur = 0; shadowColor = "#000";
  }
  const quiet = notePen().pen;
  for (const name of ["save", "restore", "translate", "rotate", "scale", "clip", "beginPath", "closePath", "moveTo", "lineTo", "quadraticCurveTo", "arc", "rect", "fill", "stroke", "fillRect", "createLinearGradient", "createRadialGradient", "measureText", "fillText", "drawImage"]) {
    (SkiaPen.prototype as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => (quiet as Record<string, (...a: unknown[]) => unknown>)[name]?.(...args);
  }
  return { SkiaPen };
});
jest.mock("../../components/LiveOverlay/fx/host", () => ({
  PictureStore: class { close() {} },
  loadOverlayFonts: () => undefined,
  phoneHost: () => jest.requireActual("../../__mocks__/overlayTestPen").noteHost({ reduced: () => true }),
}));

import type { OverlayWidget } from "../../libs/live-overlay/types";
import { PhoneStage } from "../../libs/phone-studio/fx";

const rect = { x: 0.1, y: 0.1, w: 0.6, h: 0.12 };
const widget = (id: string, kind: string, settings: Record<string, unknown> = {}): OverlayWidget =>
  ({ id, kind, enabled: true, z: 1, landscape: rect, portrait: rect, settings }) as OverlayWidget;
const overlay = (widgets: OverlayWidget[], totalTips = 0) => ({ widgets, stats: { totalTips, followers: 0 }, controls: null }) as never;
const goal = widget("g", "goal_bar", { fxPack: "neon", metric: "tips", target: 1000, title: "Camera" });

describe("the overlay a phone sends out", () => {
  let now = 0;
  let clock: jest.SpyInstance;
  beforeEach(() => {
    now = 1000;
    clock = jest.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => clock.mockRestore());

  const settle = (stage: PhoneStage) => {
    let key = "";
    for (let i = 0; i < 40; i++) {
      now += 250;
      key = stage.draw([], () => undefined, 720, 1280).key;
    }
    return key;
  };

  it("is not sent again while nothing on it changed, and is once something did", () => {
    const stage = new PhoneStage((k) => k);
    stage.setOverlay(overlay([goal], 100));
    const still = settle(stage);
    expect(settle(stage)).toBe(still);
    stage.setOverlay(overlay([{ ...goal, settings: { ...goal.settings, title: "Lights" } }], 100));
    expect(settle(stage)).not.toBe(still);
    stage.dispose();
  });

  it("leaves the poll and the chat to the players, so nothing is drawn twice", () => {
    const empty = new PhoneStage((k) => k);
    empty.setOverlay(overlay([]));
    const stage = new PhoneStage((k) => k);
    stage.setOverlay(overlay([widget("p", "poll", { fxPack: "neon" }), widget("c", "chat_box", { fxPack: "neon" })]));
    expect(settle(stage)).toBe(settle(empty));
  });

  it("hands widgets without a pack to the plain painter, and one that fails costs only itself", () => {
    const stage = new PhoneStage((k) => k);
    const plain = widget("t", "text", { text: "Hi" });
    stage.setOverlay(overlay([plain, widget("u", "text", { text: "Yo" }), goal]));
    expect([stage.takes(plain), stage.takes(goal)]).toEqual([false, true]);
    const painted: string[] = [];
    // Past the first pictures, in which the goal bar is still fading in.
    settle(stage);
    const drawn = stage.draw([{ id: "t" }, { id: "u" }] as never, (_c, d) => {
      painted.push(d.id);
      if (d.id === "t") throw new Error("broken");
    }, 720, 1280);
    expect(painted.sort()).toEqual(["t", "u"]);
    expect(drawn.key).not.toBe("17");
  });
});
