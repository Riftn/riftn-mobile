import { cancelPendingDeletes, scheduleDelete, undoDelete, UNDO_WINDOW_MS } from "../../libs/undoable-delete";

describe("conversation deletion", () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => {
    cancelPendingDeletes();
    jest.useRealTimers();
  });

  it("allows undo until the end of the five-second window", () => {
    const commit = jest.fn();
    scheduleDelete("request", commit);
    jest.advanceTimersByTime(4999);
    expect(commit).not.toHaveBeenCalled();
    undoDelete("request");
    jest.advanceTimersByTime(5000);
    expect(commit).not.toHaveBeenCalled();
  });

  it("cancels the old account's batch and permits the next account to schedule the same id", () => {
    const oldCommit = jest.fn();
    const newCommit = jest.fn();
    scheduleDelete("a", oldCommit);
    scheduleDelete("b", oldCommit);
    cancelPendingDeletes();
    scheduleDelete("a", newCommit);
    jest.advanceTimersByTime(UNDO_WINDOW_MS);
    expect(oldCommit).not.toHaveBeenCalled();
    expect(newCommit).toHaveBeenCalledTimes(1);
  });
});
