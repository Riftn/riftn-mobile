import { drawnInItsBox, playsGift } from "../../libs/live-overlay/built-in";

/**
 * A gift never plays inside the creator's alert box on a viewer's player.
 *
 * The bug this guards: a replay played each gift inside the tip alert's box,
 * so a creator who kept that box in a corner turned a paid gift into a
 * thumbnail there, while the live had played it in full over the picture.
 */

const alert = (settings: Record<string, unknown> = {}) => ({ id: "t", kind: "tip_alert", enabled: true, z: 0, landscape: { x: 0.78, y: 0.69, w: 0.2, h: 0.3 }, settings });

describe("drawnInItsBox", () => {
  it("keeps a gift celebration out of its box", () => {
    expect(drawnInItsBox(alert({ style: "celebration" }))).toBe(false);
    // The style a creator never touched is the celebration.
    expect(drawnInItsBox(alert())).toBe(false);
  });

  it("draws a banner alert, and every other widget, where the creator put it", () => {
    expect(drawnInItsBox(alert({ style: "banner" }))).toBe(true);
    expect(drawnInItsBox({ kind: "goal_bar", settings: {} })).toBe(true);
    expect(drawnInItsBox({ kind: "join_alert" })).toBe(true);
  });

  it("agrees with the player: whatever is not drawn in a box is played in full", () => {
    for (const style of ["celebration", "banner"]) {
      const widget = alert({ style });
      const overlay = { renderIn: "app" as const, widgets: [widget], controls: undefined } as never;
      expect(playsGift(overlay, 25000)).toBe(!drawnInItsBox(widget));
    }
  });
});
