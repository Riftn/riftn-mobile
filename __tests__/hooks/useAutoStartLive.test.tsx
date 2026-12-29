import { renderHook } from "@testing-library/react-native";
import { useAutoStartLive } from "../../hooks/useAutoStartLive";
import { picksLiveDevices, sharesScreen } from "../../libs/live-devices";
import type { LiveSettingsState } from "../../components/Upload/LiveSettingsPanel";

const NOW: LiveSettingsState = { enableChat: true, scheduleEnabled: false, scheduledDate: null, minTip: "", useEncoder: false };

const setup = (over: Partial<Parameters<typeof useAutoStartLive>[0]> = {}) => {
  const props = {
    enabled: true, waiting: true, streamChecked: false, needsCameraPrompt: false,
    requestCamera: jest.fn(), canStart: false, onStart: jest.fn(), ...over,
  };
  return { props, hook: renderHook((p: typeof props) => useAutoStartLive(p), { initialProps: props }) };
};

it("goes on air once, as soon as the picture is ready", () => {
  const { props, hook } = setup();
  hook.rerender({ ...props, streamChecked: true });
  expect(props.onStart).not.toHaveBeenCalled();
  hook.rerender({ ...props, streamChecked: true, canStart: true });
  expect(props.onStart).toHaveBeenCalledTimes(1);
  hook.rerender({ ...props, streamChecked: true, canStart: false });
  hook.rerender({ ...props, streamChecked: true, canStart: true });
  expect(props.onStart).toHaveBeenCalledTimes(1);
});

it("asks for the camera once, only after the stream is checked", () => {
  const { props, hook } = setup({ needsCameraPrompt: true });
  expect(props.requestCamera).not.toHaveBeenCalled();
  hook.rerender({ ...props, streamChecked: true });
  hook.rerender({ ...props, streamChecked: true, requestCamera: props.requestCamera, onStart: jest.fn() });
  expect(props.requestCamera).toHaveBeenCalledTimes(1);
});

it("never starts by itself after a device change, in encoder mode, or for a scheduled stream", () => {
  const changed = setup();
  changed.hook.result.current();
  changed.hook.rerender({ ...changed.props, streamChecked: true, canStart: true });
  expect(changed.props.onStart).not.toHaveBeenCalled();

  const encoder = setup({ streamChecked: true, waiting: false });
  encoder.hook.rerender({ ...encoder.props, waiting: true, canStart: true });
  expect(encoder.props.onStart).not.toHaveBeenCalled();

  const scheduled = setup({ enabled: false, streamChecked: true, canStart: true });
  expect(scheduled.props.onStart).not.toHaveBeenCalled();
});

it("picks devices on the post screen only for a live from this phone, now", () => {
  expect(picksLiveDevices(NOW)).toBe(true);
  expect(picksLiveDevices({ ...NOW, useEncoder: true })).toBe(false);
  expect(picksLiveDevices({ ...NOW, externalHls: "" })).toBe(false);
  expect(picksLiveDevices({ ...NOW, scheduleEnabled: true, scheduledDate: new Date() })).toBe(false);
  expect(picksLiveDevices(NOW, { slug: "x" })).toBe(false);
});

it("starts with the screen only for a live from this phone, now", () => {
  const screen = { ...NOW, cameraOn: false, screenOn: true };
  expect(sharesScreen(screen)).toBe(true);
  expect(sharesScreen(NOW)).toBe(false);
  expect(sharesScreen({ ...screen, useEncoder: true })).toBe(false);
  expect(sharesScreen({ ...screen, scheduleEnabled: true, scheduledDate: new Date() })).toBe(false);
});
