import { AppState } from "react-native";
import { act, renderHook } from "@testing-library/react-native";
jest.mock("react-native-css-interop", () => ({ createInteropElement: require("react")["createElement"] }));
import { useAlwaysOnChannel } from "../../hooks/useAlwaysOnChannel";

let appState: (state: string) => void = () => {};
let playingChange: (e: { isPlaying: boolean }) => void = () => {};
let ended: () => void = () => {};
const player = {
  playing: true,
  status: "readyToPlay",
  play: jest.fn(() => set(true)),
  pause: jest.fn(() => set(false)),
  currentTime: 1,
  addListener: (name: string, fn: typeof playingChange) => {
    if (name === "playingChange") playingChange = fn; else ended = fn as () => void;
    return { remove: jest.fn() };
  },
};
function set(playing: boolean) { player.playing = playing; playingChange({ isPlaying: playing }); }
const reopen = jest.fn();

const show = (focused = true) =>
  renderHook((props: { focused: boolean }) => useAlwaysOnChannel(player as never, props.focused, reopen), { initialProps: { focused } });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  player.playing = true;
  player.currentTime = 1;
  player.status = "readyToPlay";
  Object.defineProperty(AppState, "currentState", { value: "active", configurable: true });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
    appState = fn as typeof appState;
    return { remove: jest.fn() } as never;
  });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it("plays again when the phone stopped it in the background", async () => {
  await show();
  await act(async () => { set(false); jest.advanceTimersByTime(3000); appState("active"); });
  expect(player.play).toHaveBeenCalledTimes(1);
  expect(reopen).not.toHaveBeenCalled();
});

it("opens the channel again after a longer stop, so it is live", async () => {
  await show();
  await act(async () => {
    set(false);
    (AppState as { currentState: string }).currentState = "background";
    jest.advanceTimersByTime(60_000);
    (AppState as { currentState: string }).currentState = "active";
    appState("active");
  });
  expect(reopen).toHaveBeenCalledTimes(1);
});

it("opens a channel that died while away again", async () => {
  await show();
  await act(async () => { player.status = "error"; appState("active"); });
  expect(reopen).toHaveBeenCalledTimes(1);
});

it("leaves a channel that kept playing alone", async () => {
  await show();
  await act(async () => { for (let i = 0; i < 15; i += 1) { player.currentTime += 4; jest.advanceTimersByTime(4000); } appState("active"); });
  expect(player.play).not.toHaveBeenCalled();
  expect(reopen).not.toHaveBeenCalled();
});

it("waits under another screen and comes back live", async () => {
  const ui = await show();
  await ui.rerender({ focused: false });
  expect(player.pause).toHaveBeenCalledTimes(1);
  await act(async () => { appState("active"); });
  expect(player.play).not.toHaveBeenCalled();
  jest.advanceTimersByTime(60_000);
  await ui.rerender({ focused: true });
  expect(reopen).toHaveBeenCalledTimes(1);
});

it("opens a channel again when its picture freezes, waiting longer each time", async () => {
  await show();
  await act(async () => { jest.advanceTimersByTime(4000 + 8000); });
  expect(reopen).toHaveBeenCalledTimes(1);
  await act(async () => { jest.advanceTimersByTime(8000); });
  expect(reopen).toHaveBeenCalledTimes(1);
  await act(async () => { jest.advanceTimersByTime(8000); });
  expect(reopen).toHaveBeenCalledTimes(2);
});

it("opens a channel again when its stream ends", async () => {
  await show();
  await act(async () => { ended(); });
  expect(reopen).toHaveBeenCalledTimes(1);
});

it("leaves a picture paused in full screen alone", async () => {
  await renderHook(() => useAlwaysOnChannel(player as never, true, reopen, true));
  await act(async () => { set(false); jest.advanceTimersByTime(60_000); });
  expect(reopen).not.toHaveBeenCalled();
});
