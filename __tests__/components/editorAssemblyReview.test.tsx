import { storage as draftStorage } from '../../libs/storage';
import { __resetDraftCacheForTests } from '../../libs/draft-cache';
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: 'draft-test' }) }));
jest.mock('@react-navigation/native', () => ({ NavigationRouteContext: require('react').createContext(undefined) }));
import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import AssemblyReview from "../../components/editor/AssemblyReview";
import { useAssembly } from "../../libs/editor/useAssembly";
import { assemblyRequest, type AssemblySession } from "../../libs/editor/assembly";
import type { ProjectSnapshot } from "../../libs/editor/types";

jest.mock('../../components/ui/TickRow', () => ({ __esModule: true, default: 'TickRow', Tick: () => null }));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text", TextInput: "TextInput", Pressable: "Pressable", StyleSheet: { flatten: (style: unknown) => style } }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const original: ProjectSnapshot = { id: "original", title: "Source", updatedAt: 1, settings: { width: 640, height: 360, fps: 30, aspectPreset: "16:9", background: "#000" },
  clips: [{ id: "one", kind: "video", mediaId: "v", trackId: "track", start: 5, duration: 5, trimIn: 2 }, { id: "two", kind: "image", mediaId: "p", trackId: "track", start: 10, duration: 5, trimIn: 0 }],
  tracks: [{ id: "track", kind: "video", name: "Video", hidden: false, muted: false }] };
let session: AssemblySession;
const create = jest.fn(async () => true);
function Harness({ changed = false }: { changed?: boolean }) {
  const [state, controller] = useAssembly({ current: () => original, create }); session = controller;
  React.useEffect(() => { controller.start({ seconds: 8, selected: false, transition: null, music: false }, []); }, [controller]);
  return <AssemblyReview state={state} session={controller} changed={changed} names={{ v: "Source video", p: "Photo" }} onPreview={jest.fn()} onCreate={() => { void controller.create(); }} onClose={() => controller.reset()} />;
}
beforeEach(() => create.mockClear());
it("reorders and trims draft shots through the actual controls without changing the original", () => {
  const before = JSON.stringify(original), screen = render(<Harness />);
  fireEvent.press(screen.getByLabelText("editor.menu.bringForward 2"));
  expect(session.state.shots.map(s => s.id)).toEqual(["two", "one"]);
  fireEvent.changeText(screen.getByLabelText("filters.duration 1"), "1."); expect(screen.getByLabelText("filters.duration 1").props.value).toBe("1.");
  fireEvent.changeText(screen.getByLabelText("filters.duration 1"), "1,25");
  fireEvent.changeText(screen.getByLabelText("editor.shots.preview 1"), "1.5");
  expect(session.state.shots[0]).toEqual({ id: "two", offset: 1.5, duration: 1.25 });
  fireEvent.press(screen.getByLabelText("editor.video.tFade")); expect(session.state.transition).toBe("fade");
  expect(JSON.stringify(original)).toBe(before); expect(create).not.toHaveBeenCalled();
});
it("blocks malformed range/source-change creation and retains the typed draft for correction", async () => {
  const screen = render(<Harness />);
  fireEvent.changeText(screen.getByLabelText("editor.shots.preview 1"), "");
  expect(screen.getByLabelText("editor.shots.preview —").props.disabled).toBe(true);
  expect(screen.getByLabelText("nav.create").props.disabled).toBe(true);
  expect(screen.queryByText(/NaN/)).toBeNull();
  fireEvent.changeText(screen.getByLabelText("editor.shots.preview 1"), "4");
  expect(session.state.error).toBe("limit"); expect(screen.getByLabelText("nav.create").props.disabled).toBe(true);
  fireEvent.press(screen.getByLabelText("nav.create")); expect(create).not.toHaveBeenCalled();
  fireEvent.changeText(screen.getByLabelText("filters.duration 1"), "0.5"); expect(session.state.error).toBeNull();
  screen.rerender(<Harness changed />); fireEvent.press(screen.getByLabelText("nav.create")); expect(create).not.toHaveBeenCalled();
  await act(async () => { session.reset(); });
});

