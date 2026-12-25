import { AppState } from "react-native";
import { act, renderHook } from "@testing-library/react-native";
jest.mock("react-native-css-interop", () => ({ createInteropElement: require("react")["createElement"] }));
import { useAlwaysOnChannel } from "../../hooks/useAlwaysOnChannel";

let appState: (state: string) => void = () => {};
let playingChange: (e: { isPlaying: boolean }) => void = () => {};
const player = {
  playing: true,
  status: "readyToPlay",
  play: jest.fn(() => set(true)),
  pause: jest.fn(() => set(false)),
  addListener: (_: string, fn: typeof playingChange) => { playingChange = fn; return { remove: jest.fn() }; },
};
function set(playing: boolean) { player.playing = playing; playingChange({ isPlaying: playing }); }
const reopen = jest.fn();

const show = (focused = true) =>
  renderHook((props: { focused: boolean }) => useAlwaysOnChannel(player as never, props.focused, reopen), { initialProps: { focused } });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  player.playing = true;
  player.status = "readyToPlay";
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
  await act(async () => { set(false); jest.advanceTimersByTime(60_000); appState("active"); });
  expect(reopen).toHaveBeenCalledTimes(1);
});

it("opens a channel that died while away again", async () => {
  await show();
  await act(async () => { player.status = "error"; appState("active"); });
  expect(reopen).toHaveBeenCalledTimes(1);
});

it("leaves a channel that kept playing alone", async () => {
  await show();
  await act(async () => { jest.advanceTimersByTime(60_000); appState("active"); });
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
