import { findVerticalOptOuts } from "../../hooks/useStreamOverlay";
import { getStreamOverlay } from "../../services/live.service";

jest.mock("../../services/live.service", () => ({ getStreamOverlay: jest.fn() }));

const overlays: Record<string, unknown> = {
  on: { verticalCrop: { enabled: true } },
  off: { verticalCrop: { enabled: false } },
  never: { verticalCrop: null },
};

it("drops only streams whose creator turned the vertical view off", async () => {
  (getStreamOverlay as jest.Mock).mockImplementation((id: string) =>
    overlays[id] ? Promise.resolve(overlays[id]) : Promise.reject(new Error("offline")));
  await expect(findVerticalOptOuts(["on", "off", "never", "unreadable"])).resolves.toEqual(["off"]);
});