it("reviews imported files on an empty source through actual selection, preview and soundtrack controls", async () => {
  const source = { ...original, clips: [], tracks: [] }, before = JSON.stringify(source), preview = jest.fn();
  const assets = [{ id: "photo", name: "Imported photo", kind: "image" as const },
    { id: "video", name: "Imported footage", kind: "video" as const, duration: 6 },
    { id: "song", name: "Imported song", kind: "audio" as const, duration: 3 }];
  function LibraryHarness() {
    const [state, controller] = useAssembly({ current: () => source, library: () => assets, create }); session = controller;
    React.useEffect(() => { controller.start({ seconds: 10, selected: false, transition: "fade", music: true }, [], assets); }, [controller]);
    return <AssemblyReview state={state} session={controller} changed={false} names={{ photo: "Imported photo", video: "Imported footage", song: "Imported song" }}
      onPreview={index => preview(controller.preview(index))} onCreate={() => { void controller.create(); }} onClose={() => controller.reset()} />;
  }
  const screen = render(<LibraryHarness />);
  expect(screen.getByLabelText("Imported photo").props.accessibilityState.checked).toBe(false);
  fireEvent.press(screen.getByLabelText("Imported photo")); fireEvent.press(screen.getByLabelText("Imported footage"));
  expect(session.state.shots.map(s => s.duration)).toEqual([5, 5]);
  fireEvent.press(screen.getAllByLabelText(/^editor.shots.preview /).find(node => node.props.accessibilityRole === "button")!);
  expect(preview).toHaveBeenCalledWith(expect.objectContaining({ libraryClip: expect.objectContaining({ mediaId: "photo", start: 0, duration: 5 }) }));
  fireEvent.press(screen.getByLabelText("Imported song")); expect(session.state.soundId).toBe("@assembly-library:song");
  expect(JSON.stringify(source)).toBe(before);
  await act(async () => fireEvent.press(screen.getByLabelText("nav.create")));
  expect(create).toHaveBeenCalledWith(source, expect.objectContaining({ soundId: "@assembly-library:song" }), expect.any(AbortSignal), expect.any(Array));
});

it("reviews file-only prompts through actual native controls in named order with named music", async () => {
  const source = { ...original, clips: [], tracks: [] }, before = JSON.stringify(source);
  const assets = [{ id: "photo", name: "Photo.png", kind: "image" as const },
    { id: "video", name: "Footage.mp4", kind: "video" as const, duration: 6 },
    { id: "song", name: "Song.wav", kind: "audio" as const, duration: 3 }];
  function NamedHarness() {
    const [state, controller] = useAssembly({ current: () => source, library: () => assets, create }); session = controller;
    React.useEffect(() => { controller.start(assemblyRequest('Create a 10 second video from Footage.mp4 then Photo.png with Song.wav')!, [], assets); }, [controller]);
    return <AssemblyReview state={state} session={controller} changed={false} names={{ photo: "Photo.png", video: "Footage.mp4", song: "Song.wav" }}
      onPreview={jest.fn()} onCreate={() => { void controller.create(); }} onClose={() => controller.reset()} />;
  }
  const screen = render(<NamedHarness />);
  expect(screen.getByLabelText("Footage.mp4").props.accessibilityState.checked).toBe(true);
  expect(screen.getByText("1. Footage.mp4")).toBeTruthy(); expect(screen.getByText("2. Photo.png")).toBeTruthy();
  expect(screen.getByLabelText("Song.wav").props.accessibilityState.selected).toBe(true); expect(JSON.stringify(source)).toBe(before);
  await act(async () => fireEvent.press(screen.getByLabelText("nav.create")));
  expect(create).toHaveBeenCalledWith(source, expect.objectContaining({
    shots: [{ id: "@assembly-library:video", offset: 0, duration: 5 }, { id: "@assembly-library:photo", offset: 0, duration: 5 }], soundId: "@assembly-library:song",
  }), expect.any(AbortSignal), expect.any(Array));
});

