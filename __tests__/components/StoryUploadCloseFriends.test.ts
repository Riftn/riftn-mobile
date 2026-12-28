import { shareMoment } from "../../components/Stories/story-upload";
import { createStory, uploadStoryClip } from "../../services/stories.service";
import type { PendingMoment } from "../../store/stories.store";

let mockPending: PendingMoment | null;
jest.mock("../../store/stories.store", () => ({
  setPendingMoment: (next: Parameters<typeof import("../../store/stories.store").setPendingMoment>[0]) => {
    mockPending = typeof next === "function" ? next(mockPending) : next;
  },
}));
jest.mock("../../libs/toast", () => ({ toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock("../../i18n/copy", () => ({ translateCopy: (key: string) => key }));
jest.mock("../../services/stories.service", () => ({ createStory: jest.fn(), uploadStoryClip: jest.fn() }));

it("blocks changed Close Friends after video preparation and on retry", async () => {
  jest.mocked(uploadStoryClip).mockResolvedValue("draft");
  const verifyCloseFriends = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValue(new Error());
  const done = new Promise<void>(resolve => {
    shareMoment({ kind: "video", uri: "clip.mp4", mimeType: "video/mp4", preview: "", verifyCloseFriends,
      fields: { audience: "close_friends" } }, resolve);
  });
  await done;
  expect(mockPending?.state).toBe("failed");
  mockPending?.retry?.();
  await Promise.resolve();
  expect(verifyCloseFriends).toHaveBeenCalledTimes(3);
  expect(uploadStoryClip).toHaveBeenCalledTimes(1);
  expect(createStory).not.toHaveBeenCalled();
});