beforeEach(() => { draftStorage.delete('dehub-drafts-v1'); __resetDraftCacheForTests(); });

it("exposes manual review after analysis fails and requires that choice before creating", async () => {
  const before = JSON.stringify(original), match = jest.fn(async () => { throw new Error("unavailable"); });
  function FailedMatchHarness() {
    const [state, controller] = useAssembly({ current: () => original, match, create }); session = controller;
    React.useEffect(() => { controller.start({ seconds: 8, selected: false, transition: null, music: false, focus: "ocean" }, []); }, [controller]);
    return <AssemblyReview state={state} session={controller} changed={false} names={{ v: "Source video", p: "Photo" }} onPreview={jest.fn()} onCreate={() => { void controller.create(); }} onClose={() => controller.reset()} />;
  }
  const screen = render(<FailedMatchHarness />);
  fireEvent.press(screen.getByLabelText("editor.assembly.matchConsent"));
  await act(async () => fireEvent.press(screen.getByLabelText("editor.assembly.matchScenes")));
  expect(screen.getByText("editor.assembly.matchFailed")).toBeTruthy();
  expect(screen.getByLabelText("nav.create").props.disabled).toBe(true);
  fireEvent.press(screen.getByLabelText("editor.assembly.reviewManually"));
  expect(screen.queryByText("editor.assembly.matchFailed")).toBeNull();
  expect(screen.getByLabelText("editor.assembly.matchConsent").props.accessibilityState.checked).toBe(false);
  expect(screen.getByLabelText("nav.create").props.disabled).toBe(false);
  await act(async () => fireEvent.press(screen.getByLabelText("nav.create")));
  expect(create).toHaveBeenCalledTimes(1); expect(match).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith(original, expect.objectContaining({ shots: [{ id: "one", offset: 0, duration: 4 }, { id: "two", offset: 0, duration: 4 }] }), expect.any(AbortSignal), expect.any(Array));
  expect(JSON.stringify(original)).toBe(before);
});

it("splits and edits repeated-source sections independently through actual native review controls", async () => {
  const source = { ...original, clips: [{ ...original.clips[0], duration: 12 }] }, before = JSON.stringify(source), preview = jest.fn();
  function SectionsHarness() {
    const [state, controller] = useAssembly({ current: () => source, create }); session = controller;
    React.useEffect(() => { controller.start({ seconds: 6, selected: true, transition: null, music: false }, ["one"]); }, [controller]);
    return <AssemblyReview state={state} session={controller} changed={false} names={{ v: "Source video" }} onPreview={index => preview(controller.preview(index))} onCreate={() => { void controller.create(); }} onClose={() => controller.reset()} />;
  }
  const screen = render(<SectionsHarness />);
  fireEvent.press(screen.getByLabelText("editor.shots.split 1"));
  expect(screen.getByText("1. Source video")).toBeTruthy(); expect(screen.getByText("2. Source video")).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText("filters.duration 2"), "2");
  fireEvent.changeText(screen.getByLabelText("editor.shots.preview 2"), "7");
  expect(session.state.shots).toEqual([{ id: "one", offset: 0, duration: 3 }, { id: "one", part: 1, offset: 7, duration: 2 }]);
  fireEvent.press(screen.getAllByLabelText(/^editor.shots.preview /).filter(node => node.props.accessibilityRole === "button")[1]);
  expect(preview).toHaveBeenCalledWith({ id: "one", start: 12, end: 14 });
  fireEvent.press(screen.getByLabelText("editor.menu.bringForward 2"));
  expect(screen.getByLabelText("editor.shots.preview 1").props.value).toBe("7");
  expect(screen.getByLabelText("editor.shots.preview 2").props.value).toBe("0");
  fireEvent.press(screen.getByLabelText("common.delete 2"));
  expect(session.state.shots).toEqual([{ id: "one", part: 1, offset: 7, duration: 2 }]);
  expect(screen.getByLabelText("Source video").props.accessibilityState.checked).toBe(true);
  await act(async () => fireEvent.press(screen.getByLabelText("nav.create")));
  expect(create).toHaveBeenCalledWith(source, expect.objectContaining({ shots: [{ id: "one", part: 1, offset: 7, duration: 2 }] }), expect.any(AbortSignal), []);
  expect(JSON.stringify(source)).toBe(before);
});

it("starts recreated sections with their new timings instead of restoring a removed section's numeric draft", () => {
  const source = { ...original, clips: [{ ...original.clips[0], duration: 12 }] };
  function RecreatedHarness() {
    const [state, controller] = useAssembly({ current: () => source, create }); session = controller;
    React.useEffect(() => { controller.start({ seconds: 6, selected: true, transition: null, music: false }, ["one"]); }, [controller]);
    return <AssemblyReview state={state} session={controller} changed={false} names={{ v: "Source video" }} onPreview={jest.fn()} onCreate={jest.fn()} onClose={() => controller.reset()} />;
  }
  const screen = render(<RecreatedHarness />);
  fireEvent.press(screen.getByLabelText("editor.shots.split 1"));
  fireEvent.changeText(screen.getByLabelText("filters.duration 2"), "2");
  fireEvent.changeText(screen.getByLabelText("editor.shots.preview 2"), "7");
  fireEvent.press(screen.getByLabelText("common.delete 2"));
  fireEvent.press(screen.getByLabelText("editor.shots.split 1"));
  expect(session.state.shots).toEqual([{ id: "one", offset: 0, duration: 1.5 }, { id: "one", part: 1, offset: 1.5, duration: 1.5 }]);
  expect(screen.getByLabelText("filters.duration 2").props.value).toBe("1.5");
  expect(screen.getByLabelText("editor.shots.preview 2").props.value).toBe("1.5");
  fireEvent.changeText(screen.getByLabelText("editor.shots.preview 2"), "4");
  fireEvent.press(screen.getByLabelText("common.undo"));
  expect(session.state.shots[1].offset).toBe(1.5);
  expect(screen.getByLabelText("editor.shots.preview 2").props.value).toBe("1.5");
});

it("displays the new halves after splitting an edited duration and keeps incomplete typing visible", () => {
  const source = { ...original, clips: [{ ...original.clips[0], duration: 12 }] };
  function EditedSplitHarness() {
    const [state, controller] = useAssembly({ current: () => source, create }); session = controller;
    React.useEffect(() => { controller.start({ seconds: 6, selected: true, transition: null, music: false }, ["one"]); }, [controller]);
    return <AssemblyReview state={state} session={controller} changed={false} names={{ v: "Source video" }} onPreview={jest.fn()} onCreate={jest.fn()} onClose={() => controller.reset()} />;
  }
  const screen = render(<EditedSplitHarness />);
  fireEvent.changeText(screen.getByLabelText("filters.duration 1"), "2.");
  expect(screen.getByLabelText("filters.duration 1").props.value).toBe("2.");
  fireEvent.press(screen.getByLabelText("editor.shots.split 1"));
  expect(screen.getByLabelText("filters.duration 1").props.value).toBe("1");
  expect(screen.getByLabelText("filters.duration 2").props.value).toBe("1");
  expect(screen.getByLabelText("editor.shots.preview 2").props.value).toBe("1");
  fireEvent.changeText(screen.getByLabelText("editor.shots.preview 1"), "");
  expect(screen.getByLabelText("editor.shots.preview 1").props.value).toBe("");
  expect(screen.getByLabelText("nav.create").props.disabled).toBe(true);
  fireEvent.press(screen.getByLabelText("common.undo"));
  expect(screen.getByLabelText("editor.shots.preview 1").props.value).toBe("0");
  expect(screen.getByLabelText("nav.create").props.disabled).toBe(false);
});
